import assert from 'node:assert/strict';
import test from 'node:test';
import tokenPairs from '../design/tokens/contrast.pairs.json' with {type: 'json'};
import {
  BUILT_IN_PRESETS,
  COLOR_CHECKS,
  contrast,
  DEFAULT_THEME,
  readable,
  resolveColors,
  type Theme,
  THEME_COLORS,
  type ThemeColor,
  weakestCheck,
} from '../src/shared/theme-colors.ts';
import {
  parseHex,
  parseTheme,
  presetNameProblem,
  themeSchemaText,
  themeText,
} from '../src/shared/theme-file.ts';

const MODES = ['light', 'black'] as const;

/** Themes further from Trivium's own than any preset: amber, and light and dark the wrong way round. */
const OTHERS: Array<{name: string; theme: Theme}> = [
  {
    name: 'amber',
    theme: {
      light: {
        main: '#9A5B00',
        text: '#3A2604',
        background: '#FFFAF0',
        frame: '#F3E8D3',
      },
      black: {
        main: '#FFB000',
        text: '#FFCF70',
        background: '#16100A',
        frame: '#0D0905',
      },
    },
  },
  {
    name: 'inverted',
    theme: {
      light: {
        main: '#88AAFF',
        text: '#EEEEEE',
        background: '#202030',
        frame: '#101018',
      },
      black: {
        main: '#2244CC',
        text: '#222222',
        background: '#FFFFFF',
        frame: '#EEEEEE',
      },
    },
  },
];

/** The semantic token each theme color stands in for. */
const TOKENS: Record<string, ThemeColor> = {
  'accent': 'main',
  'ink': 'text',
  'surface': 'background',
  'chrome': 'frame',
  'accent-text': 'link',
  'ink-2': 'textSecondary',
  'ink-3': 'textMuted',
  'ink-4': 'textFaint',
  'secondary': 'frameText',
  'muted': 'frameTextMuted',
  'soft': 'selection',
  'tray': 'panel',
  'tab': 'hover',
  'ring-track': 'track',
  'add': 'added',
  'add-bg': 'addedBackground',
  'del': 'removed',
  'del-bg': 'removedBackground',
  'warn': 'warning',
  'warn-bg': 'warningBackground',
  'syntax-keyword': 'codeKeyword',
  'syntax-string': 'codeString',
  'syntax-constant': 'codeConstant',
  'syntax-comment': 'codeComment',
  'syntax-title': 'codeTitle',
  'syntax-tag': 'codeTag',
};

await test("Trivium's own theme resolves to the design tokens, with nothing worked out", () => {
  const light = resolveColors('light', DEFAULT_THEME.light);
  const black = resolveColors('black', DEFAULT_THEME.black);
  assert.equal(light.link, '#1E46B8');
  assert.equal(light.frameTextMuted, '#556178');
  assert.equal(light.buttonText, '#FFFFFF');
  assert.equal(black.selection, '#1B2440');
  assert.equal(black.codeTag, '#7EE787');
  assert.deepEqual(Object.keys(light).sort(), [...THEME_COLORS].sort());
});

await test('every preset, and themes far from them, pass every contrast check', () => {
  for (const {name, theme} of [...BUILT_IN_PRESETS, ...OTHERS]) {
    for (const mode of MODES) {
      const colors = resolveColors(mode, theme[mode]);
      for (const key of THEME_COLORS) {
        assert.match(colors[key], /^#[\dA-F]{6}$/, `${name} ${mode} ${key}`);
        const check = weakestCheck(key, colors);
        assert.ok(
          !check || check.ratio >= check.min,
          `${name} ${mode}: ${key} on ${check?.on} is ${check?.ratio.toFixed(2)}`,
        );
      }
    }
  }
});

await test('worked out colors keep the pairs the design tokens are held to', () => {
  const own = MODES.map(mode => resolveColors(mode, DEFAULT_THEME[mode]));
  let checked = 0;
  for (const {fg, bg, kind} of tokenPairs.pairs) {
    // Text on the main color is the theme's buttonText, checked above.
    const isLabel = fg === 'surface' && bg === 'accent';
    const front = TOKENS[fg];
    const back = TOKENS[bg];
    if (isLabel || !front || !back) {
      continue;
    }
    const min = kind === 'text' ? 4.5 : 3;
    // A pair Trivium's own colors miss is recorded debt, not this module's.
    if (own.some(colors => contrast(colors[front], colors[back]) < min)) {
      continue;
    }
    checked++;
    for (const {name, theme} of [...BUILT_IN_PRESETS, ...OTHERS]) {
      for (const mode of MODES) {
        const colors = resolveColors(mode, theme[mode]);
        const ratio = contrast(colors[front], colors[back]);
        assert.ok(
          ratio >= min,
          `${name} ${mode}: ${fg} on ${bg} is ${ratio.toFixed(2)}`,
        );
      }
    }
  }
  assert.ok(checked > 30, `only ${checked} pairs checked`);
});

await test('a color the theme sets is used as it is, and the ones it does not touch stay', () => {
  const light = {...DEFAULT_THEME.light, main: '#FFDD00', textMuted: '#D9A3B8'};
  const colors = resolveColors('light', light);
  assert.equal(colors.main, '#FFDD00');
  assert.equal(colors.textMuted, '#D9A3B8');
  assert.equal(colors.buttonText, '#000000');
  assert.equal(colors.hover, '#E0E5EE');
  assert.equal(weakestCheck('main', colors)?.min, 3);
  assert.ok((weakestCheck('main', colors)?.ratio ?? 9) < 3);
});

await test('readable moves a color no further than it has to', () => {
  assert.equal(readable('#16171B', ['#FFFFFF'], 4.5), '#16171B');
  const fixed = readable('#D9A3B8', ['#FFFFFF'], 4.5);
  assert.ok(contrast(fixed, '#FFFFFF') >= 4.5);
  assert.ok(contrast(fixed, '#FFFFFF') < 4.8);
});

await test('a theme survives being written and read, byte order mark or not', () => {
  const theme: Theme = {
    ...DEFAULT_THEME,
    light: {...DEFAULT_THEME.light, codeTag: '#00AA55'},
  };
  const text = themeText(theme, './theme.schema.json');
  assert.deepEqual(parseTheme(text), {theme});
  assert.deepEqual(parseTheme(`\uFEFF${text}`), {theme});
  assert.match(text, /"codeTag": "#00aa55"/);
});

await test('a mistake says what it is and which line it is on', () => {
  const text = themeText(DEFAULT_THEME, './theme.schema.json');
  const problem = (from: string, to: string) => {
    const reading = parseTheme(text.replace(from, to));
    assert.ok('problem' in reading, to);
    return reading.problem;
  };
  assert.deepEqual(problem('"#16171b"', '"#1617"'), {
    kind: 'color',
    name: 'text',
    value: '#1617',
    line: 6,
  });
  assert.deepEqual(problem('"#ecedef"', 'null'), {
    kind: 'color',
    name: 'text',
    value: 'null',
    line: 12,
  });
  assert.deepEqual(problem('"text": "#16171b"', '"txet": "#16171b"'), {
    kind: 'unknown',
    name: 'txet',
    line: 6,
  });
  assert.deepEqual(problem('    "text": "#16171b",\n', ''), {
    kind: 'missing',
    name: 'text',
    mode: 'light',
    line: 4,
  });
  assert.deepEqual(problem('"black"', '"dark"'), {
    kind: 'missing',
    name: 'black',
  });
  assert.deepEqual(problem('"#16171b"', '"#fefefe"'), {
    kind: 'lost',
    mode: 'light',
    line: 6,
  });
  // Not a token at all, a comma too many, and a file cut short.
  assert.deepEqual(problem('"#16171b"', '#16171b'), {kind: 'json', line: 6});
  assert.deepEqual(problem('"#edf0f5"', '"#edf0f5",'), {
    kind: 'json',
    line: 9,
  });
  assert.deepEqual(problem('\n  }\n}\n', ''), {kind: 'json', line: 14});
  assert.deepEqual(parseTheme('[]'), {problem: {kind: 'json'}});
});

await test('the schema lists every color, with the contrast it needs', () => {
  const listed = new Map(
    [
      ...themeSchemaText().matchAll(
        /"(\w+)": \{\s*"\$ref": "#\/\$defs\/color",\s*"description": "([^"]*)"/g,
      ),
    ].map(([, name = '', description = '']) => [name, description]),
  );
  assert.deepEqual([...listed.keys()], [...THEME_COLORS]);
  for (const key of THEME_COLORS) {
    for (const {on} of COLOR_CHECKS[key] ?? []) {
      assert.ok(listed.get(key)?.includes(on), key);
    }
  }
});

await test('preset names have to work as file names and leave the built-in ones alone', () => {
  assert.equal(presetNameProblem('Sea glass'), undefined);
  assert.equal(presetNameProblem('海のガラス'), undefined);
  assert.equal(presetNameProblem('  '), 'empty');
  assert.equal(presetNameProblem('paper'), 'built-in');
  for (const name of ['a/b', '..', 'a.', 'NUL', 'com1.x', 'a\nb', ' a']) {
    assert.equal(presetNameProblem(name), 'characters', JSON.stringify(name));
  }
  assert.equal(presetNameProblem('x'.repeat(41)), 'characters');
});

await test('hex colors are read with or without the #', () => {
  assert.equal(parseHex('2b5ce6'), '#2B5CE6');
  assert.equal(parseHex(' #2B5CE6 '), '#2B5CE6');
  assert.equal(parseHex('#2b5'), undefined);
});
