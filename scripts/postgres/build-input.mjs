// Writes the KOC export the PPRC builder should read: the koc2 export, with KOC 3 (koc_s3) from the po-bid export when that has more matches.
//   node scripts/postgres/build-input.mjs <koc2 export> <po-bid export or -> <out file>
import fs from 'node:fs';
import { builderInput } from './transform.mjs';

const [, , koc2File, pobidFile, outFile] = process.argv;
if (!koc2File || !outFile) { console.error('usage: build-input.mjs <koc2 export> <po-bid export or -> <out file>'); process.exit(2); }
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), matches = d => Object.keys(d?.koc_s3?.matches || {}).length;
const koc2 = read(koc2File), pobid = pobidFile && pobidFile !== '-' && fs.existsSync(pobidFile) ? read(pobidFile) : null, input = builderInput(koc2, pobid);
fs.writeFileSync(outFile, JSON.stringify(input));
console.log(`KOC 3 matches: koc2-20fb8 has ${matches(koc2)}${pobid ? `, po-bid has ${matches(pobid)}` : ''}; using ${matches(input)}.`);
