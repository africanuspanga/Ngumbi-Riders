-- 0042 — the business cashbook, funds, monthly budgets, month close and the
-- motorcycle purchase register (client request 2026-12-02, D-058).
--
-- THE REQUEST
--
-- The owner was given an Excel workbook ("Motorcycle_Lease_Business_Report":
-- Funds, Cashbook, Budget, Riders, Fleet, Monthly, Annual, Month Close) and
-- asked for the same report inside the system — on the dashboard and as a
-- download. Most of it is ALREADY in the database: rider collections, the
-- obligation calendar, motorcycle and department expenses, purchase requests
-- paid out and cash returned at retirement, the fleet and its contracts. What
-- is not:
--
--   • where the money came from — owner savings, investors, loans (FUNDS);
--   • money that never passes through any existing ledger — capital and loans
--     in, rent, salaries, loan repayments, owner drawings, motorcycles bought
--     outside a purchase request, transfers between funds (the CASHBOOK);
--   • what the owner PLANS to spend per category per month (BUDGET);
--   • the month-end count of bank, mobile-wallet and cash balances and the
--     owner's sign-off (MONTH CLOSE);
--   • what each motorcycle cost and when it was bought (FLEET).
--
-- These tables hold exactly that and nothing derivable. Rider payments,
-- expenses and requisition payouts are read from their own tables by the
-- report (lib/business/*) and never copied here: a rider payment typed into
-- the cashbook as well would be counted twice, which is why "rider
-- collections" is deliberately NOT a cashbook category.
--
-- INTEGRITY
--
--   • Cashbook lines are financial records (spec rule 6): never edited, never
--     deleted. A mistake is VOIDED (who, when, why) and entered again.
--   • Once the owner signs a month off, its cashbook is frozen: no new line may
--     be dated in it and no line in it may be voided until the owner reopens
--     the month. Enforced here, not only in the app.
--   • A signed-off month close is frozen too; the one change allowed is the
--     owner's reopen, which clears the sign-off and nothing else (the app
--     audits it). The closing cash the owner signed against is stored with
--     the sign-off, so a payment that arrives later is shown as a change
--     since sign-off instead of silently rewriting what was approved.
--   • Writes are revoked from anon/authenticated on every new table: each
--     change goes through a server action after requirePermission, on the
--     service role (the 0028/0030 pattern). Staff can read; riders cannot.

-- =========================================================================
-- 1. FUNDS
-- =========================================================================
create table if not exists public.funds (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{0,15}$'),
  name text not null check (length(name) between 2 and 120),
  source_type text not null
    check (source_type in ('owner_capital', 'investor_capital', 'loan', 'collections', 'other')),
  description text check (description is null or length(description) <= 1000),
  -- Deactivated, never deleted: a fund with history keeps it.
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.funds is
  'Where business money came from (owner savings, investors, loans, reinvested collections). Balances are derived from cash lines, never stored.';

-- Rider collections are credited to the ONE active collections fund, so it
-- must be unambiguous which one that is.
create unique index if not exists uq_funds_one_collections
  on public.funds(source_type) where source_type = 'collections' and is_active;

drop trigger if exists trg_funds_updated on public.funds;
create trigger trg_funds_updated
  before update on public.funds
  for each row execute function public.set_updated_at();

-- Rider collections need a home from day one; the owner adds the others.
insert into public.funds (code, name, source_type, description)
values ('F00', 'Rider collections (reinvested)', 'collections',
        'Every completed rider payment, cash or mobile, is credited here automatically.')
on conflict (code) do nothing;

-- =========================================================================
-- 2. MONTH CLOSE (before the cashbook: the cashbook guard reads it)
-- =========================================================================
create table if not exists public.month_closes (
  id uuid primary key default gen_random_uuid(),
  month date not null unique check (extract(day from month) = 1),
  -- What was COUNTED (statements, the wallet, the cash box). Signed: an
  -- overdraft is a real balance.
  bank_balance bigint,
  wallet_balance bigint,
  cash_on_hand bigint,
  notes text check (notes is null or length(notes) <= 2000),
  next_action text check (next_action is null or length(next_action) <= 500),
  action_owner text check (action_owner is null or length(action_owner) <= 120),
  action_due date,
  prepared_by uuid references public.profiles(id),
  prepared_at timestamptz,
  signed_off_by uuid references public.profiles(id),
  signed_off_at timestamptz,
  -- The computed closing cash on screen when the owner signed. A human
  -- attestation of a figure, so it is stored; the live figure stays derived.
  signed_closing_cash bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint month_close_signoff_shape check (
    (signed_off_at is null) = (signed_off_by is null)
    and (signed_off_at is null) = (signed_closing_cash is null)
  ),
  -- Nobody signs off a month whose balances were never counted.
  constraint month_close_signoff_needs_counts check (
    signed_off_at is null
    or (bank_balance is not null and wallet_balance is not null and cash_on_hand is not null)
  )
);

comment on table public.month_closes is
  'Month-end sign-off: counted bank / wallet / cash balances against the computed closing cash. Frozen once signed off.';

create or replace function public.guard_month_close()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'DELETE' then
    if old.signed_off_at is not null then
      raise exception 'a signed-off month close is never deleted';
    end if;
    return old;
  end if;
  if old.signed_off_at is not null then
    -- Signed off: the one permitted change is the owner reopening it, which
    -- clears the sign-off and nothing else.
    if new.signed_off_at is not null then
      raise exception 'month % is signed off — reopen it before changing it', old.month;
    end if;
    if (new.month, new.bank_balance, new.wallet_balance, new.cash_on_hand, new.notes,
        new.next_action, new.action_owner, new.action_due)
       is distinct from
       (old.month, old.bank_balance, old.wallet_balance, old.cash_on_hand, old.notes,
        old.next_action, old.action_owner, old.action_due) then
      raise exception 'reopening a month close may not change it';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_month_close_guard on public.month_closes;
create trigger trg_month_close_guard
  before update or delete on public.month_closes
  for each row execute function public.guard_month_close();

-- =========================================================================
-- 3. CASHBOOK — money that does not pass through any other ledger
-- =========================================================================
create table if not exists public.cashbook_entries (
  id uuid primary key default gen_random_uuid(),
  entry_date date not null,
  direction text not null check (direction in ('in', 'out')),
  category text not null,
  amount integer not null check (amount > 0),
  fund_id uuid references public.funds(id) on delete restrict,
  account text not null check (account in ('bank', 'mobile_wallet', 'cash')),
  -- Receipt / invoice / transfer reference as written on the paper.
  reference text check (reference is null or length(reference) <= 120),
  motorcycle_id uuid references public.motorcycles(id) on delete restrict,
  contract_id uuid references public.contracts(id) on delete restrict,
  payee text check (payee is null or length(payee) <= 200),
  description text not null check (length(description) between 2 and 500),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id),
  void_reason text check (void_reason is null or length(void_reason) between 5 and 500),
  -- A category belongs to one direction. Rider collections are NOT a manual
  -- category: they come from `payments` and only from there.
  constraint cashbook_category_direction check (
    (direction = 'in' and category in (
      'opening_cash', 'owner_capital', 'investor_capital', 'loan_proceeds', 'other_income',
      'transfer_in'))
    or
    (direction = 'out' and category in (
      'office_rent', 'staff_house_rent', 'salaries', 'insurance', 'latra_registration', 'repairs',
      'utilities_admin', 'other_operating', 'motorcycle_purchase', 'phone_handsets',
      'loan_principal', 'loan_interest', 'owner_drawings', 'transfer_out'))
  ),
  -- A transfer moves money between FUNDS, so it must name one.
  constraint cashbook_transfer_has_fund check (
    category not in ('transfer_in', 'transfer_out') or fund_id is not null
  ),
  constraint cashbook_void_shape check (
    (voided_at is null) = (void_reason is null) and (voided_at is null) = (voided_by is null)
  )
);

comment on table public.cashbook_entries is
  'Manual cash lines (capital, loans, rent, salaries, purchases, drawings, fund transfers). Rider payments, expenses and requisition payouts are read from their own tables, never entered here. Void, never edit or delete.';

create index if not exists idx_cashbook_date on public.cashbook_entries(entry_date desc);
create index if not exists idx_cashbook_fund on public.cashbook_entries(fund_id, entry_date);
create index if not exists idx_cashbook_motorcycle on public.cashbook_entries(motorcycle_id)
  where motorcycle_id is not null;
create index if not exists idx_cashbook_contract on public.cashbook_entries(contract_id)
  where contract_id is not null;

create or replace function public.guard_cashbook_entry()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_month date;
begin
  if tg_op = 'DELETE' then
    raise exception 'cashbook lines are never deleted — void the line instead';
  end if;

  v_month := date_trunc('month', (case when tg_op = 'INSERT' then new.entry_date else old.entry_date end))::date;
  if exists (select 1 from public.month_closes where month = v_month and signed_off_at is not null) then
    raise exception 'the month of % is signed off — the owner must reopen it first', v_month;
  end if;

  if tg_op = 'INSERT' then
    if new.voided_at is not null then
      raise exception 'a cashbook line cannot be entered already void';
    end if;
    return new;
  end if;

  -- UPDATE: the only change ever allowed is voiding a live line, once.
  if old.voided_at is not null then
    raise exception 'cashbook line % is already void', old.id;
  end if;
  if new.voided_at is null then
    raise exception 'cashbook lines are never edited — void the line and enter it again';
  end if;
  if (new.entry_date, new.direction, new.category, new.amount, new.fund_id, new.account,
      new.reference, new.motorcycle_id, new.contract_id, new.payee, new.description,
      new.created_by, new.created_at)
     is distinct from
     (old.entry_date, old.direction, old.category, old.amount, old.fund_id, old.account,
      old.reference, old.motorcycle_id, old.contract_id, old.payee, old.description,
      old.created_by, old.created_at) then
    raise exception 'voiding a cashbook line may not change it';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cashbook_guard on public.cashbook_entries;
create trigger trg_cashbook_guard
  before insert or update or delete on public.cashbook_entries
  for each row execute function public.guard_cashbook_entry();

-- =========================================================================
-- 4. MONTHLY BUDGET PER SPENDING CATEGORY
-- =========================================================================
create table if not exists public.category_budgets (
  id uuid primary key default gen_random_uuid(),
  month date not null check (extract(day from month) = 1),
  category text not null check (category in (
    'office_rent', 'staff_house_rent', 'salaries', 'insurance', 'latra_registration', 'repairs',
    'utilities_admin', 'other_operating', 'motorcycle_purchase', 'phone_handsets',
    'loan_principal', 'loan_interest', 'owner_drawings')),
  amount integer not null check (amount >= 0),
  note text check (note is null or length(note) <= 300),
  created_by uuid references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (month, category)
);

comment on table public.category_budgets is
  'Planned spending per category per month (the workbook''s Budget sheet). Actuals are derived.';

drop trigger if exists trg_category_budgets_updated on public.category_budgets;
create trigger trg_category_budgets_updated
  before update on public.category_budgets
  for each row execute function public.set_updated_at();

-- =========================================================================
-- 5. THE MOTORCYCLE PURCHASE REGISTER
-- =========================================================================
-- What the asset cost and when it was bought — a fact about the machine,
-- entered once. Not a cash line: the CASH that paid for it is the purchase
-- request payout or a cashbook line, and the Fleet sheet shows both.
-- The 0034 lock freezes only a transferred machine's identity columns, so
-- these stay correctable.
alter table public.motorcycles
  add column if not exists purchase_date date,
  add column if not exists purchase_cost integer check (purchase_cost is null or purchase_cost > 0),
  add column if not exists purchase_fund_id uuid references public.funds(id) on delete restrict;

-- =========================================================================
-- 6. ACCESS
-- =========================================================================
alter table public.funds enable row level security;
alter table public.cashbook_entries enable row level security;
alter table public.category_budgets enable row level security;
alter table public.month_closes enable row level security;

drop policy if exists funds_staff_read on public.funds;
create policy funds_staff_read on public.funds
  for select to authenticated using (public.is_staff());

drop policy if exists cashbook_staff_read on public.cashbook_entries;
create policy cashbook_staff_read on public.cashbook_entries
  for select to authenticated using (public.is_staff());

drop policy if exists category_budgets_staff_read on public.category_budgets;
create policy category_budgets_staff_read on public.category_budgets
  for select to authenticated using (public.is_staff());

drop policy if exists month_closes_staff_read on public.month_closes;
create policy month_closes_staff_read on public.month_closes
  for select to authenticated using (public.is_staff());

revoke insert, update, delete, truncate on public.funds from anon, authenticated;
revoke insert, update, delete, truncate on public.cashbook_entries from anon, authenticated;
revoke insert, update, delete, truncate on public.category_budgets from anon, authenticated;
revoke insert, update, delete, truncate on public.month_closes from anon, authenticated;

revoke all on function public.guard_cashbook_entry() from public, anon, authenticated;
revoke all on function public.guard_month_close() from public, anon, authenticated;
