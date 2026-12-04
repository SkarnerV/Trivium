import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import postcss from 'postcss';
import {bundles} from './bundles.mjs';
import {checkCollisions} from './standards/ui/collisions.mjs';

test('the Electron styles bundle contains xterm, legacy UI, design tokens and disjoint Tailwind utilities', async () => {
  const result = await build({...bundles.styles, write: false});
  const css = result.outputFiles[0].text;
  assert.ok(
    css.startsWith('@layer theme, base, legacy, components, utilities;'),
  );
  const layers = postcss.parse(css);
  /** @type {string[]} */
  const legacy = [];
  layers.walkAtRules('layer', layer => {
    if (layer.params === 'legacy') {
      legacy.push(layer.toString());
    }
  });
  assert.match(legacy.join('\n'), /\.xterm-viewport\b/);
  assert.match(legacy.join('\n'), /\.agent-avatar\b/);
  assert.match(css, /--accent-ring:/);
  const check = await checkCollisions(process.cwd(), css);
  assert.ok(check.generated.size > 0);
  assert.deepEqual(check.errors, []);
});
