/*
 * Number formatting for the business report: accounting style, the way the
 * owner's workbook reads — thousands separated, negatives in brackets, and a
 * dash where there is no figure at all (which is not the same as zero).
 */

export function money(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  const abs = Math.abs(Math.round(n)).toLocaleString('en-US');
  return n < 0 ? `(${abs})` : abs;
}

export function percent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined) return '—';
  return `${Math.round(ratio * 1000) / 10}%`;
}

export function monthLabel(monthStart: string): string {
  const [y, m] = monthStart.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[Number(m) - 1] ?? m} ${y}`;
}
