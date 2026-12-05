/* ============================================================================
   check-start-error.mjs — part of npm test

   When the engine cannot start, the view now shows the reason and, for the
   usual cause (no WebGL context), how to fix it, instead of pointing at the
   developer console (2.9.2, a Reddit report from someone who could not find
   the console). This checks the part that reads the error.
   ========================================================================= */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const out = await build({
  entryPoints: [fileURLToPath(new URL('../src/start-error.ts', import.meta.url))],
  bundle: true, format: 'esm', platform: 'node', write: false,
});
const mod = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const { describeStartError } = mod;

let fails = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.error(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};

eq('three.js WebGL failure', describeStartError(new Error('Error creating WebGL context.')),
  { reason: 'Error creating WebGL context.', webgl: true });
eq('other error', describeStartError(new TypeError("Cannot read properties of undefined (reading 'x')")),
  { reason: "Cannot read properties of undefined (reading 'x')", webgl: false });
eq('string thrown', describeStartError('boom'), { reason: 'boom', webgl: false });
eq('nothing thrown', describeStartError(undefined), { reason: 'Unknown error', webgl: false });
eq('empty message', describeStartError(new Error('')), { reason: 'Error', webgl: false });
eq('whitespace folded', describeStartError(new Error('a\n   b')).reason, 'a b');
eq('long reason cut', describeStartError(new Error('x'.repeat(500))).reason.length, 300);

if (fails) { console.error(`check-start-error: ${fails} failed`); process.exit(1); }
console.log('check-start-error: 7 ok');
