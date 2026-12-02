-- 0041 — a frequency change may fold the UNPAID days into the new plan
-- (client feedback 2026-12-02, D-057).
--
-- THE REPORT
--
-- JACOB (NGR-C-0003) and CHARLES (NGR-C-0005) were switched from daily to
-- monthly with 0039's reschedule. By design 0039 re-cut only the FUTURE,
-- still-scheduled days, so the days between their last payment (30/10) and the
-- switch (17/11, 19/11) stayed behind as 19–20 overdue 10,000 "days" alongside
-- the new 300,000 months. On 01/12 the rider app asked each of them for
-- ~500,000, "Lipa mwezi 1" cost 10,000, and the 7-day SMS had already warned
-- JACOB his contract would be terminated — while both pay monthly and owed one
-- month.
--
-- THE CHANGE
--
-- Two optional parameters, both defaulting to the 0039 behaviour:
--
--   p_include_arrears  the scope becomes EVERY unsettled lease day (scheduled,
--                      due, overdue — any date), so the unpaid days are re-cut
--                      together with the future ones.
--   p_first_date       (fold-in only) no instalment may fall before it, and it
--                      may not fall before the oldest unpaid day: folding the
--                      arrears in may move them later only as far as the owner
--                      explicitly chose, and can never invent a debt from
--                      before the rider owed anything.
--
-- Everything 0039 checks is still checked: live + unlocked contract, the plan
-- covers EXACTLY the scope (a payment that lands in between aborts it), no
-- active reservation on any day in scope, money conserved to the shilling,
-- every amount positive. A new instalment dated today or earlier is written
-- with the status the sweep would give it (due / overdue), so the rider app,
-- the late-payment SMS and the owner dashboard agree from the first second.
--
-- The 11-argument function is DROPPED rather than overloaded: PostgREST cannot
-- choose between two overloads that both accept the same named arguments. The
-- old call (11 named arguments) still resolves to this function through the
-- defaults, so the app keeps working whichever of migration / deploy lands
-- first.

drop function if exists public.reschedule_contract_obligations(
  uuid, public.schedule_type, smallint[], smallint, int, int, uuid[], jsonb, jsonb, date, uuid
);

create or replace function public.reschedule_contract_obligations(
  p_contract_id uuid,
  p_schedule_type public.schedule_type,
  p_selected_weekdays smallint[],
  p_due_day_of_month smallint,
  p_installment_amount int,
  p_daily_rate int,
  p_cancel_ids uuid[],
  p_updates jsonb,
  p_inserts jsonb,
  p_end_date date,
  p_actor uuid,
  p_include_arrears boolean default false,
  p_first_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_contract public.contracts%rowtype;
  v_today date := (now() at time zone 'Africa/Dar_es_Salaam')::date;
  v_include boolean := coalesce(p_include_arrears, false);
  v_floor date;
  v_oldest date;
  v_scope_ids uuid[];
  v_touched_ids uuid[];
  v_before bigint;
  v_after bigint;
  v_count int;
begin
  select * into v_contract from public.contracts where id = p_contract_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v_contract.locked_at is not null then raise exception 'contract % is locked', p_contract_id; end if;
  if v_contract.status not in ('active', 'paused') then
    raise exception 'contract % is %, only a live contract can be rescheduled', p_contract_id, v_contract.status;
  end if;
  if p_installment_amount is null or p_installment_amount <= 0 then
    raise exception 'invalid instalment';
  end if;
  if p_first_date is not null and not v_include then
    raise exception 'a first date is only accepted when the unpaid days are folded in';
  end if;

  -- The scope, locked for the rest of the transaction. The caller must
  -- account for every row of it — a day left out would keep billing at the
  -- old cadence alongside the new one.
  select coalesce(array_agg(id order by id), '{}'), min(due_date)
    into v_scope_ids, v_oldest
    from (
      select id, due_date from public.payment_obligations
       where contract_id = p_contract_id
         and kind = 'lease'
         and (
           (v_include and status in ('scheduled', 'due', 'overdue'))
           or (not v_include and status = 'scheduled' and due_date > v_today)
         )
       for update
    ) s;

  select coalesce(array_agg(x order by x), '{}')
    into v_touched_ids
    from (
      select unnest(coalesce(p_cancel_ids, '{}')) as x
      union all
      select (u->>'id')::uuid from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) u
    ) t;

  if v_touched_ids <> v_scope_ids then
    raise exception 'the plan does not cover exactly the days in scope (a payment may have landed) — reload and try again';
  end if;
  if cardinality(v_scope_ids) = 0 then
    raise exception 'no unpaid days to reschedule';
  end if;

  if v_include and p_first_date is not null then
    if p_first_date < v_oldest then
      raise exception 'the first instalment (%) may not fall before the oldest unpaid day (%)', p_first_date, v_oldest;
    end if;
    v_floor := p_first_date;
  else
    v_floor := v_today + 1;
  end if;

  if exists (
    select 1 from public.payment_reservations
     where obligation_id = any(v_scope_ids) and is_active
  ) then
    raise exception 'a payment is in progress against one of these days';
  end if;

  -- MONEY CONSERVATION. Nothing is forgiven, nothing invented.
  select coalesce(sum(amount_due), 0) into v_before
    from public.payment_obligations where id = any(v_scope_ids);
  select coalesce((select sum((u->>'amount')::int) from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) u), 0)
       + coalesce((select sum((i->>'amount')::int) from jsonb_array_elements(coalesce(p_inserts, '[]'::jsonb)) i), 0)
    into v_after;
  if v_before <> v_after then
    raise exception 'money not conserved: % before, % after', v_before, v_after;
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) u where (u->>'amount')::int <= 0)
     or exists (select 1 from jsonb_array_elements(coalesce(p_inserts, '[]'::jsonb)) i where (i->>'amount')::int <= 0
                   or (i->>'due_date')::date < v_floor) then
    raise exception 'every new instalment must be positive and on or after %', v_floor;
  end if;

  update public.payment_obligations
     set status = 'cancelled'
   where id = any(coalesce(p_cancel_ids, '{}'));

  update public.payment_obligations o
     set amount_due = (u->>'amount')::int
    from jsonb_array_elements(coalesce(p_updates, '[]'::jsonb)) u
   where o.id = (u->>'id')::uuid;

  -- The (contract_id, due_date) unique constraint refuses a date that is
  -- already used, so a plan that collides fails loudly here. A day that has
  -- already arrived is born with the status the sweep would give it.
  insert into public.payment_obligations (
    contract_id, rider_id, motorcycle_id, due_date, due_at, local_due_time,
    amount_due, status, contract_version, kind
  )
  select p_contract_id, v_contract.rider_id, v_contract.motorcycle_id,
         (i->>'due_date')::date, (i->>'due_at')::timestamptz, (i->>'local_due_time')::time,
         (i->>'amount')::int,
         (case
            when (i->>'due_at')::timestamptz <= now() then 'overdue'
            when (i->>'due_date')::date <= v_today then 'due'
            else 'scheduled'
          end)::public.obligation_status,
         coalesce(v_contract.current_version, 1), 'lease'
    from jsonb_array_elements(coalesce(p_inserts, '[]'::jsonb)) i;
  get diagnostics v_count = row_count;

  update public.contracts
     set schedule_type = p_schedule_type,
         selected_weekdays = coalesce(p_selected_weekdays, '{}'),
         due_day_of_month = p_due_day_of_month,
         installment_amount = p_installment_amount,
         daily_rate = coalesce(p_daily_rate, daily_rate),
         -- The completion job reads end_date, so it must never sit before a
         -- live obligation.
         end_date = greatest(
           coalesce(p_end_date, end_date),
           coalesce((select max(due_date) from public.payment_obligations
                      where contract_id = p_contract_id
                        and status not in ('cancelled', 'postponed')), p_end_date)
         ),
         last_edited_at = now(),
         last_edited_by = p_actor
   where id = p_contract_id;

  return jsonb_build_object(
    'cancelled', cardinality(coalesce(p_cancel_ids, '{}')),
    'kept', jsonb_array_length(coalesce(p_updates, '[]'::jsonb)),
    'inserted', v_count,
    'total', v_after,
    'included_arrears', v_include
  );
end;
$$;

revoke all on function public.reschedule_contract_obligations(
  uuid, public.schedule_type, smallint[], smallint, int, int, uuid[], jsonb, jsonb, date, uuid, boolean, date
) from public, anon, authenticated;
