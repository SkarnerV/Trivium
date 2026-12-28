import assert from 'node:assert/strict';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {ThemeStore} from '../src/main/themes.ts';
import {
  BUILT_IN_PRESETS,
  DEFAULT_THEME,
  type Theme,
} from '../src/shared/theme-colors.ts';
import type {ThemeState} from '../src/shared/theme-file.ts';

const SEA: Theme = {
  light: {
    main: '#0F766E',
    text: '#10302C',
    background: '#FBFFFE',
    frame: '#DCEFEB',
  },
  black: {...DEFAULT_THEME.black, codeTag: '#5EEAD4'},
};

/** A store in a folder of its own, with what it said changed and a way to wait for the next change. */
async function withStore(
  run: (use: {
    dir: string;
    file: string;
    open: () => ThemeStore;
    changes: ThemeState[];
    changed: (count: number, edit?: () => void) => Promise<ThemeState>;
  }) => Promise<void>,
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'trivium-theme-'));
  const changes: ThemeState[] = [];
  const stores: ThemeStore[] = [];
  let heard = () => {};
  /** An edit is made again until it is heard: on a busy Mac, watching can begin long after the store is open. */
  const changed = async (count: number, edit?: () => void) => {
    const late = AbortSignal.timeout(5000);
    edit?.();
    const again = edit && setInterval(edit, 500);
    try {
      while (changes.length < count) {
        await new Promise<void>((done, fail) => {
          heard = done;
          late.addEventListener('abort', () =>
            fail(new Error(`Only ${changes.length} of ${count} changes heard`)),
          );
        });
      }
    } finally {
      clearInterval(again);
    }
    const last = changes.at(-1);
    assert.ok(last);
    return last;
  };
  try {
    await run({
      dir,
      file: join(dir, 'theme.json'),
      changes,
      changed,
      open: () => {
        const store = new ThemeStore({
          dir,
          onChange: state => {
            changes.push(state);
            heard();
          },
          trash: path => rm(path),
        });
        stores.push(store);
        return store;
      },
    });
  } finally {
    for (const store of stores) {
      store.dispose();
    }
    rmSync(dir, {recursive: true, force: true});
  }
}

await test('a new folder gets a theme file and its schema, and a theme already there is kept', () =>
  withStore(async ({dir, file, open}) => {
    const first = open();
    assert.deepEqual(first.state().theme, DEFAULT_THEME);
    assert.equal(first.state().problem, undefined);
    assert.ok(existsSync(join(dir, 'theme.schema.json')));
    assert.match(readFileSync(file, 'utf8'), /"\$schema": "\.\/theme\.schema/);
    await first.save(SEA);
    assert.deepEqual(open().state().theme, SEA);
  }));

await test('an edit by someone else is heard, and Trivium does not hear its own', () =>
  withStore(async ({file, open, changes, changed}) => {
    const store = open();
    // As a slider does: many saves, none waiting for the one before.
    const themes = Array.from({length: 20}, (_, at) => ({
      ...SEA,
      light: {
        ...SEA.light,
        main: `#0F76${(at + 16).toString(16).toUpperCase()}`,
      },
    }));
    await Promise.all(themes.map(theme => store.save(theme)));
    await new Promise(done => setTimeout(done, 500));
    assert.deepEqual(changes, []);
    assert.deepEqual(store.state().theme, themes.at(-1));

    const text = readFileSync(file, 'utf8');
    const edited = await changed(1, () =>
      writeFileSync(file, text.replace('#10302c', '#223344')),
    );
    assert.equal(edited.theme.light.text, '#223344');
  }));

await test('a mistake keeps the last working colors, through to the fix', () =>
  withStore(async ({file, open, changed}) => {
    const store = open();
    await store.save(SEA);
    const good = readFileSync(file, 'utf8');
    writeFileSync(file, good.replace('#10302c', '#1030'));
    const broken = await changed(1);
    assert.deepEqual(broken.theme, SEA);
    assert.deepEqual(broken.problem, {
      kind: 'color',
      name: 'text',
      value: '#1030',
      line: 6,
    });
    const fixed = await changed(2, () => writeFileSync(file, good));
    assert.equal(fixed.problem, undefined);

    const cut = await changed(3, () => writeFileSync(file, '{'));
    assert.equal(cut.problem?.kind, 'json');
    // Restoring writes the last working colors over it.
    assert.equal((await store.save(store.state().theme)).problem, undefined);
    assert.equal(readFileSync(file, 'utf8'), good);
  }));

await test('presets are saved, replaced and deleted, each in a file of its own', () =>
  withStore(async ({dir, open}) => {
    const store = open();
    const files = () => readdirSync(join(dir, 'themes'));
    await store.savePreset('Sea glass', SEA);
    assert.deepEqual(store.state().saved, [{name: 'Sea glass', theme: SEA}]);
    assert.deepEqual(files(), ['Sea glass.json']);
    await store.savePreset('sea GLASS', DEFAULT_THEME);
    assert.deepEqual(store.state().saved, [
      {name: 'Sea glass', theme: DEFAULT_THEME},
    ]);
    assert.deepEqual(files(), ['Sea glass.json']);
    await store.deletePreset('../theme');
    assert.ok(existsSync(join(dir, 'theme.json')));
    await store.deletePreset('Sea glass');
    assert.deepEqual(store.state().saved, []);
    assert.deepEqual(files(), []);
  }));

await test('presets others add show up, and files that are no theme are named', () =>
  withStore(async ({dir, file, open, changed}) => {
    const store = open();
    await store.save(SEA);
    writeFileSync(join(dir, 'themes', 'Amber.json'), readFileSync(file));
    writeFileSync(join(dir, 'themes', 'Broken.json'), '{}');
    writeFileSync(join(dir, 'themes', 'notes.txt'), 'not a theme');
    const state = await changed(1);
    assert.deepEqual(state.saved, [{name: 'Amber', theme: SEA}]);
    assert.deepEqual(state.skipped, ['Broken.json']);
  }));

await test('nothing the window sends is saved unchecked', () =>
  withStore(async ({file, open}) => {
    const store = open();
    const before = readFileSync(file, 'utf8');
    await assert.rejects(store.save({light: {}, black: {}}), /Not a theme/);
    await assert.rejects(store.savePreset('../out', SEA), /can't be named/);
    await assert.rejects(
      store.savePreset(BUILT_IN_PRESETS[1]?.name, SEA),
      /can't be named/,
    );
    assert.equal(readFileSync(file, 'utf8'), before);
  }));
