import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import test from 'node:test';
import postcss from 'postcss';
import {
  MEMORY_COLORS,
  NEUTRAL,
  SECTION_COLORS,
  THEMES,
  palette,
  resolveScheme,
  sectionTheme,
  themeVars,
} from '../src/renderer/theme.ts';
import golden from './standards/fixtures/day-one-palette.json' with {type: 'json'};
import {
  buildModel,
  collectTokens,
  contrastRatio,
  DARK_SCHEME,
  loadSources,
  OUTPUTS,
  resolveAliases,
} from './standards/ui/tokens.mjs';

await test('all 13 original themeVars palettes agree with generated TS and shipped CSS variables', () => {
  const themes = new Map(Object.entries({...THEMES, neutral: NEUTRAL}));
  for (const [scope, accents] of Object.entries({
    section: SECTION_COLORS,
    memory: MEMORY_COLORS,
  })) {
    for (const [name, accent] of Object.entries(accents)) {
      themes.set(scope + '-' + name, {...NEUTRAL, ...accent});
    }
  }
  const css = postcss.parse(readFileSync(OUTPUTS.css, 'utf8'));
  assert.deepEqual([...themes.keys()].sort(), Object.keys(golden).sort());
  for (const [name, expected] of Object.entries(golden)) {
    const theme = themes.get(name);
    assert.ok(theme);
    assert.deepEqual(themeVars(theme), expected, name);
    const vars: Record<string, string> = {};
    css.walkRules(rule => {
      if (rule.selector.replace(/["']/g, '') === '[data-theme=' + name + ']') {
        rule.walkDecls(decl => {
          vars[decl.prop] = decl.value.toUpperCase();
        });
      }
    });
    assert.deepEqual(vars, expected, name);
  }
});

await test('WCAG relative luminance uses the sRGB transfer function without rounding the threshold', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(contrastRatio('#ABCDEF', '#ABCDEF'), 1);
  assert.ok(contrastRatio('#777777', '#FFFFFF') < 4.5);
  assert.ok(contrastRatio('#767676', '#FFFFFF') > 4.5);
});

await test('check reports drift in both generated files without rewriting them', () => {
  const root = mkdtempSync(join(tmpdir(), 'trivium-tokens-'));
  try {
    cpSync('design/tokens', join(root, 'design/tokens'), {recursive: true});
    for (const file of Object.values(OUTPUTS)) {
      mkdirSync(join(root, dirname(file)), {recursive: true});
      writeFileSync(join(root, file), 'drift');
    }
    const result = spawnSync(
      process.execPath,
      ['scripts/standards/ui/tokens.mjs', '--root', root, '--check'],
      {encoding: 'utf8'},
    );
    assert.equal(result.status, 1, result.stderr);
    for (const file of Object.values(OUTPUTS)) {
      assert.ok(result.stderr.includes(file), result.stderr);
      assert.equal(readFileSync(join(root, file), 'utf8'), 'drift');
    }
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

await test('semantic roles require a color even when a different DTCG type is valid', async () => {
  const {docs} = await loadSources();
  const {values} = resolveAliases(collectTokens(docs).tokens);
  const path = 'theme.code.accent';
  values.set(path, {path, type: 'number', value: 1});
  const {errors} = buildModel(
    values,
    docs['design/tokens/semantic.tokens.json'],
  );
  assert.ok(errors.includes(path + ': expected color, received number'));
});

await test('Auto follows the system; Light and Black ignore it', () => {
  assert.equal(resolveScheme('auto', true), 'dark');
  assert.equal(resolveScheme('auto', false), 'light');
  assert.equal(resolveScheme(undefined, true), 'dark');
  assert.equal(resolveScheme('light', true), 'light');
  assert.equal(resolveScheme('black', false), 'dark');
});

await test('the dark palettes agree with the shipped [data-color-scheme=dark] CSS', () => {
  const dark = palette('dark');
  const contexts = new Map<string, Record<string, string>>([
    ['code', themeVars('code', 'dark')],
    ['neutral', themeVars(dark.neutral)],
  ]);
  for (const name of Object.keys(SECTION_COLORS)) {
    contexts.set('section-' + name, themeVars(sectionTheme(name, 'dark')));
  }
  for (const [name, accent] of Object.entries(dark.memory)) {
    contexts.set('memory-' + name, themeVars({...dark.neutral, ...accent}));
  }
  const css = postcss.parse(readFileSync(OUTPUTS.css, 'utf8'));
  const scheme = DARK_SCHEME.replace(/["']/g, '');
  for (const [name, expected] of contexts) {
    assert.notDeepEqual(
      expected,
      themeVars(name === 'code' ? 'code' : NEUTRAL),
    );
    const vars: Record<string, string> = {};
    css.walkRules(rule => {
      if (
        rule.selector
          .replace(/["']/g, '')
          .includes(scheme + '[data-theme=' + name + ']')
      ) {
        rule.walkDecls(decl => {
          vars[decl.prop] = decl.value.toUpperCase();
        });
      }
    });
    assert.deepEqual(vars, expected, name);
  }
  let surface = '';
  css.walkRules(rule => {
    if (rule.selector.replace(/["']/g, '') === scheme) {
      rule.walkDecls('--surface', decl => {
        surface = decl.value.toUpperCase();
      });
    }
  });
  assert.equal(surface, dark.global.surface);
});

await test('the dark scheme must name every colour the light one does', async () => {
  const {docs} = await loadSources();
  const {values} = resolveAliases(collectTokens(docs).tokens);
  values.delete('dark.global.surface');
  const {errors} = buildModel(
    values,
    docs['design/tokens/semantic.tokens.json'],
  );
  assert.ok(
    errors.some(error => error.startsWith('dark.global: names')),
    errors.join('\n'),
  );
});
