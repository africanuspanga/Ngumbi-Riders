/*
 * Static detection of RLS policies that call a helper function PER ROW.
 *
 * WHY THIS EXISTS
 *
 * 2026-12-03, reported by the owner: "the system feels much heavier and
 * slower." Reads of a 4,281-row table averaged 0.7–1.7 s on the live database.
 * Every policy called its helper bare — `using (is_owner())` — and the helpers
 * are SECURITY DEFINER, which Postgres never inlines, so each call ran once for
 * EVERY ROW the query touched (with its own profile / session lookups). 0043
 * wrapped all 113 policies in a scalar sub-select — `(select public.is_owner())`
 * — which Postgres evaluates once per statement (an InitPlan). Measured:
 * 1,251 ms → 8 ms for the same query.
 *
 * One new policy written the old way brings the per-row cost straight back for
 * that table, and nothing else would notice: the build does not run SQL, unit
 * tests have no database, and the page still RENDERS — just slowly. The
 * migration text says it plainly, which is what this module reads. Same
 * approach as `menu-structure.ts` and `rsc-boundary.ts`: a text scanner,
 * milliseconds inside `npm run verify`.
 *
 * SCOPE
 *
 * Only migrations numbered at or above FIRST_CHECKED_MIGRATION. The older ones
 * are applied and immutable (rule 8) and 0043 restates every policy they
 * created, so scanning them would only report history.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** 0043 is the migration that made the wrapped form the rule. */
export const FIRST_CHECKED_MIGRATION = 43;

/** The no-argument helpers our policies call. None depends on the row. */
export const RLS_HELPERS = [
  'is_owner',
  'is_staff',
  'is_accountant',
  'current_rider_id',
  'auth.uid',
  'auth.jwt',
] as const;

export type PolicyViolation = {
  file: string;
  policy: string;
  call: string;
};

const HELPER_CALL = new RegExp(
  String.raw`(?:public\.)?(${RLS_HELPERS.map((h) => h.replace('.', String.raw`\.`)).join('|')})\s*\(\s*\)`,
  'gi',
);

/** `create policy` / `alter policy` statements, up to their terminating `;`. */
const POLICY_STATEMENT = /\b(create|alter)\s+policy\s+("?[\w ]+?"?)\s+on\b[\s\S]*?;/gi;

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
}

/** Every helper call in one policy statement that is not `(select helper())`. */
function bareCalls(statement: string): string[] {
  const out: string[] = [];
  for (const m of statement.matchAll(HELPER_CALL)) {
    const before = statement.slice(0, m.index).replace(/\s+$/, '');
    if (!/\bselect$/i.test(before)) out.push(m[0]);
  }
  return out;
}

export function findPolicyViolationsInSql(sql: string, file = '<sql>'): PolicyViolation[] {
  const out: PolicyViolation[] = [];
  for (const m of stripComments(sql).matchAll(POLICY_STATEMENT)) {
    const policy = (m[2] ?? '').replace(/"/g, '').trim();
    for (const call of bareCalls(m[0])) out.push({ file, policy, call });
  }
  return out;
}

export function findPolicyViolations(repoRoot: string): PolicyViolation[] {
  const dir = join(repoRoot, 'supabase', 'migrations');
  const out: PolicyViolation[] = [];
  for (const name of readdirSync(dir).sort()) {
    const n = Number(/^(\d{4})_/.exec(name)?.[1]);
    if (!Number.isFinite(n) || n < FIRST_CHECKED_MIGRATION || !name.endsWith('.sql')) continue;
    out.push(...findPolicyViolationsInSql(readFileSync(join(dir, name), 'utf8'), name));
  }
  return out;
}

export function formatPolicyViolations(violations: readonly PolicyViolation[]): string {
  return violations
    .map(
      (v) =>
        `${v.file}: policy "${v.policy}" calls ${v.call} per row — write (select ${v.call}) so Postgres evaluates it once per query`,
    )
    .join('\n');
}
