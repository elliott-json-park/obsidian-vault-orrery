/* ============================================================================
   check-shader-hooks.mjs — part of npm test

   The planets and their rings are three's own materials with code spliced in
   at a named line. Splicing at a line that is not there does nothing and says
   nothing: the air round the planets, the aurora and the shadow on the rings
   were written, shipped and never once drawn, because <output_fragment> only
   arrived in a later three. So every hook the engine names is looked up here
   in the three it is actually built with.
   ========================================================================= */
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const src = read('../vault-orrery-v2.html'), three = read('../node_modules/three/build/three.module.js');

let failed = 0;
const ok = (cond, what) => { console.log((cond ? '  ok  ' : 'FAIL  ') + what); if (!cond) failed++; };

const hooks = [...new Set([...src.matchAll(/\.replace\(\s*'(#include <\w+>)'/g)].map(m => m[1]))];
ok(hooks.length > 0, `found the hooks (${hooks.length})`);
for (const h of hooks) ok(three.includes(h), `three has ${h}`);

const line = (src.match(/const LIT_OUT = '([^']+)'/) || [])[1];
ok(line, 'the engine names the line a finished colour is written on');
for (const m of ['meshphong_frag', 'meshbasic_frag']) {
  const i = three.search(new RegExp(`\\b(const|var) ${m} = `)), end = three.indexOf(';\n', i);
  ok(i >= 0 && line && three.slice(i, end).includes(line), `${m} writes its colour on that line`);
}
ok((src.match(/^\s+litOut\(sh,/gm) || []).length === 3, 'the air, the surface light and the ring shadow all go in through it');

if (failed) { console.error(`check-shader-hooks: ${failed} failed`); process.exit(1); }
console.log('check-shader-hooks: all pass');
