import assert from 'node:assert/strict';
import test from 'node:test';
import type {HostEvent} from '../src/shared/protocol.ts';
import {
  BUILT_IN_PRESETS,
  DEFAULT_THEME,
  type Theme,
} from '../src/shared/theme-colors.ts';
import type {ThemeState} from '../src/shared/theme-file.ts';

/** How the window's store shows and saves the theme, with the main process played by the test. */

const onDisk: ThemeState = {
  file: '/theme.json',
  theme: DEFAULT_THEME,
  saved: [],
  skipped: [],
};
const written: string[] = [];
/** Finishes the write under way. */
let finish = () => {};
let emit: (event: HostEvent) => void = () => {};

const host: Record<string, unknown> = {
  onEvent: (listener: typeof emit) => {
    emit = listener;
  },
  getTheme: () => Promise.resolve(onDisk),
  saveTheme: (theme: Theme) => {
    written.push(theme.light.main);
    return new Promise<void>(done => {
      finish = done;
    });
  },
  saveThemePreset: (name: string, theme: Theme) =>
    Promise.resolve({...onDisk, saved: [{name, theme}]}),
};

Object.assign(globalThis, {
  window: {
    trivium: new Proxy(host, {
      get: (target, name: string) => target[name] ?? (() => Promise.resolve()),
    }),
  },
  matchMedia: () => ({matches: false, addEventListener: () => {}}),
  document: {
    documentElement: {
      dataset: {},
      style: {setProperty: () => {}},
    },
  },
});

const store = await import('../src/renderer/store.ts');
await store.init();

/** The main color the window is drawn with. */
const accent = () => store.getState().palette.themes.code.accent;
const settle = () => new Promise(done => setImmediate(done));
const main = (color: string): Theme => ({
  ...DEFAULT_THEME,
  light: {...DEFAULT_THEME.light, main: color},
});

void test('colors show at once, and only the newest waits for the write under way', async () => {
  const saving = store.setTheme(main('#111111'));
  void store.setTheme(main('#222222'));
  void store.setTheme(main('#333333'));
  assert.equal(accent(), '#333333');
  assert.deepEqual(written, ['#111111']);
  finish();
  await settle();
  assert.deepEqual(written, ['#111111', '#333333']);
  finish();
  await saving;
});

void test('saving a preset keeps colors picked since', async () => {
  const saved = store.savePreset('Mine', main('#333333'));
  void store.setTheme(main('#444444'));
  assert.equal(await saved, true);
  finish();
  await settle();
  const {theme} = store.getState();
  assert.equal(theme?.theme.light.main, '#444444');
  assert.deepEqual(
    theme.saved.map(preset => preset.name),
    ['Mine'],
  );
});

void test('a theme file changed by an agent shows in the window', () => {
  const [, paper] = BUILT_IN_PRESETS;
  assert.ok(paper);
  emit({type: 'theme', theme: {...onDisk, theme: paper.theme}});
  assert.equal(accent(), paper.theme.light.main);
});
