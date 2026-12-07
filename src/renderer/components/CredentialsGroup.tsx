import {type ReactNode, useCallback, useEffect, useState} from 'react';
import {
  hasProblems,
  isRegex,
  type SiteProblems,
  siteProblems,
} from '../../shared/credentials.ts';
import type {
  CredentialSite,
  CredentialVariable,
} from '../../shared/protocol.ts';
import {t} from '../i18n.tsx';
import {
  AlertIcon,
  CheckIcon,
  Chevron,
  CloseIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  PlusIcon,
} from '../icons.tsx';
import {IS_WINDOWS} from '../platform.ts';
import {
  askConfirm,
  attempt,
  trivium,
  updateSettings,
  useStore,
} from '../store.ts';

const NO_SITES: CredentialSite[] = [];
const MATCHES: Array<CredentialSite['match']> = ['domain', 'regex'];
const PLACEHOLDERS: Record<CredentialSite['match'], string> = {
  domain: 'example.com',
  regex: '^https://app\\.example\\.com/',
};
const VARIABLE_PLACEHOLDER = 'EXAMPLE_PASS';

/** Settings' titled card, which the rest of Settings draws with its own styles. */
export type GroupFrame = (props: {
  title: string;
  description: ReactNode;
  aside?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) => ReactNode;

const BUTTON =
  'inline-flex min-h-7.5 flex-none cursor-pointer items-center gap-1.5 rounded-lg border border-edge bg-surface px-3 text-sm whitespace-nowrap text-ink hover:bg-tray';
const PRIMARY =
  'inline-flex min-h-7.5 cursor-pointer items-center rounded-lg border border-transparent bg-accent px-3.5 text-sm font-medium text-surface disabled:cursor-default disabled:bg-tab disabled:text-muted';

type Variables = Record<string, CredentialVariable>;

/** A field being edited. `value` is unset until the user types one, so the variable's own value shows. */
interface DraftField {
  id: number;
  key: string;
  variable: string;
  secret: boolean;
  value?: string;
  shown: boolean;
}

interface Draft {
  match: CredentialSite['match'];
  pattern: string;
  fields: DraftField[];
}

let nextFieldId = 0;

function draftOf(site: CredentialSite): Draft {
  return {
    match: site.match,
    pattern: site.pattern,
    fields: site.fields.map(field => ({
      ...field,
      id: nextFieldId++,
      shown: false,
    })),
  };
}

const NEW_SITE: CredentialSite = {
  match: 'domain',
  pattern: '',
  fields: [
    {key: 'username', variable: '', secret: false},
    {key: 'password', variable: '', secret: true},
  ],
};

function siteOf(draft: Draft): CredentialSite {
  return {
    match: draft.match,
    pattern: draft.pattern.trim(),
    fields: draft.fields.map(field => ({
      key: field.key.trim(),
      variable: field.variable.trim(),
      secret: field.secret,
    })),
  };
}

function namesOf(sites: CredentialSite[]): string[] {
  return [
    ...new Set(sites.flatMap(site => site.fields.map(field => field.variable))),
  ].filter(Boolean);
}

/** The keys of a site, and how many of its variables hold no value. */
function summary(site: CredentialSite, variables: Variables) {
  const missing = site.fields.filter(
    field => !variables[field.variable]?.value,
  ).length;
  const keys = site.fields.map(field => field.key).join(', ');
  return {
    missing,
    text: missing
      ? t('{keys} · {n} not set', {keys, n: missing})
      : t('{keys} · all set', {keys}),
  };
}

/**
 * The browser sign-ins in Settings → Code: sites, matched by domain or regular expression, and the environment
 * variables holding what the agent fills in on them. Values show here, to the user, and never to the model.
 */
export function CredentialsGroup({Frame}: {Frame: GroupFrame}) {
  const sites = useStore(s => s.settings?.credentials) ?? NO_SITES;
  const [open, setOpen] = useState<number | 'new'>();
  const [variables, setVariables] = useState<Variables>({});
  const merge = useCallback((found: CredentialVariable[]) => {
    setVariables(current => ({
      ...current,
      ...Object.fromEntries(found.map(variable => [variable.name, variable])),
    }));
  }, []);
  const read = useCallback(
    async (names: string[]) => {
      if (names.length === 0) {
        return;
      }
      const found = await attempt(() => trivium.credentialVariables(names));
      if (found) {
        merge(found);
      }
    },
    [merge],
  );
  useEffect(() => {
    const names = namesOf(sites);
    if (names.length === 0) {
      return;
    }
    void attempt(() => trivium.credentialVariables(names)).then(found => {
      if (found) {
        merge(found);
      }
    });
  }, [sites, merge]);

  const save = async (
    index: number | 'new',
    site: CredentialSite,
    values: Record<string, string>,
  ) => {
    if (Object.keys(values).length > 0) {
      const written = await attempt(() => trivium.setCredentialValues(values));
      if (!written) {
        return;
      }
      merge(written);
    }
    await updateSettings({
      credentials:
        index === 'new'
          ? [...sites, site]
          : sites.map((each, at) => (at === index ? site : each)),
    });
    setOpen(undefined);
  };
  const remove = async (index: number) => {
    const site = sites[index];
    if (!site) {
      return;
    }
    const ok = await askConfirm({
      title: t('Delete the sign-in for {site}?', {site: site.pattern}),
      message: t('Its environment variables stay as they are.'),
      confirmLabel: t('Delete site'),
    });
    if (!ok) {
      return;
    }
    await updateSettings({credentials: sites.filter((_, at) => at !== index)});
    setOpen(undefined);
  };

  const editor = (index: number | 'new', site: CredentialSite) => (
    <SiteEditor
      key={index}
      site={site}
      others={sites.filter((_, at) => at !== index)}
      variables={variables}
      isNew={index === 'new'}
      onRead={read}
      onSave={(next, values) => void save(index, next, values)}
      onCancel={() => setOpen(undefined)}
      onDelete={index === 'new' ? undefined : () => void remove(index)}
    />
  );

  return (
    <Frame
      title={t('Browser sign-ins')}
      description={t(
        'The agent fills these into pages in the Browser tab that match the site. Trivium keeps each value in an environment variable and never shows it to the model.',
      )}
      aside={
        sites.length > 0 &&
        open !== 'new' && (
          <button
            type="button"
            className={BUTTON}
            onClick={() => setOpen('new')}
          >
            <PlusIcon size={14} />
            {t('Add site')}
          </button>
        )
      }
      footer={
        IS_WINDOWS
          ? t(
              'Saving writes each value to your user environment variables. Trivium reads them again before it fills a page, so a change you make elsewhere applies without a restart.',
            )
          : t(
              "Trivium can't save environment variables on this system. Set them where your shell reads them, then restart Trivium.",
            )
      }
    >
      {sites.length === 0 && open !== 'new' && (
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <span className="text-base text-ink-3">
            {t('No sites yet. Add one to let the agent sign in for you.')}
          </span>
          <button
            type="button"
            className={BUTTON}
            onClick={() => setOpen('new')}
          >
            <PlusIcon size={14} />
            {t('Add site')}
          </button>
        </div>
      )}
      {sites.map((site, index) => {
        const isOpen = open === index;
        const {missing, text} = summary(site, variables);
        return (
          <div
            key={`${site.match} ${site.pattern}`}
            className={index > 0 ? 'border-t border-line' : undefined}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              className="flex min-h-15 w-full cursor-pointer items-center gap-3 border-0 bg-transparent px-4 py-2.5 text-left text-ink"
              onClick={() => setOpen(isOpen ? undefined : index)}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={
                      site.match === 'regex'
                        ? 'truncate font-mono text-sm font-medium'
                        : 'truncate font-medium'
                    }
                  >
                    {site.pattern}
                  </span>
                  <MatchTag match={site.match} />
                </span>
                <span
                  className={
                    missing ? 'text-sm text-warn' : 'text-sm text-ink-3'
                  }
                >
                  {text}
                </span>
              </span>
              <span className="text-ink-3">
                <Chevron open={isOpen} size={16} />
              </span>
            </button>
            {isOpen && editor(index, site)}
          </div>
        );
      })}
      {open === 'new' && (
        <div className={sites.length > 0 ? 'border-t border-line' : undefined}>
          {editor('new', NEW_SITE)}
        </div>
      )}
    </Frame>
  );
}

function MatchTag({match}: {match: CredentialSite['match']}) {
  return match === 'regex' ? (
    <span className="rounded-md bg-soft px-1.5 text-xs text-accent-text">
      {t('Regex')}
    </span>
  ) : (
    <span className="rounded-md bg-chrome px-1.5 text-xs text-muted">
      {t('Domain')}
    </span>
  );
}

const INPUT =
  'h-7.5 min-w-0 rounded-md border border-border bg-surface px-2 text-base text-ink outline-none focus:border-accent';
const INPUT_WARN =
  'h-7.5 min-w-0 rounded-md border border-warn bg-surface px-2 text-base text-ink outline-none';

function patternMessage(problem: SiteProblems['pattern']): string | undefined {
  switch (problem) {
    case 'host':
      return t('Enter a host such as example.com, without https:// or a path.');
    case 'regex':
      return t("This isn't a regular expression yet.");
    case 'taken':
      return t('Another site already uses this.');
    default:
      return undefined;
  }
}

function SiteEditor({
  site,
  others,
  variables,
  isNew,
  onRead,
  onSave,
  onCancel,
  onDelete,
}: {
  site: CredentialSite;
  others: CredentialSite[];
  variables: Variables;
  isNew: boolean;
  onRead: (names: string[]) => Promise<void>;
  onSave: (site: CredentialSite, values: Record<string, string>) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(site));
  const [address, setAddress] = useState('');
  const next = siteOf(draft);
  const problems = siteProblems(next, others);
  const names = namesOf([next]).join(' ');
  // Trivium already hides the variables saved sites name; any other that holds a value was there before.
  const [named] = useState(() => new Set(namesOf([site, ...others])));
  // A variable named here is read as it is typed, so its value and where it comes from show before saving.
  useEffect(() => {
    const timer = setTimeout(
      () => void onRead(names ? names.split(' ') : []),
      300,
    );
    return () => clearTimeout(timer);
  }, [names, onRead]);

  const update = (id: number, patch: Partial<DraftField>) =>
    setDraft(current => ({
      ...current,
      fields: current.fields.map(field =>
        field.id === id ? {...field, ...patch} : field,
      ),
    }));
  const values = (): Record<string, string> => {
    const typed: Record<string, string> = {};
    for (const field of draft.fields) {
      const name = field.variable.trim();
      if (
        field.value &&
        variables[name]?.editable &&
        field.value !== variables[name]?.value
      ) {
        typed[name] = field.value;
      }
    }
    return typed;
  };
  const patternProblem = patternMessage(problems.pattern);
  const tried =
    draft.match === 'regex' && address.trim()
      ? isRegex(draft.pattern)
        ? new RegExp(draft.pattern).test(address.trim())
        : undefined
      : undefined;

  return (
    <div className="flex flex-col gap-4.5 px-4 pt-1 pb-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm text-ink-3">{t('Match pages by')}</span>
        <div className="flex gap-2">
          <div
            role="radiogroup"
            aria-label={t('Match pages by')}
            className="flex flex-none rounded-lg bg-chrome p-0.5"
          >
            {MATCHES.map(match => (
              <button
                key={match}
                type="button"
                role="radio"
                aria-checked={draft.match === match}
                className={
                  draft.match === match
                    ? 'h-7 cursor-pointer rounded-md border border-edge bg-surface px-3 text-base font-medium text-ink'
                    : 'h-7 cursor-pointer rounded-md border border-transparent bg-transparent px-3 text-base text-ink-2'
                }
                onClick={() => setDraft(current => ({...current, match}))}
              >
                {match === 'regex' ? t('Regex') : t('Domain')}
              </button>
            ))}
          </div>
          <input
            aria-label={
              draft.match === 'regex' ? t('Regular expression') : t('Domain')
            }
            aria-invalid={patternProblem ? true : undefined}
            placeholder={PLACEHOLDERS[draft.match]}
            value={draft.pattern}
            spellCheck={false}
            className={`${patternProblem ? INPUT_WARN : INPUT} h-8 flex-1 ${draft.match === 'regex' ? 'font-mono' : ''}`}
            onChange={event =>
              setDraft(current => ({...current, pattern: event.target.value}))
            }
          />
        </div>
        {patternProblem && (
          <p className="m-0 flex items-center gap-1.5 text-base text-warn">
            <AlertIcon size={13} />
            {patternProblem}
          </p>
        )}
        {draft.match === 'regex' ? (
          <>
            <div className="flex items-center gap-2">
              <input
                aria-label={t('Try an address')}
                placeholder={t('Try an address')}
                value={address}
                spellCheck={false}
                className="h-7.5 min-w-0 flex-1 rounded-lg border border-line bg-tray px-2.5 text-base text-ink-2 outline-none focus:border-accent"
                onChange={event => setAddress(event.target.value)}
              />
              <span className="flex flex-none items-center gap-1 text-base">
                {!address.trim() ? null : tried === undefined ? (
                  <span className="text-ink-3">{t("Can't try it yet")}</span>
                ) : tried ? (
                  <span className="flex items-center gap-1 text-accent-text">
                    <CheckIcon size={13} />
                    {t('Matches')}
                  </span>
                ) : (
                  <span className="text-ink-3">{t("Doesn't match")}</span>
                )}
              </span>
            </div>
            <span className="text-sm text-ink-3">
              {t(
                'Tested against the whole address. Only https pages, or http on this computer, ever get a value.',
              )}
            </span>
          </>
        ) : (
          <span className="text-sm text-ink-3">
            {t(
              'Covers the site and its subdomains, such as app.example.com. Add a port, as in localhost:5173, for that port only.',
            )}
          </span>
        )}
      </div>

      <div className="flex flex-col">
        <div className="flex gap-2.5 border-b border-line pb-1.5 text-sm text-ink-3">
          <span className="w-30 flex-none">{t('Key')}</span>
          <span className="w-42 flex-none">{t('Variable')}</span>
          <span className="min-w-0 flex-1">{t('Value')}</span>
          <span className="w-16 flex-none text-center">{t('Secret')}</span>
          <span className="w-8 flex-none" />
        </div>
        {draft.fields.map((field, index) => (
          <FieldRow
            key={field.id}
            field={field}
            variable={variables[field.variable.trim()]}
            newlyNamed={!named.has(field.variable.trim())}
            keyProblem={problems.keys.get(index)}
            variableProblem={problems.variables.get(index)}
            onChange={patch => update(field.id, patch)}
            onRemove={() =>
              setDraft(current => ({
                ...current,
                fields: current.fields.filter(each => each.id !== field.id),
              }))
            }
          />
        ))}
        <div className="flex items-center justify-between gap-4 pt-2.5">
          <button
            type="button"
            className="-ml-2 flex h-7 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 text-base font-medium text-accent-text"
            onClick={() =>
              setDraft(current => ({
                ...current,
                fields: [
                  ...current.fields,
                  {
                    id: nextFieldId++,
                    key: '',
                    variable: '',
                    secret: false,
                    shown: false,
                  },
                ],
              }))
            }
          >
            <PlusIcon size={13} />
            {t('Add field')}
          </button>
          <span className="text-right text-sm text-ink-3">
            {t('A secret goes only into a password field.')}
            {draft.fields.some(
              field => variables[field.variable.trim()]?.source === 'system',
            ) && (
              <>
                <br />
                {t(
                  'A system variable is set for everyone on this computer. Change it in Windows settings.',
                )}
              </>
            )}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-line pt-3.5">
        {onDelete && (
          <button
            type="button"
            className="-ml-2.5 h-7.5 cursor-pointer rounded-lg border-0 bg-transparent px-2.5 text-base text-warn"
            onClick={onDelete}
          >
            {t('Delete site')}
          </button>
        )}
        <span className="flex-1" />
        <button type="button" className={BUTTON} onClick={onCancel}>
          {t('Cancel')}
        </button>
        <button
          type="button"
          className={PRIMARY}
          disabled={hasProblems(problems)}
          onClick={() => onSave(next, values())}
        >
          {isNew ? t('Add site') : t('Save')}
        </button>
      </div>
    </div>
  );
}

/** What shows under a field: what stops it being saved, then what saving it does to a variable already in use. */
function fieldNotes(
  field: DraftField,
  variable: CredentialVariable | undefined,
  newlyNamed: boolean,
  keyProblem: 'empty' | 'taken' | undefined,
  variableProblem: 'invalid' | 'reserved' | undefined,
): Array<{text: string; warn: boolean}> {
  const name = field.variable.trim();
  const notes: Array<{text: string; warn: boolean}> = [];
  if (keyProblem === 'taken') {
    notes.push({
      warn: true,
      text: t(
        '{key} is already a key of this site. Each key names one thing the agent can fill in.',
        {key: field.key.trim()},
      ),
    });
  }
  if (variableProblem === 'reserved') {
    notes.push({
      warn: true,
      text: t(
        "Programs need {name} to run, so it can't hold a sign-in. Name a variable of your own.",
        {name},
      ),
    });
  } else if (!variableProblem && newlyNamed && variable?.value) {
    notes.push({
      warn: false,
      text: variable.editable
        ? t(
            "{name} already exists, so other programs may use it. Once saved, Trivium's terminals no longer see it, and a value changed here changes for them too.",
            {name},
          )
        : t(
            "{name} already exists, so other programs may use it. Once saved, Trivium's terminals no longer see it.",
            {name},
          ),
    });
  }
  return notes;
}

function FieldRow({
  field,
  variable,
  newlyNamed,
  keyProblem,
  variableProblem,
  onChange,
  onRemove,
}: {
  field: DraftField;
  variable?: CredentialVariable;
  /** No saved site names the variable yet, so Trivium hasn't hidden it from the programs it starts. */
  newlyNamed: boolean;
  keyProblem?: 'empty' | 'taken';
  variableProblem?: 'invalid' | 'reserved';
  onChange: (patch: Partial<DraftField>) => void;
  onRemove: () => void;
}) {
  const name = field.variable.trim();
  const system = variable?.source === 'system';
  const readOnly = Boolean(name) && !variable?.editable;
  const value = field.value ?? variable?.value ?? '';
  const missing = Boolean(name) && !variableProblem && !value;
  const label = field.key.trim() || t('this field');
  const notes = fieldNotes(
    field,
    variable,
    newlyNamed,
    keyProblem,
    variableProblem,
  );
  return (
    <div
      className={notes.length > 0 ? 'pt-2 pb-1' : 'border-b border-line py-2'}
    >
      <div className="flex items-center gap-2.5">
        <input
          aria-label={t('Key')}
          aria-invalid={keyProblem ? true : undefined}
          value={field.key}
          placeholder={t('Key')}
          spellCheck={false}
          className={`${keyProblem === 'taken' ? INPUT_WARN : INPUT} w-30 flex-none`}
          onChange={event => onChange({key: event.target.value})}
        />
        <input
          aria-label={t('Variable')}
          aria-invalid={variableProblem && name ? true : undefined}
          value={field.variable}
          placeholder={VARIABLE_PLACEHOLDER}
          spellCheck={false}
          title={
            variableProblem === 'invalid' && name
              ? t(
                  'Use letters, digits and underscores, not starting with a digit.',
                )
              : undefined
          }
          className={`${variableProblem && name ? INPUT_WARN : INPUT} w-42 flex-none font-mono text-sm`}
          onChange={event => onChange({variable: event.target.value})}
        />
        <div
          title={system ? t('Set for everyone on this computer') : undefined}
          className={
            readOnly
              ? 'flex h-7.5 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-line bg-tray pr-1 pl-2'
              : missing
                ? 'flex h-7.5 min-w-0 flex-1 items-center rounded-md border border-warn bg-warn-bg pr-1 pl-2'
                : 'flex h-7.5 min-w-0 flex-1 items-center rounded-md border border-border bg-surface pr-1 pl-2 focus-within:border-accent'
          }
        >
          {readOnly && (
            <span className="flex text-muted">
              <LockIcon size={13} />
            </span>
          )}
          <input
            type={field.shown ? 'text' : 'password'}
            aria-label={
              system
                ? t('Value of {name}, a system variable', {name})
                : t('Value of {name}', {name: name || label})
            }
            readOnly={readOnly}
            value={value}
            placeholder={missing ? t('Not set') : t('Value')}
            spellCheck={false}
            autoComplete="off"
            className={`min-w-0 flex-1 border-0 bg-transparent text-base outline-none ${readOnly ? 'text-ink-2' : 'text-ink'} ${field.shown ? 'font-mono' : ''}`}
            onChange={event => onChange({value: event.target.value})}
          />
          {system && (
            <span className="flex-none rounded-md bg-chrome px-1.5 text-xs text-muted">
              {t('System')}
            </span>
          )}
          {value && (
            <button
              type="button"
              aria-label={field.shown ? t('Hide value') : t('Show value')}
              aria-pressed={field.shown}
              className={`grid size-6 flex-none cursor-pointer place-items-center border-0 bg-transparent ${field.shown ? 'text-accent-text' : 'text-ink-3'}`}
              onClick={() => onChange({shown: !field.shown})}
            >
              {field.shown ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
            </button>
          )}
        </div>
        <label className="flex w-16 flex-none justify-center">
          <input
            type="checkbox"
            aria-label={t('{key} is secret', {key: label})}
            checked={field.secret}
            className="size-4 accent-accent"
            onChange={event => onChange({secret: event.target.checked})}
          />
        </label>
        <button
          type="button"
          aria-label={t('Remove {key}', {key: label})}
          className="grid h-7.5 w-8 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-3"
          onClick={onRemove}
        >
          <CloseIcon size={15} />
        </button>
      </div>
      {notes.length > 0 && (
        <div className="flex flex-col gap-1 border-b border-line pt-1 pb-2">
          {notes.map(note => (
            <p
              key={note.text}
              className={
                note.warn ? 'm-0 text-base text-warn' : 'm-0 text-sm text-ink-3'
              }
            >
              {note.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
