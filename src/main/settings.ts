import {existsSync, readFileSync} from 'node:fs';
import {rename, writeFile} from 'node:fs/promises';
import type {AppId, AppSettings, TriviumSettings} from '../shared/protocol.ts';

const emptyApp = (): AppSettings => ({
  disabled: [],
  added: [],
  removed: [],
  disabledSkills: [],
});

const DEFAULTS: TriviumSettings = {
  language: 'system',
  theme: 'auto',
  textSize: 1,
  conversationWidth: 720,
  idleMinutes: 30,
  notifyDone: true,
  notifyWaiting: true,
  checkUpdates: true,
  betaUpdates: false,
  showWhatsNew: true,
  threadInbox: false,
  apps: {code: emptyApp()},
  hiddenModels: [],
  archivedSessions: [],
  credentials: [],
  modelPrices: {},
  agents: [],
};

/** The app's own preferences in ~/.trivium/settings.json. pi's settings stay in ~/.pi/agent. */
export class SettingsStore {
  private value: TriviumSettings;
  private readonly file: string;
  private saving = Promise.resolve();

  constructor(file: string) {
    this.file = file;
    this.value = structuredClone(DEFAULTS);
    if (!existsSync(file)) {
      return;
    }
    try {
      const saved = JSON.parse(
        readFileSync(file, 'utf8'),
      ) as Partial<TriviumSettings>;
      // Research and Write's settings stay in the file, unused, as their sessions stay on disk.
      this.value = {
        ...this.value,
        ...saved,
        apps: {...saved.apps, code: {...emptyApp(), ...saved.apps?.code}},
      };
    } catch {
      // Fall back to defaults; the next save rewrites the file.
    }
  }

  get(): TriviumSettings {
    return this.value;
  }

  app(id: AppId): AppSettings {
    return this.value.apps[id];
  }

  update(patch: Partial<TriviumSettings>): Promise<TriviumSettings> {
    this.value = {
      ...this.value,
      ...patch,
      apps: {...this.value.apps, ...patch.apps},
    };
    const contents = JSON.stringify(this.value, null, 2);
    this.saving = this.saving
      .catch(() => {})
      .then(async () => {
        await writeFile(`${this.file}.tmp`, contents, {mode: 0o600});
        await rename(`${this.file}.tmp`, this.file);
      });
    return this.saving.then(() => this.value);
  }
}
