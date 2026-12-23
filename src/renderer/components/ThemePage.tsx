import {type ReactNode, useId, useState} from 'react';
import type {ThemeSetting} from '../../shared/protocol.ts';
import {sentences} from '../../shared/i18n.ts';
import {
  BASIC_COLORS,
  type BasicColor,
  BUILT_IN_PRESETS,
  COLOR_GROUPS,
  COLOR_INFO,
  DEFAULT_THEME,
  losesText,
  resolveColors,
  sameTheme,
  type Theme,
  THEME_COLORS,
  type ThemeColor,
  type ThemeColors,
  type ThemeMode,
  type ThemePreset,
  weakestCheck,
} from '../../shared/theme-colors.ts';
import {
  presetNameProblem,
  samePresetName,
  type ThemeProblem,
  type ThemeState,
} from '../../shared/theme-file.ts';
import {shortPath} from '../format.ts';
import {t} from '../i18n.tsx';
import {Chevron, WarnIcon} from '../icons.tsx';
import {
  attempt,
  deletePreset,
  savePreset,
  setTheme,
  trivium,
  updateSettings,
  useStore,
} from '../store.ts';
import {themedPalette} from '../theme.ts';
import {styleVars} from '../ui/style-vars.ts';
import {ColorButton} from './ColorPicker.tsx';
import {Dropdown} from './Dropdown.tsx';
import {PageHeader} from './PageParts.tsx';
import {ThemePreview} from './ThemePreview.tsx';

/** The Theme setting's choices, each with its label (translated where it shows). */
const THEME_SETTINGS: ReadonlyArray<readonly [ThemeSetting, string]> = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['black', 'Black'],
];

const MODES: ReadonlyArray<readonly [ThemeMode, string]> = [
  ['light', 'Light'],
  ['black', 'Black'],
];

const BUTTON = 'min-h-8 rounded-lg border-0 px-3';
const SOFT = `${BUTTON} bg-soft text-ink hover:bg-tab`;
const MAIN = `${BUTTON} bg-accent font-medium text-(--on-accent)`;
const QUIET = `${BUTTON} bg-transparent font-medium text-accent-text`;

const PICKED = `${BUTTON} bg-soft font-medium text-accent-text`;
const UNPICKED = `${BUTTON} bg-transparent font-medium text-ink-3`;

const isBasic = (name: ThemeColor): name is BasicColor =>
  BASIC_COLORS.some(basic => basic === name);

function problemText(problem: ThemeProblem): string {
  switch (problem.kind) {
    case 'json':
      return t("It isn't valid JSON.");
    case 'unreadable':
      return t("Trivium can't read it.");
    case 'missing':
      return problem.mode
        ? t('“{mode}” needs a color for “{name}”.', {
            mode: problem.mode,
            name: problem.name,
          })
        : t('It has no colors for “{name}”.', {name: problem.name});
    case 'color':
      return t(
        '“{name}” is “{value}”. It needs six digits, like “{example}”.',
        {
          name: problem.name,
          value: problem.value,
          example: DEFAULT_THEME.light.main.toLowerCase(),
        },
      );
    case 'unknown':
      return t(
        'There is no color called “{name}”. theme.schema.json lists them all.',
        {name: problem.name},
      );
    case 'lost':
      return t('The text in “{mode}” is too close to its background to read.', {
        mode: problem.mode,
      });
  }
}

/** What to paste into an agent, ending where the user says what they want. */
const agentText = (file: string) =>
  t(
    'Change the colors of the Trivium app by editing {file}. First read theme.schema.json in the same folder: it lists every color and what it is for. Set both light and black, and keep text at a contrast of 4.5 to 1 or more. Trivium shows the new colors when you save the file. To keep them as a preset too, save a copy in the themes folder beside it, named after the preset. What I want: ',
    {file},
  );

function Section({
  title,
  description,
  aside,
  children,
}: {
  title: string;
  description?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-h-8 flex-wrap items-end gap-x-4 gap-y-2">
        <div className="min-w-60 flex-1">
          <h3 className="m-0 text-base font-semibold">{title}</h3>
          {description && <p className="m-0 text-ink-3">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function PresetButton({
  preset,
  mode,
  selected,
  onChoose,
}: {
  preset: ThemePreset;
  mode: ThemeMode;
  selected: boolean;
  onChoose: () => void;
}) {
  const colors = resolveColors(mode, preset.theme[mode]);
  return (
    <button
      type="button"
      aria-pressed={selected}
      className="flex min-w-0 flex-col gap-2 border-0 bg-transparent p-0 text-left text-ink"
      onClick={onChoose}
    >
      <span
        className={`w-full rounded-lg ${selected ? 'outline-2 outline-offset-2 outline-accent' : ''}`}
      >
        <span
          className="block h-15 overflow-hidden rounded-lg border border-solid border-border bg-chrome pt-2 pr-2 pl-5"
          style={styleVars({
            '--chrome': colors.frame,
            '--surface': colors.background,
            '--ink': colors.text,
            '--ink-3': colors.textMuted,
            '--accent': colors.main,
          })}
        >
          <span className="flex h-full flex-col gap-1.5 rounded-t-md bg-surface p-2">
            <span className="h-1 w-4/5 rounded-full bg-ink" />
            <span className="h-1 w-3/5 rounded-full bg-ink-3" />
            <span className="h-2 w-6 rounded-sm bg-accent" />
          </span>
        </span>
      </span>
      <span className={`w-full truncate ${selected ? 'font-medium' : ''}`}>
        {preset.name}
      </span>
    </button>
  );
}

function NameForm({
  start,
  saved,
  onSave,
  onCancel,
}: {
  start: string;
  saved: readonly ThemePreset[];
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(start);
  const id = useId();
  const name = text.trim();
  const problem = presetNameProblem(name);
  const old = saved.find(preset => samePresetName(preset.name, name));
  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={event => {
        event.preventDefault();
        if (!problem) {
          onSave(name);
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="mr-2 font-medium" htmlFor={id}>
          {t('Preset name')}
        </label>
        <input
          ref={input => input?.focus()}
          id={id}
          type="text"
          className="h-8 max-w-70 min-w-0 flex-1 rounded-lg border-0 bg-soft px-2.5 text-ink"
          autoComplete="off"
          spellCheck={false}
          value={text}
          aria-invalid={Boolean(problem) && problem !== 'empty'}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            // Its own Escape, before the page's, which leaves Settings.
            if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
              event.stopPropagation();
              onCancel();
            }
          }}
        />
        <button type="submit" className={MAIN} disabled={Boolean(problem)}>
          {old ? t('Replace') : t('Save')}
        </button>
        <button type="button" className={QUIET} onClick={onCancel}>
          {t('Cancel')}
        </button>
      </div>
      {problem === 'built-in' && (
        <p className="m-0 text-del" role="alert">
          {t('Trivium already has a preset with this name. Choose another.')}
        </p>
      )}
      {problem === 'characters' && (
        <p className="m-0 text-del" role="alert">
          {t(
            "This name can't be a file name. Use up to 40 characters, without {characters} or a dot at the start or end.",
            {characters: '\\ / : * ? " < > |'},
          )}
        </p>
      )}
      {old && (
        <p className="m-0 text-ink-3">
          {t('You already have “{name}”. Saving replaces it.', {
            name: old.name,
          })}
        </p>
      )}
    </form>
  );
}

function Problem({
  problem,
  file,
  onRestore,
}: {
  problem: ThemeProblem;
  file: string;
  onRestore: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-warn-bg px-4 py-3.5"
    >
      <div className="min-w-72 flex-1">
        <p className="m-0 font-semibold text-warn">
          {problem.line
            ? t('The theme file has a mistake on line {line}', {
                line: problem.line,
              })
            : t('The theme file has a mistake')}
        </p>
        <p className="m-0 text-pretty wrap-anywhere text-ink">
          {sentences(
            problemText(problem),
            t(
              'Trivium keeps your last working colors until the file is fixed.',
            ),
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={MAIN}
          onClick={() => void attempt(() => trivium.openFile(file))}
        >
          {t('Open file')}
        </button>
        <button type="button" className={QUIET} onClick={onRestore}>
          {t('Restore last working colors')}
        </button>
      </div>
    </div>
  );
}

interface Undo {
  text: string;
  run: () => void;
}

/** Everything but the light or dark choice, once the theme file has been read. */
function Editor({state}: {state: ThemeState}) {
  const {theme, saved, skipped, problem, file} = state;
  const scheme = useStore(s => s.scheme);
  const shown: ThemeMode = scheme === 'dark' ? 'black' : 'light';
  const [picked, setPicked] = useState<{mode: ThemeMode; from: ThemeMode}>();
  // The set of colors the app shows, until the user looks at the other one or the app turns light or dark.
  const mode = picked?.from === shown ? picked.mode : shown;
  const [undo, setUndo] = useState<Undo>();
  const [naming, setNaming] = useState(false);
  /** The saved preset picked last, whose name a save starts from. */
  const [base, setBase] = useState('');
  const [more, setMore] = useState(false);
  const [copied, setCopied] = useState(false);

  const set = theme[mode];
  const colors = resolveColors(mode, set);
  const current = saved.find(preset => sameTheme(preset.theme, theme));
  const unsaved =
    !current &&
    !BUILT_IN_PRESETS.some(preset => sameTheme(preset.theme, theme));
  const others = COLOR_GROUPS.flatMap(group => [...group.colors]);
  const own = others.filter(name => set[name]).length;
  const failing = others.filter(name => {
    const check = weakestCheck(name, colors);
    return check && check.ratio < check.min;
  }).length;

  const apply = (next: Theme) => {
    setUndo(undefined);
    setNaming(false);
    void setTheme(next);
  };
  const change = (next: ThemeColors): boolean => {
    if (losesText(next)) {
      return false;
    }
    apply({...theme, [mode]: next});
    return true;
  };
  const reset = (name: ThemeColor) => {
    if (isBasic(name)) {
      return change({...set, [name]: DEFAULT_THEME[mode][name]});
    }
    const {[name]: _own, ...rest} = set;
    return change(rest);
  };

  const choose = (preset: ThemePreset, isSaved: boolean) => {
    apply(preset.theme);
    setBase(isSaved ? preset.name : '');
    if (unsaved) {
      setUndo({
        text: t('Your unsaved colors were replaced.'),
        run: () => {
          setBase(base);
          void setTheme(theme);
        },
      });
    }
  };
  const save = async (name: string) => {
    const old = saved.find(preset => samePresetName(preset.name, name));
    if (!(await savePreset(name, theme))) {
      return;
    }
    setNaming(false);
    setBase(old?.name ?? name);
    setUndo(
      old && {
        text: t('“{name}” was replaced.', {name: old.name}),
        run: () => void savePreset(old.name, old.theme),
      },
    );
  };
  const remove = async (preset: ThemePreset) => {
    if (await deletePreset(preset.name)) {
      setBase('');
      setUndo({
        text: t(
          '“{name}” was deleted. Its colors stay until you pick others.',
          {
            name: preset.name,
          },
        ),
        run: () => void savePreset(preset.name, preset.theme),
      });
    }
  };

  const color = (name: ThemeColor, wide: boolean) => {
    const isOwn = set[name] !== undefined;
    const changed = isBasic(name)
      ? set[name] !== DEFAULT_THEME[mode][name]
      : isOwn;
    return (
      <ColorButton
        // Another set of colors is another picker.
        key={`${mode} ${name}`}
        name={name}
        colors={colors}
        own={isOwn}
        wide={wide}
        resetLabel={
          changed
            ? isBasic(name)
              ? t("Use Trivium's color")
              : t('Back to Auto')
            : undefined
        }
        onPick={value => change({...set, [name]: value})}
        onReset={() => reset(name)}
      />
    );
  };

  return (
    <>
      {problem && (
        <Problem problem={problem} file={file} onRestore={() => apply(theme)} />
      )}
      <fieldset
        disabled={Boolean(problem)}
        className="m-0 flex min-w-0 flex-col gap-7 border-0 p-0"
      >
        <Section
          title={t('Presets')}
          description={t('Start from one, or save your own colors as another.')}
          aside={
            current ? (
              <button
                type="button"
                className={QUIET}
                onClick={() => void remove(current)}
              >
                {t('Delete “{name}”', {name: current.name})}
              </button>
            ) : (
              unsaved &&
              !naming && (
                <button
                  type="button"
                  className={SOFT}
                  onClick={() => {
                    setUndo(undefined);
                    setNaming(true);
                  }}
                >
                  {t('Save as preset')}
                </button>
              )
            )
          }
        >
          <div className="grid grid-cols-6 gap-3.5">
            {BUILT_IN_PRESETS.map(preset => (
              <PresetButton
                key={preset.name}
                preset={preset}
                mode={mode}
                selected={!problem && sameTheme(preset.theme, theme)}
                onChoose={() => choose(preset, false)}
              />
            ))}
            {saved.map(preset => (
              <PresetButton
                key={`saved ${preset.name}`}
                preset={preset}
                mode={mode}
                selected={!problem && preset === current}
                onChoose={() => choose(preset, true)}
              />
            ))}
          </div>
          {skipped.length > 0 && (
            <p className="m-0 text-pretty wrap-anywhere text-warn">
              {t('Not shown because of a mistake in the file: {files}', {
                files: skipped.join(', '),
              })}
            </p>
          )}
          {naming && unsaved && (
            <NameForm
              start={base}
              saved={saved}
              onSave={name => void save(name)}
              onCancel={() => setNaming(false)}
            />
          )}
          {undo && (
            <div
              role="status"
              className="flex items-center gap-2.5 text-pretty text-ink-2"
            >
              {undo.text}
              <button
                type="button"
                className="min-h-7 flex-none border-0 bg-transparent p-0 font-medium text-accent-text"
                onClick={() => {
                  setUndo(undefined);
                  undo.run();
                }}
              >
                {t('Undo')}
              </button>
            </div>
          )}
        </Section>
        <Section
          title={t('Colors')}
          description={t(
            'Pick four, and the rest follow. Light and Black have their own.',
          )}
          aside={
            <div role="group" aria-label={t('Colors for')} className="flex">
              {MODES.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={mode === id}
                  className={mode === id ? PICKED : UNPICKED}
                  onClick={() => setPicked({mode: id, from: shown})}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          }
        >
          <ThemePreview
            palette={themedPalette(mode === 'black' ? 'dark' : 'light', theme)}
          />
          <div>
            {BASIC_COLORS.map(name => (
              <div
                key={name}
                className="flex min-h-14 items-center gap-4 border-t border-line"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{t(COLOR_INFO[name].label)}</div>
                  <div className="text-ink-3">{t(COLOR_INFO[name].paints)}</div>
                </div>
                {color(name, false)}
              </div>
            ))}
            <div className="border-t border-line">
              <button
                type="button"
                aria-expanded={more}
                className="-mx-2 flex min-h-12 w-full items-center gap-2 rounded-lg border-0 bg-transparent px-2 text-left text-ink"
                onClick={() => setMore(!more)}
              >
                <span className="grid text-ink-3">
                  <Chevron open={more} />
                </span>
                <span className="font-medium">
                  {t('{n} more colors', {
                    n: THEME_COLORS.length - BASIC_COLORS.length,
                  })}
                </span>
                <span className="min-w-0 flex-1 text-ink-3">
                  {own
                    ? t('{n} set by you. The rest follow the four above.', {
                        n: own,
                      })
                    : t('All follow the four above.')}
                </span>
                {failing > 0 && (
                  <span className="flex items-center gap-1.5 text-warn">
                    <WarnIcon size={14} />
                    {t('{n} hard to read', {n: failing})}
                  </span>
                )}
              </button>
              {more && (
                <div className="flex flex-col gap-5 pt-1">
                  {COLOR_GROUPS.map(group => (
                    <div
                      key={group.label}
                      role="group"
                      aria-label={t(group.label)}
                    >
                      <h4 className="m-0 mb-1 text-sm font-medium text-ink-3">
                        {t(group.label)}
                      </h4>
                      <div className="grid grid-cols-2 gap-x-8">
                        {group.colors.map(name => color(name, true))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Section>
      </fieldset>
      <Section title={t('Theme file')}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line py-3.5">
          <div className="min-w-70 flex-1">
            <div className="font-mono text-sm wrap-anywhere" title={file}>
              {shortPath(file)}
            </div>
            <p className="m-0 text-pretty text-ink-3">
              {t(
                'Every color above is saved here. Any agent or editor can change it, and Trivium updates when the file is saved. Your presets are in the themes folder beside it.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={SOFT}
              onClick={() =>
                void attempt(() =>
                  trivium.copyText(agentText(file)).then(() => setCopied(true)),
                )
              }
            >
              {copied ? t('Copied') : t('Copy instructions for an agent')}
            </button>
            <button
              type="button"
              className={SOFT}
              onClick={() => void attempt(() => trivium.openFile(file))}
            >
              {t('Open file')}
            </button>
          </div>
        </div>
      </Section>
    </>
  );
}

/** Settings' Theme page: light or dark, and every color in both. */
export function ThemePage() {
  const setting = useStore(s => s.settings?.theme);
  const theme = useStore(s => s.theme);
  return (
    <>
      <PageHeader
        title={t('Theme')}
        subtitle={t('Auto follows light or dark mode on your computer')}
        actions={
          <Dropdown
            label={t('Theme')}
            value={setting ?? 'auto'}
            options={THEME_SETTINGS.map(([value, label]) => ({
              value,
              label: t(label),
            }))}
            align="right"
            onChange={value => {
              const next = THEME_SETTINGS.find(([id]) => id === value)?.[0];
              if (next) {
                void updateSettings({theme: next});
              }
            }}
          />
        }
      />
      {theme && <Editor state={theme} />}
    </>
  );
}
