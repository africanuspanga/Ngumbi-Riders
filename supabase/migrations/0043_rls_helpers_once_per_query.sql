-- 0043 — evaluate the RLS helper functions ONCE PER QUERY, not once per row
-- (performance, 2026-12-03, D-059).
--
-- THE COMPLAINT
--
-- The owner reported the system had become "much heavier and slower". The
-- live pg_stat_statements said why. Reads of payment_obligations — a 4,281-row
-- table — averaged 0.7–1.7 SECONDS and peaked at 7.6 s. The unread-notification
-- count in the header bell (2,783 rows) averaged 131 ms on every back-office
-- page. Tables this small should answer in single-digit milliseconds.
--
-- THE CAUSE
--
-- Every policy called its helper bare: `using (is_owner())`,
-- `using (rider_id = current_rider_id())`. The helpers are SECURITY DEFINER,
-- and Postgres never inlines a SECURITY DEFINER function, so a bare call is
-- evaluated for EVERY ROW the query touches. Postgres ORs the permissive
-- policies, and the planner put the owner's check LAST:
--
--   Filter: (is_accountant() OR (rider_id = current_rider_id()) OR is_owner())
--
-- So for each row the owner reads, three functions run, each with its own
-- lookups (profiles, riders, app_settings, staff_verified_sessions) and its own
-- parse of the JWT claims. 0037 (2026-10-24) made is_owner()/is_accountant()
-- call staff_session_ok() as well, adding two more lookups per row. Measured
-- on the live database as the owner: ~0.43 ms per row.
--
-- Build #8 (0042, 2026-12-02) then put the business summary on the dashboard,
-- which paged through all 2,858 instalment rows in three sequential requests —
-- 1.5 s each — on every dashboard load. That is the "last few days".
--
-- THE FIX
--
-- Wrap every helper call in a scalar sub-select: `(select public.is_owner())`.
-- Postgres then evaluates it once, as an InitPlan, and reuses the result for
-- every row. This is Supabase's documented RLS performance pattern
-- (https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select).
-- It is safe here because none of the five helpers takes a row argument; each
-- depends only on the session's JWT (auth.uid(), the session id), which is
-- constant for the whole statement:
--
--   is_owner()  is_accountant()  is_staff()  current_rider_id()  auth.uid()
--
-- WHAT DOES NOT CHANGE
--
-- WHO CAN SEE WHAT. Every expression below is the live expression (read back
-- from pg_policies on 2026-12-03, not retyped) with only the helper calls
-- wrapped. ALTER POLICY keeps each policy's name, command, roles and
-- permissive/restrictive mode; only USING / WITH CHECK are restated. Helpers
-- are schema-qualified so the result cannot depend on the applying session's
-- search_path.
--
-- MEASURED (live, rolled back): the dashboard's instalment query, third page,
-- as the owner — 1,251 ms → 8 ms.
--
-- SAFETY
--
-- ALTER POLICY takes an ACCESS EXCLUSIVE lock on each table. lock_timeout
-- makes the migration fail fast instead of queueing behind a slow read (and
-- making every later read queue behind it). If it times out, simply re-run.
-- The final block refuses to commit if ANY policy in public or storage still
-- calls a helper bare.

begin;

set local lock_timeout = '5s';

alter policy announcement_recipients_owner_all on public.announcement_recipients
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy announcement_recipients_self_read on public.announcement_recipients
  using ((rider_id = (select public.current_rider_id())));

alter policy announcements_owner_all on public.announcements
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy settings_owner_write on public.app_settings
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy application_docs_owner_all on public.application_documents
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy audit_owner_read on public.audit_logs
  using ((select public.is_owner()));

alter policy cash_requests_accountant_read on public.cash_payment_requests
  using ((select public.is_accountant()));

alter policy cash_requests_owner_read on public.cash_payment_requests
  using ((select public.is_owner()));

alter policy cashbook_staff_read on public.cashbook_entries
  using ((select public.is_staff()));

alter policy category_budgets_staff_read on public.category_budgets
  using ((select public.is_staff()));

alter policy certificates_self_read on public.contract_certificates
  using ((EXISTS ( SELECT 1
   FROM riders r
  WHERE ((r.id = contract_certificates.rider_id) AND (r.profile_id = (select auth.uid()))))));

alter policy certificates_staff_read on public.contract_certificates
  using ((select public.is_staff()));

alter policy completion_events_self_read on public.contract_completion_events
  using ((EXISTS ( SELECT 1
   FROM (contract_completion_requests cr
     JOIN riders r ON ((r.id = cr.rider_id)))
  WHERE ((cr.id = contract_completion_events.request_id) AND (r.profile_id = (select auth.uid()))))));

alter policy completion_events_staff_read on public.contract_completion_events
  using ((select public.is_staff()));

alter policy completion_requests_self_read on public.contract_completion_requests
  using ((EXISTS ( SELECT 1
   FROM riders r
  WHERE ((r.id = contract_completion_requests.rider_id) AND (r.profile_id = (select auth.uid()))))));

alter policy completion_requests_staff_read on public.contract_completion_requests
  using ((select public.is_staff()));

alter policy contract_documents_accountant_read on public.contract_documents
  using ((select public.is_accountant()));

alter policy contract_documents_owner_all on public.contract_documents
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy contract_documents_self_read on public.contract_documents
  using ((EXISTS ( SELECT 1
   FROM contracts c
  WHERE ((c.id = contract_documents.contract_id) AND (c.rider_id = (select public.current_rider_id()))))));

alter policy contract_events_accountant_read on public.contract_events
  using ((select public.is_accountant()));

alter policy contract_events_owner_all on public.contract_events
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy contract_events_self_read on public.contract_events
  using ((EXISTS ( SELECT 1
   FROM contracts c
  WHERE ((c.id = contract_events.contract_id) AND (c.rider_id = (select public.current_rider_id()))))));

alter policy contract_signatures_owner_all on public.contract_signatures
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy contract_signatures_self_read on public.contract_signatures
  using ((EXISTS ( SELECT 1
   FROM contracts c
  WHERE ((c.id = contract_signatures.contract_id) AND (c.rider_id = (select public.current_rider_id()))))));

alter policy templates_owner_all on public.contract_templates
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy contract_versions_accountant_read on public.contract_versions
  using ((select public.is_accountant()));

alter policy contract_versions_owner_all on public.contract_versions
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy contract_versions_self_read on public.contract_versions
  using ((EXISTS ( SELECT 1
   FROM contracts c
  WHERE ((c.id = contract_versions.contract_id) AND (c.rider_id = (select public.current_rider_id()))))));

alter policy contracts_accountant_read on public.contracts
  using ((select public.is_accountant()));

alter policy contracts_owner_all on public.contracts
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy contracts_self_read on public.contracts
  using ((rider_id = (select public.current_rider_id())));

alter policy daily_summaries_accountant_read on public.daily_summaries
  using ((select public.is_accountant()));

alter policy summaries_owner_all on public.daily_summaries
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy department_budgets_staff_read on public.department_budgets
  using ((select public.is_staff()));

alter policy department_expenses_staff_read on public.department_expenses
  using ((select public.is_staff()));

alter policy departments_staff_read on public.departments
  using ((select public.is_staff()));

alter policy exemption_requests_accountant_read on public.exemption_requests
  using ((select public.is_accountant()));

alter policy exemptions_owner_all on public.exemption_requests
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy exemptions_self_insert on public.exemption_requests
  with check (((rider_id = (select public.current_rider_id())) AND (status = 'submitted'::exemption_status) AND (decided_by IS NULL) AND (decided_at IS NULL) AND (decision_note IS NULL) AND (postponed_to_date IS NULL) AND (EXISTS ( SELECT 1
   FROM payment_obligations o
  WHERE ((o.id = exemption_requests.obligation_id) AND (o.rider_id = (select public.current_rider_id())))))));

alter policy exemptions_self_read on public.exemption_requests
  using ((rider_id = (select public.current_rider_id())));

alter policy financial_notes_accountant_insert on public.financial_notes
  with check (((select public.is_accountant()) AND (author_id = (select auth.uid()))));

alter policy financial_notes_accountant_read on public.financial_notes
  using ((select public.is_accountant()));

alter policy financial_notes_owner_all on public.financial_notes
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy funds_staff_read on public.funds
  using ((select public.is_staff()));

alter policy guarantor_docs_owner_all on public.guarantor_documents
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy guarantors_owner_all on public.guarantors
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy imports_owner_all on public.import_batches
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy import_rows_owner_all on public.import_rows
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy incidents_owner_all on public.incident_reports
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy incidents_self_insert on public.incident_reports
  with check (((rider_id = (select public.current_rider_id())) AND (status = 'open'::text)));

alter policy incidents_self_read on public.incident_reports
  using ((rider_id = (select public.current_rider_id())));

alter policy login_attempts_owner_read on public.login_attempts
  using ((select public.is_owner()));

alter policy outbox_owner_all on public.message_outbox
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy month_closes_staff_read on public.month_closes
  using ((select public.is_staff()));

alter policy assignments_owner_all on public.motorcycle_assignments
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy assignments_self_read on public.motorcycle_assignments
  using ((rider_id = (select public.current_rider_id())));

alter policy motorcycle_assignments_accountant_read on public.motorcycle_assignments
  using ((select public.is_accountant()));

alter policy expenses_owner_all on public.motorcycle_expenses
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy motorcycle_expenses_accountant_read on public.motorcycle_expenses
  using ((select public.is_accountant()));

alter policy motorcycles_accountant_read on public.motorcycles
  using ((select public.is_accountant()));

alter policy motorcycles_owner_all on public.motorcycles
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy motorcycles_self_read on public.motorcycles
  using ((EXISTS ( SELECT 1
   FROM motorcycle_assignments a
  WHERE ((a.motorcycle_id = motorcycles.id) AND (a.rider_id = (select public.current_rider_id())) AND a.is_active))));

alter policy notifications_owner_all on public.notifications
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy notifications_self_read on public.notifications
  using ((recipient_profile_id = (select auth.uid())));

alter policy notifications_self_update on public.notifications
  using ((recipient_profile_id = (select auth.uid())))
  with check ((recipient_profile_id = (select auth.uid())));

alter policy transfer_docs_staff_read on public.ownership_transfer_documents
  using ((select public.is_staff()));

alter policy allocations_owner_all on public.payment_allocations
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy allocations_self_read on public.payment_allocations
  using ((EXISTS ( SELECT 1
   FROM payments p
  WHERE ((p.id = payment_allocations.payment_id) AND (p.rider_id = (select public.current_rider_id()))))));

alter policy payment_allocations_accountant_read on public.payment_allocations
  using ((select public.is_accountant()));

alter policy payment_events_owner_read on public.payment_events
  using ((select public.is_owner()));

alter policy obligations_owner_all on public.payment_obligations
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy obligations_self_read on public.payment_obligations
  using ((rider_id = (select public.current_rider_id())));

alter policy payment_obligations_accountant_read on public.payment_obligations
  using ((select public.is_accountant()));

alter policy reservations_owner_all on public.payment_reservations
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy payments_accountant_read on public.payments
  using ((select public.is_accountant()));

alter policy payments_owner_all on public.payments
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy payments_self_read on public.payments
  using ((rider_id = (select public.current_rider_id())));

alter policy phone_loan_requests_self_read on public.phone_loan_requests
  using ((EXISTS ( SELECT 1
   FROM riders r
  WHERE ((r.id = phone_loan_requests.rider_id) AND (r.profile_id = (select auth.uid()))))));

alter policy phone_loan_requests_staff_read on public.phone_loan_requests
  using ((select public.is_staff()));

alter policy phone_loans_accountant_read on public.phone_loans
  using ((select public.is_accountant()));

alter policy phone_loans_owner_all on public.phone_loans
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy phone_loans_self_read on public.phone_loans
  using ((EXISTS ( SELECT 1
   FROM riders r
  WHERE ((r.id = phone_loans.rider_id) AND (r.profile_id = (select auth.uid()))))));

alter policy profiles_owner_all on public.profiles
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy profiles_self_read on public.profiles
  using ((id = (select auth.uid())));

alter policy profiles_staff_read on public.profiles
  using (((select public.is_staff()) AND (role = ANY (ARRAY['owner'::user_role, 'accountant'::user_role]))));

alter policy requisitions_staff_read on public.purchase_requisitions
  using ((select public.is_staff()));

alter policy push_owner_all on public.push_subscriptions
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy push_self_all on public.push_subscriptions
  using ((profile_id = (select auth.uid())))
  with check ((profile_id = (select auth.uid())));

alter policy receipts_accountant_read on public.receipts
  using ((select public.is_accountant()));

alter policy receipts_owner_all on public.receipts
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy receipts_self_read on public.receipts
  using ((EXISTS ( SELECT 1
   FROM payments p
  WHERE ((p.id = receipts.payment_id) AND (p.rider_id = (select public.current_rider_id()))))));

alter policy requisition_documents_staff_read on public.requisition_documents
  using ((select public.is_staff()));

alter policy requisition_items_staff_read on public.requisition_items
  using ((select public.is_staff()));

alter policy requisition_retirements_staff_read on public.requisition_retirements
  using ((select public.is_staff()));

alter policy applications_owner_all on public.rider_applications
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy rider_docs_owner_all on public.rider_documents
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy rider_docs_self_read on public.rider_documents
  using (((rider_id = (select public.current_rider_id())) AND rider_viewable));

alter policy rider_private_owner_all on public.rider_private_data
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy riders_accountant_read on public.riders
  using ((select public.is_accountant()));

alter policy riders_owner_all on public.riders
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy riders_self_read on public.riders
  using ((id = (select public.current_rider_id())));

alter policy risk_owner_all on public.risk_snapshots
  using ((select public.is_owner()))
  with check ((select public.is_owner()));

alter policy staff_certificates_owner_read on public.staff_certificates
  using ((select public.is_owner()));

alter policy staff_certificates_self_read on public.staff_certificates
  using ((EXISTS ( SELECT 1
   FROM staff_profiles sp
  WHERE ((sp.id = staff_certificates.staff_profile_id) AND (sp.profile_id = (select auth.uid()))))));

alter policy staff_profiles_owner_read on public.staff_profiles
  using ((select public.is_owner()));

alter policy staff_profiles_self_read on public.staff_profiles
  using ((profile_id = (select auth.uid())));

alter policy job_runs_owner_read on public.system_job_runs
  using ((select public.is_owner()));

alter policy website_leads_owner_read on public.website_leads
  using ((select public.is_owner()));

alter policy storage_contract_certificates_owner on storage.objects
  using (((bucket_id = 'contract-certificates'::text) AND (select public.is_owner())))
  with check (((bucket_id = 'contract-certificates'::text) AND (select public.is_owner())));

alter policy storage_owner_all on storage.objects
  using (((bucket_id = ANY (ARRAY['application-documents'::text, 'rider-documents'::text, 'guarantor-documents'::text, 'contract-documents'::text, 'receipts'::text, 'incident-attachments'::text, 'import-files'::text])) AND (select public.is_owner())))
  with check (((bucket_id = ANY (ARRAY['application-documents'::text, 'rider-documents'::text, 'guarantor-documents'::text, 'contract-documents'::text, 'receipts'::text, 'incident-attachments'::text, 'import-files'::text])) AND (select public.is_owner())));

alter policy storage_ownership_transfers_owner on storage.objects
  using (((bucket_id = 'ownership-transfers'::text) AND (select public.is_owner())))
  with check (((bucket_id = 'ownership-transfers'::text) AND (select public.is_owner())));

alter policy storage_requisition_documents_owner on storage.objects
  using (((bucket_id = 'requisition-documents'::text) AND (select public.is_owner())))
  with check (((bucket_id = 'requisition-documents'::text) AND (select public.is_owner())));

alter policy storage_staff_documents_owner on storage.objects
  using (((bucket_id = 'staff-documents'::text) AND (select public.is_owner())))
  with check (((bucket_id = 'staff-documents'::text) AND (select public.is_owner())));

-- Nothing may be left calling a helper per row. pg_get_expr renders the
-- wrapped form as "( SELECT is_owner() AS is_owner)", so a bare call is one
-- NOT preceded by "SELECT ".
do $$
declare
  missed text;
begin
  select string_agg(format('%s.%s.%s', schemaname, tablename, policyname), ', ')
    into missed
    from pg_policies
   where schemaname in ('public', 'storage')
     and (coalesce(qual, '') || ' ' || coalesce(with_check, ''))
         ~ '(?<!SELECT )(\m(public\.)?(is_owner|is_staff|is_accountant|current_rider_id)|auth\.uid)\(\)';
  if missed is not null then
    raise exception '0043: policies still call an RLS helper per row: %', missed;
  end if;
end
$$;

commit;
