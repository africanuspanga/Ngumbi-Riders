-- 0040 — client feedback 2026-11-30 (D-056).
--
-- 1. TERMINATION DATE. "When I terminate a contract the system must stop
--    counting debt from the day the contract was terminated." Termination was
--    always "as of the moment the button is pressed": a rider who stopped
--    working three weeks earlier kept those three weeks as debt. The owner now
--    states the day the contract ended; every unpaid day from that date on is
--    cancelled, days before it stay owed, settled days are never touched.
--    The date is a human choice, so it is stored (rule 13) — on the contract,
--    where the performance report reads it as its cutoff.
--
--    The status change and the cancellation are ONE transaction in
--    terminate_contract_as_of(). They used to be two separate writes from the
--    app, the second unchecked: a failed cancellation left a terminated
--    contract whose debt kept growing — exactly the complaint.
--
-- 2. AGREEMENT DETAILS. The printable Swahili agreement (the client's GEAFA
--    "MKATABA WA KUKABIDHIANA PIKIPIKI" layout) needs facts the system did not
--    hold: the four witnesses and the motorcycle's condition at handover.
--    Not money, not terms — a jsonb of what the owner typed.
--
-- 3. WEBSITE LEADS. The new /about-us page lets a driver (or a fleet owner who
--    wants the system) leave a name and phone number. Written ONLY by the
--    service role from the rate-limited public endpoint; read by the owner.
--
-- 4. GUARANTORS → RIDERS. convert-to-rider copied the applicant's identity but
--    never linked their guarantor, so no rider had one. Backfilled here for the
--    applications already converted; the action now links them going forward.

-- ---- 1. termination date ---------------------------------------------------

alter table public.contracts
  add column if not exists terminated_on date;

comment on column public.contracts.terminated_on is
  'D-056. The day a terminated contract ended, chosen by the owner (may be earlier than the day it was recorded). Unpaid days from this date on are cancelled. Cleared on reactivation.';

create or replace function public.terminate_contract_as_of(
  p_contract_id uuid,
  p_effective date
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_contract record;
  v_today date := (now() at time zone 'Africa/Dar_es_Salaam')::date;
  v_last_paid date;
  v_cancelled int;
  v_cancelled_value bigint;
  v_owed_count int;
  v_owed_value bigint;
begin
  if p_effective is null then
    raise exception 'invalid_effective_date';
  end if;

  select id, status, start_date
    into v_contract
    from public.contracts
   where id = p_contract_id
   for update;
  if not found then
    raise exception 'not_found';
  end if;
  if v_contract.status not in ('active', 'paused') then
    raise exception 'invalid_status';
  end if;

  -- Backdating only: a termination in the future would cancel days the rider
  -- is still riding for.
  if p_effective > v_today then
    raise exception 'effective_in_future';
  end if;
  if v_contract.start_date is not null and p_effective < v_contract.start_date then
    raise exception 'effective_before_start';
  end if;

  -- Never before a day the rider has already paid for: that would make a paid
  -- day fall after the contract ended. Days paid AHEAD (due today or later)
  -- are left out of this rule, as termination has always left them.
  select max(due_date)
    into v_last_paid
    from public.payment_obligations
   where contract_id = p_contract_id
     and status in ('paid', 'paid_in_advance')
     and due_date < v_today;
  if v_last_paid is not null and p_effective <= v_last_paid then
    raise exception 'effective_before_last_paid: %', v_last_paid;
  end if;

  -- A day with an in-flight mobile payment reserved against it is about to be
  -- settled; cancelling it would strand the rider's money (the 0018 guard).
  if exists (
    select 1
      from public.payment_reservations r
      join public.payment_obligations o on o.id = r.obligation_id
     where o.contract_id = p_contract_id
       and r.is_active
       and o.due_date >= p_effective
       and o.status in ('scheduled', 'due', 'overdue')
  ) then
    raise exception 'obligation_reserved';
  end if;

  with cancelled as (
    update public.payment_obligations
       set status = 'cancelled'
     where contract_id = p_contract_id
       and due_date >= p_effective
       and status in ('scheduled', 'due', 'overdue')
    returning amount_due
  )
  select count(*), coalesce(sum(amount_due), 0)
    into v_cancelled, v_cancelled_value
    from cancelled;

  update public.contracts
     set status = 'terminated',
         paused_from = null,
         terminated_on = p_effective
   where id = p_contract_id;

  select count(*), coalesce(sum(amount_due), 0)
    into v_owed_count, v_owed_value
    from public.payment_obligations
   where contract_id = p_contract_id
     and status in ('scheduled', 'due', 'overdue');

  return jsonb_build_object(
    'effective', p_effective,
    'cancelledCount', v_cancelled,
    'cancelledValue', v_cancelled_value,
    'owedCount', v_owed_count,
    'owedValue', v_owed_value
  );
end;
$$;

-- Service role only, like the 0039 calendar functions: the server action checks
-- the owner's permission before it calls this.
revoke all on function public.terminate_contract_as_of(uuid, date) from public, anon, authenticated;

-- ---- 2. agreement details -------------------------------------------------

alter table public.contracts
  add column if not exists agreement_details jsonb;

comment on column public.contracts.agreement_details is
  'D-056. Facts printed on the Swahili agreement that are not contract terms: {"ownerWitnesses":[{name,phone}],"driverWitnesses":[{name,phone}],"condition":"new"|"used"}.';

alter table public.contracts
  drop constraint if exists contracts_agreement_details_object;
alter table public.contracts
  add constraint contracts_agreement_details_object
  check (agreement_details is null or jsonb_typeof(agreement_details) = 'object');

-- ---- 3. website leads ------------------------------------------------------

create table if not exists public.website_leads (
  id uuid primary key default gen_random_uuid(),
  -- 'rider' = a driver who wants to work with Ng'umbi Riders;
  -- 'system' = a business that wants this system for its own fleet.
  kind text not null check (kind in ('rider', 'system')),
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'new' check (status in ('new', 'contacted')),
  contacted_at timestamptz,
  contacted_by uuid references auth.users(id) on delete set null,
  ip text,
  created_at timestamptz not null default now()
);

create index if not exists website_leads_status_created_idx
  on public.website_leads (status, created_at desc);

alter table public.website_leads enable row level security;
revoke all on public.website_leads from anon, authenticated;
grant select on public.website_leads to authenticated;

drop policy if exists website_leads_owner_read on public.website_leads;
create policy website_leads_owner_read
  on public.website_leads
  for select
  to authenticated
  using (public.is_owner());

-- ---- 4. guarantors → riders ------------------------------------------------

update public.guarantors g
   set rider_id = a.converted_rider_id
  from public.rider_applications a
 where g.application_id = a.id
   and a.converted_rider_id is not null
   and g.rider_id is null;
