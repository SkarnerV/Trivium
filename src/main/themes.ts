import {
  type FSWatcher,
  mkdirSync,
  readdirSync,
  readFileSync,
  watch,
  writeFileSync,
} from 'node:fs';
import {rename, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {DEFAULT_THEME, type Theme} from '../shared/theme-colors.ts';
import {
  checkTheme,
  parseTheme,
  presetNameProblem,
  samePresetName,
  type SavedPreset,
  type ThemeProblem,
  themeSchemaText,
  type ThemeState,
  themeText,
} from '../shared/theme-file.ts';

const FILE = 'theme.json';
const SCHEMA = 'theme.schema.json';
const FOLDER = 'themes';
const EXTENSION = '.json';
/** An editor can write a file in several steps; read it once they are done. */
const SETTLE_MS = 120;

const isMissing = (error: unknown) =>
  error instanceof Error && 'code' in error && error.code === 'ENOENT';

/**
 * The theme in use, in theme.json in Trivium's folder, and saved presets, one file each in the themes folder beside it.
 * Both are watched, so an edit by any agent or editor shows at once. They are apart from settings.json, which Trivium
 * writes whole from memory and would undo such an edit.
 */
export class ThemeStore {
  private readonly dir: string;
  private readonly onChange: (state: ThemeState) => void;
  private readonly trash: (path: string) => Promise<void>;
  private theme: Theme = DEFAULT_THEME;
  private problem: ThemeProblem | undefined;
  private saved: SavedPreset[] = [];
  private skipped: string[] = [];
  private watchers: FSWatcher[] = [];
  private timer: NodeJS.Timeout | undefined;
  private writing = 0;
  private writes: Promise<unknown> = Promise.resolve();

  constructor(options: {
    dir: string;
    /** Called when a file changed other than through this store. */
    onChange: (state: ThemeState) => void;
    /** Where a deleted preset's file goes. */
    trash: (path: string) => Promise<void>;
  }) {
    this.dir = options.dir;
    this.onChange = options.onChange;
    this.trash = options.trash;
    try {
      mkdirSync(join(this.dir, FOLDER), {recursive: true});
      // Always this version's, so it never lists colors Trivium no longer reads.
      writeFileSync(join(this.dir, SCHEMA), themeSchemaText());
      // There from the start, so an agent asked to change the colors finds what to edit.
      writeFileSync(
        join(this.dir, FILE),
        themeText(DEFAULT_THEME, `./${SCHEMA}`),
        {flag: 'wx'},
      );
    } catch (error) {
      if (!(
        error instanceof Error &&
        'code' in error &&
        error.code === 'EEXIST'
      )) {
        console.error('Could not prepare the theme files:', error);
      }
    }
    this.readTheme();
    this.readPresets();
    this.watch();
  }

  state(): ThemeState {
    return {
      file: join(this.dir, FILE),
      theme: this.theme,
      ...(this.problem ? {problem: this.problem} : {}),
      saved: this.saved,
      skipped: this.skipped,
    };
  }

  /** Puts a theme in use, over whatever the file holds. */
  async save(value: unknown): Promise<ThemeState> {
    const theme = accept(value);
    this.theme = theme;
    this.problem = undefined;
    await this.write(join(this.dir, FILE), themeText(theme, `./${SCHEMA}`));
    return this.state();
  }

  /** Saves a preset, in place of one with the same name in any case. */
  async savePreset(name: unknown, value: unknown): Promise<ThemeState> {
    if (typeof name !== 'string' || presetNameProblem(name)) {
      throw new Error(`A preset can't be named ${JSON.stringify(name)}.`);
    }
    const theme = accept(value);
    const old = this.saved.find(preset => samePresetName(preset.name, name));
    await this.write(
      // Under the old file's name: where case doesn't count, a second file with another case would be the same one.
      this.presetFile(old?.name ?? name),
      themeText(theme, `../${SCHEMA}`),
    );
    this.readPresets();
    return this.state();
  }

  async deletePreset(name: unknown): Promise<ThemeState> {
    // Only a preset that was read, so a name can't reach a file outside the folder.
    const preset = this.saved.find(saved => saved.name === name);
    if (preset) {
      await this.trash(this.presetFile(preset.name));
      this.readPresets();
    }
    return this.state();
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const watcher of this.watchers) {
      watcher.close();
    }
    this.watchers = [];
  }

  private presetFile(name: string): string {
    return join(this.dir, FOLDER, name + EXTENSION);
  }

  /** Writes one file at a time, whole: nothing reads half of one. */
  private write(file: string, text: string): Promise<void> {
    this.writing++;
    const written = this.writes
      .catch(() => {})
      .then(async () => {
        await writeFile(`${file}.tmp`, text);
        await rename(`${file}.tmp`, file);
      })
      .finally(() => {
        this.writing--;
      });
    this.writes = written;
    return written;
  }

  private readTheme(): void {
    try {
      const reading = parseTheme(readFileSync(join(this.dir, FILE), 'utf8'));
      if ('theme' in reading) {
        this.theme = reading.theme;
        this.problem = undefined;
      } else {
        this.problem = reading.problem;
      }
    } catch (error) {
      // Deleting the file is how to start over; anything else is a problem to put right.
      this.problem = isMissing(error) ? undefined : {kind: 'unreadable'};
      if (!this.problem) {
        this.theme = DEFAULT_THEME;
      }
    }
  }

  private readPresets(): void {
    this.saved = [];
    this.skipped = [];
    let names: string[] = [];
    try {
      names = readdirSync(join(this.dir, FOLDER));
    } catch (error) {
      if (!isMissing(error)) {
        console.error('Could not read the saved themes:', error);
      }
    }
    for (const file of names.sort((a, b) => a.localeCompare(b))) {
      if (!file.toLowerCase().endsWith(EXTENSION) || file.startsWith('.')) {
        continue;
      }
      const name = file.slice(0, -EXTENSION.length);
      try {
        const reading = parseTheme(readFileSync(this.presetFile(name), 'utf8'));
        if ('theme' in reading) {
          this.saved.push({name, theme: reading.theme});
          continue;
        }
      } catch {
        // Skipped, like a file that holds no theme.
      }
      this.skipped.push(file);
    }
  }

  private watch(): void {
    const start = (dir: string, matters: (file: string) => boolean) => {
      try {
        // The folder, not the file: replacing a file ends a watch on it.
        const watcher = watch(dir, (_event, file) => {
          if (!file || matters(file)) {
            this.changed();
          }
        });
        watcher.on('error', error =>
          console.error(`Stopped watching ${dir}:`, error),
        );
        this.watchers.push(watcher);
      } catch (error) {
        console.error(`Could not watch ${dir}:`, error);
      }
    };
    start(this.dir, file => file === FILE);
    start(join(this.dir, FOLDER), file =>
      file.toLowerCase().endsWith(EXTENSION),
    );
    // macOS begins to report changes a moment after watch() returns, so an edit made until then is looked for here.
    this.changed();
  }

  private changed(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      // A file read before the newest of Trivium's own writes lands would bring back an older theme.
      if (this.writing) {
        this.changed();
        return;
      }
      const before = JSON.stringify(this.state());
      this.readTheme();
      this.readPresets();
      if (JSON.stringify(this.state()) !== before) {
        this.onChange(this.state());
      }
    }, SETTLE_MS);
  }
}

/** A theme from the window, checked as a file's is. */
function accept(value: unknown): Theme {
  const reading = checkTheme(value);
  if ('problem' in reading) {
    throw new Error(`Not a theme: ${JSON.stringify(reading.problem)}`);
  }
  return reading.theme;
}
