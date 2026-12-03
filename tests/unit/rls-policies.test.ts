/*
 * The gate that keeps "the system got slow" from coming back (2026-12-03).
 *
 * A policy that calls an RLS helper bare — `using (is_owner())` — runs that
 * SECURITY DEFINER function once for EVERY ROW a query touches. On the live
 * database that made a 4,281-row table take up to 7.6 s to read. 0043 wrapped
 * every policy as `(select public.is_owner())`, evaluated once per query.
 *
 * A page with a slow policy still renders, so the build, the unit tests and
 * the smoke run all stay green while the owner waits. The migration text,
 * however, says it plainly. If this fails, wrap the call — do not skip it.
 */

import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  findPolicyViolations,
  findPolicyViolationsInSql,
  formatPolicyViolations,
} from '@/lib/dev/rls-policies';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

describe('RLS policies — the repository', () => {
  it('evaluates every helper once per query in every migration from 0043 on', () => {
    const violations = findPolicyViolations(REPO_ROOT);
    expect(violations.length === 0 ? '' : '\n' + formatPolicyViolations(violations) + '\n').toBe('');
  });
});

describe('findPolicyViolationsInSql', () => {
  it('flags a bare helper call — the shipped bug', () => {
    const sql = `create policy obligations_owner_all on public.payment_obligations
      for all using (is_owner()) with check (is_owner());`;
    const v = findPolicyViolationsInSql(sql);
    expect(v).toHaveLength(2);
    expect(v[0]).toMatchObject({ policy: 'obligations_owner_all', call: 'is_owner()' });
  });

  it('flags a bare call inside a larger expression and inside EXISTS', () => {
    const sql = `alter policy p on public.t using ((rider_id = current_rider_id()));
      create policy q on public.u for select using (exists (
        select 1 from riders r where r.id = u.rider_id and r.profile_id = auth.uid()));`;
    expect(findPolicyViolationsInSql(sql).map((x) => x.call)).toEqual([
      'current_rider_id()',
      'auth.uid()',
    ]);
  });

  it('flags a schema-qualified bare call', () => {
    const sql = `create policy p on public.t for select using (public.is_staff());`;
    expect(findPolicyViolationsInSql(sql).map((x) => x.call)).toEqual(['public.is_staff()']);
  });

  it('accepts the wrapped form, in any case and spacing', () => {
    const sql = `create policy p on public.t for all
        using ((select public.is_owner())) with check ((SELECT is_owner()));
      alter policy q on public.u using ((rider_id = ( select public.current_rider_id())));
      create policy r on storage.objects for all using (bucket_id = 'x' and (select auth.uid()) is not null);`;
    expect(findPolicyViolationsInSql(sql)).toEqual([]);
  });

  it('ignores helpers in comments, function bodies and other statements', () => {
    const sql = `-- the old way was using (is_owner())
      /* and current_rider_id() per row */
      create or replace function public.is_staff() returns boolean language sql
        as $$ select public.is_owner() or public.is_accountant(); $$;
      select is_owner();`;
    expect(findPolicyViolationsInSql(sql)).toEqual([]);
  });
});
