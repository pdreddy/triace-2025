export function diagnose() {
  return 'Check your connection, then verify that the club API can reach PostgreSQL and the database schema is installed.';
}
export const STATUS_ICON = { ok: '✓', fail: '✗', warn: '!', running: '…' };
