// Write the current proofs (bundled file + newer ones from live queue batches in AMP) back to data/proofs.json,
// so a live batch reuses the newest proven script and merges onto the newest runs.
// usage: node tools/prover/proofs_dump.mjs data/proofs.json
import fs from 'node:fs';
import { proofs, sync } from '../../lib/proofs.mjs';
import { q, pool } from '../../lib/db.mjs';
await sync(q);
fs.writeFileSync(process.argv[2], JSON.stringify({ generated_from: ['bundled + AMP'], proofs }));
console.log(Object.keys(proofs).length, 'proofs'); await pool.end();
