// Prepare the migration from Firebase console exports: no key files, no network, nothing written to Firebase.
//   node scripts/postgres/from-exports.mjs <dir with the export files> <outDir>
// <dir> holds koc2-20fb8-default-rtdb-export.json (required: the PPRC data is rebuilt from it), and optionally
// multiclub-890ea-default-rtdb-export.json and po-bid-default-rtdb-export.json (kept as raw JSON).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { extraRoots, builderInput } from './transform.mjs';

const [, , dir, outDir = '.local-migration'] = process.argv;
const file = name => path.join(dir || '', `${name}-default-rtdb-export.json`), has = name => fs.existsSync(file(name));
if (!dir || !has('koc2-20fb8')) { console.error('usage: from-exports.mjs <dir> [outDir]; the folder must hold koc2-20fb8-default-rtdb-export.json'); process.exit(2); }
fs.mkdirSync(outDir, { recursive: true });
const read = name => JSON.parse(fs.readFileSync(file(name), 'utf8'));

console.log('Rebuilding the PPRC ratings, names and seasons from the KOC export (the same builder refresh-pprc.sh uses)...');
const koc2 = read('koc2-20fb8'), pobid = has('po-bid') ? read('po-bid') : null, input = builderInput(koc2, pobid), inputFile = path.join(outDir, 'pprc-build-input.json');
const matches = d => Object.keys(d?.koc_s3?.matches || {}).length;
console.log(`KOC 3 matches: koc2-20fb8 has ${matches(koc2)}${pobid ? `, po-bid has ${matches(pobid)}` : ''}; using ${matches(input)}.`);
fs.writeFileSync(inputFile, JSON.stringify(input));
execFileSync('node', ['scripts/migrate-pprc.mjs', inputFile, outDir, 'scripts/migration/name-decisions.json'], { stdio: 'inherit' });
const built = JSON.parse(fs.readFileSync(path.join(outDir, 'multiclub.json'), 'utf8'));
const multiclub = { pprcMaster: built.pprcMaster, pprcClubs: built.clubs ?? built.pprcClubs, ...(has('multiclub-890ea') ? extraRoots(read('multiclub-890ea')) : {}) };
fs.writeFileSync(path.join(outDir, 'pg-multiclub.json'), JSON.stringify(multiclub));
fs.copyFileSync(file('koc2-20fb8'), path.join(outDir, 'pg-koc2.json'));
if (has('po-bid')) fs.copyFileSync(file('po-bid'), path.join(outDir, 'pg-pobid.json')); else fs.rmSync(path.join(outDir, 'pg-pobid.json'), { force: true });
console.log(`Prepared: koc2-20fb8${has('multiclub-890ea') ? ', multiclub-890ea' : ''}${has('po-bid') ? ', po-bid' : ''} (clubs/koc dropped from memory, never saved)`);
