import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnose, STATUS_ICON } from '../../src/services/diagnose.js';

test('common live-site errors point at the right fix', () => {
  assert.match(diagnose('Supabase setup is missing. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY'), /VITE_SUPABASE_URL/);
  assert.match(diagnose('Anonymous sign-ins are disabled'), /Allow anonymous sign-ins/);
  assert.match(diagnose('The data is not readable yet.'), /migrate-postgres/);
  assert.match(diagnose('Could not load data (403).'), /migrate-postgres/);
  assert.match(diagnose('Tournament setup could not finish: The request failed (404).'), /Edge Function/);
  assert.match(diagnose('The request failed (502).'), /bash ship\.sh/);
  assert.match(diagnose('Could not reach the server. Check your connection and retry.'), /could not reach Supabase/);
  assert.match(diagnose('Failed to fetch'), /could not reach Supabase/);
  assert.match(diagnose('something odd'), /console/);
  assert.match(diagnose(undefined), /console/);
  for (const text of ['x', 'Failed to fetch', 'The data is not readable yet.']) assert.doesNotMatch(diagnose(text), /firebase/i);
});
test('every status has an icon', () => assert.deepEqual(Object.keys(STATUS_ICON).sort(), ['fail', 'ok', 'running', 'warn']));
