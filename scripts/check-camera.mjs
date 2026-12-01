/* ============================================================================
   check-camera.mjs — part of npm test

   Two ways the camera stopped answering on a big vault (2.9.1, a Reddit
   report from a 4,230-note vault):

   1. The wheel stopped at a fixed 24,000 units and the opening frame at
      22,000, so from about twelve hundred notes the vault opened with its
      outer systems off screen and could not be pulled back to see them.
      zoomBy now clamps to DIST_MAX, which fitView raises to the vault.

   2. A drag that ended without a release (pointercancel, lost capture, the
      window losing focus) stayed alive, and the view kept turning with the
      mouse while no button was held. dropDrag lets go, and a buttonless
      mouse move lets go too.

   The functions are pulled out of the engine source rather than copied, so
   the test keeps following the original.
   ========================================================================= */
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../vault-orrery-v2.html', import.meta.url), 'utf8');

const grab = (name, head) => {
  const i = src.indexOf(head);
  if (i < 0) throw new Error('not found: ' + name);
  let j = src.indexOf('{', i), depth = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(i, k + 1);
};

let fails = 0;
const ok = (name, cond, extra) => {
  console.log((cond ? '  ok  ' : '  FAIL ') + name + (extra ? ' -> ' + extra : ''));
  if (!cond) fails++;
};

/* --- 1. the zoom ceiling follows the vault ------------------------------- */
const zs = { rig: { distD: 1000 }, DIST_MAX: 24000, nudge: () => {},
             clamp: (v, a, b) => v < a ? a : (v > b ? b : v) };
const zoomBy = new Function('s', 'with (s) {' + grab('zoomBy', 'function zoomBy(') +
                            '} return zoomBy;')(zs);
for (let i = 0; i < 60; i++) zoomBy(1.2);
ok('a small vault still stops at the old ceiling', zs.rig.distD === 24000, String(zs.rig.distD));
zs.DIST_MAX = 70000;
for (let i = 0; i < 60; i++) zoomBy(1.2);
ok('a big vault can pull back past it', zs.rig.distD === 70000, String(zs.rig.distD));

const fit = grab('fitView', 'function fitView(');
ok('fitView raises DIST_MAX to the vault it framed',
   /DIST_MAX\s*=\s*Math\.max\(DIST_MAX_0,/.test(fit));
ok('fitView no longer pins the opening frame at 22000', !/22000/.test(fit));
ok('the far plane makes room for the longer pull-back',
   /DIST_MAX \* 2/.test(grab('applyDepth', 'function applyDepth(')));

/* --- 2. a drag that never got its release lets go ------------------------ */
const ds = { dragging: 1, dragNodeIdx: -1, grabbed: -1, dispActive: new Set() };
const dropDrag = new Function('s', 'with (s) {' + grab('dropDrag', 'function dropDrag(') +
                              '} return dropDrag;')(ds);
dropDrag();
ok('an orbit drag is dropped', ds.dragging === 0);
Object.assign(ds, { dragging: 1, dragNodeIdx: 5, grabbed: 5 });
dropDrag();
ok('a moved body is handed back to its spring',
   ds.dragging === 0 && ds.dragNodeIdx === -1 && ds.grabbed === -1 && ds.dispActive.has(5));

for (const [what, rx] of [
  ['pointercancel', /canvas\.addEventListener\('pointercancel', dropDrag\)/],
  ['lost capture', /canvas\.addEventListener\('lostpointercapture'/],
  ['window blur', /^addEventListener\('blur', dropDrag\)/m],
  ['a buttonless mouse move', /e\.pointerType === 'mouse' && e\.buttons === 0\) dropDrag\(\)/],
]) ok('the drag ends on ' + what, rx.test(src));

/* --- 3. the first card names the pan ------------------------------------ */
ok('FIRST FLIGHT has a right-drag line', /data-i18n="intro\.k7"/.test(src) && /'intro\.k7':/.test(src));

console.log(fails ? '\n' + fails + ' camera check(s) failed' : '\nall camera checks pass');
process.exit(fails ? 1 : 0);
