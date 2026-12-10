import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
globalThis.Path2D = class { constructor() {} };
const result = await build({ entryPoints: ['src/gestures.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { drawGestureArms } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('water front layer contains only palms and cup, not shoulder-to-wrist curves', () => {
  for (const fur of ['#fffefd', '#e4ad92']) {
    let curves = 0, palms = 0;
    const ctx = new Proxy({}, {
      get: (_, key) => key === 'quadraticCurveTo' ? () => curves++ : key === 'ellipse' ? () => palms++ : () => {},
      set: () => true,
    });
    const pose = {kind:'water', amount:1, beat:0.8, leftX:91, rightX:137, leftY:137.4, rightY:137.4};
    drawGestureArms(ctx, fur, pose, false);
    assert.ok(curves > 0, 'forearms must be rendered in the back layer');
    curves = 0; palms = 0;
    drawGestureArms(ctx, fur, pose, true);
    assert.equal(curves, 0, 'front-layer forearms would cross the cheeks');
    assert.equal(palms, 2);
  }
});
