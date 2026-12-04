import assert from 'node:assert/strict';
import test from 'node:test';
import {checkAllowlist, freeze} from './standards/ui/css-freeze.mjs';

const original = '.card { color: #ffffff; padding: 2px; }';
for (const [label, css] of [
  ['new selector', original + ' .extra {}'],
  ['new declaration', original.replace('2px;', '2px; margin: 0;')],
  ['duplicate declaration', original.replace('2px;', '2px; padding: 2px;')],
  ['hex', original.replace('#ffffff', '#123')],
  ['rgb', original.replace('#ffffff', 'rgb(1 2 3)')],
  ['hsl', original.replace('#ffffff', 'hsl(0 0% 30%)')],
  ['important', original.replace('2px', '2px !important')],
  ['new nested context', '@media print {' + original + '}'],
  ['new import', "@import 'other.css';" + original],
  ['raw token fallback', original.replace('#ffffff', 'var(--surface, #fff)')],
]) {
  test('freeze rejects ' + label, () => {
    assert.throws(() => freeze(original, css), /css-freeze/);
  });
}
test('freeze allows deletions and a registered token replacement', () => {
  freeze(original, '.card { color: var(--surface); }', new Set(['--surface']));
  freeze(original, '');
  assert.throws(
    () => freeze(original, '.card { color: var(--unknown); }', new Set()),
    /css-freeze/,
  );
});
test('CSS inventory rejects a new sheet anywhere in the snapshot', () => {
  assert.throws(() => checkAllowlist(['tools/extra.CSS'], []), /css-allowlist/);
  checkAllowlist(['src/approved.css', 'index.html'], ['src/approved.css']);
});
