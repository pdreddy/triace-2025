import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planImport } from '../../functions/lib/pprcImport.js';
import { buildMultiClub } from '../../functions/lib/pprcMigrate.js';
import { parseLadder, LADDER } from '../../functions/lib/ladder.js';

// The admin UTR upload re-rates everyone from the stored match records (pprcClubs), so a refresh that loads only the
// ratings (pprcMaster) would leave the Ladder out of the next UTR upload.
test('refresh-pprc.sh loads the ratings and the match records every time it imports', () => {
  const script = fs.readFileSync(new URL('../../refresh-pprc.sh', import.meta.url), 'utf8');
  const imports = script.split('\n').filter(line => line.includes('scripts/import-pprc.mjs'));
  assert.ok(imports.length >= 2, 'the dry run and the real import');
  for (const line of imports) assert.match(line, /--only pprcMaster,pprcClubs\b/, line.trim());
});

test('an import of both sections includes the Ladder 2026 match records', () => {
  const ladder = parseLadder(fs.readFileSync(new URL('../../scripts/migration/ladder-2026.psv', import.meta.url), 'utf8'));
  const { tree } = buildMultiClub({ [LADDER.path]: ladder.matches });
  const only = ['pprcMaster', 'pprcClubs'];
  const plan = planImport(tree, { only });
  assert.deepEqual([...plan.sections].sort(), ['pprcClubs', 'pprcMaster']);
  assert.ok(Object.keys(plan.paths).some(p => p.startsWith('pprcClubs/ladder/seasons/y2026/matches/')));
  assert.ok(!Object.keys(planImport(tree, { only: ['pprcMaster'] }).paths).some(p => p.startsWith('pprcClubs/')), 'the old command leaves them out');
  assert.ok(Object.keys(plan.paths).every(p => !p.startsWith('clubs/')), 'the live KOC node is never written');
});
