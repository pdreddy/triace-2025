import test from 'node:test';
import assert from 'node:assert/strict';
import { createKocReads } from '../../src/services/supabaseReads.js';

test('KOC reads call read_koc with the path without its leading slash, and poll for changes', async () => {
  const calls = [], rpc = async (fn, args) => { calls.push([fn, args]); return { ok: true }; };
  const reads = createKocReads({ rpc, intervalMs: 5 });
  assert.deepEqual(await reads.get('/koc_s3/teams'), { ok: true });
  assert.deepEqual(calls[0], ['read_koc', { p_path: 'koc_s3/teams' }]);
  const seen = []; const stop = reads.subscribe('koc_s3/matches', value => seen.push(value));
  await new Promise(resolve => setTimeout(resolve, 30)); stop();
  assert.ok(seen.length >= 1 && seen[0].ok);
});
