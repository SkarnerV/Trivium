import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  AppId,
  AppInfo,
  BranchTarget,
  GitRef,
  NewSessionInput,
  SessionSummary,
} from '../../shared/protocol.ts';
import {checkOutBranch} from '../branches.ts';
import {baseName, relativeTime, shortPath} from '../format.ts';
import {useMenu} from '../hooks.ts';
import {
  BranchIcon,
  ChatIcon,
  CloseIcon,
  FolderIcon,
  FolderOpenIcon,
  TriviumIcon,
  UndoIcon,
} from '../icons.tsx';
import {
  attempt,
  getState,
  sendMessage,
  setState,
  startSession,
  trivium,
  useStore,
} from '../store.ts';
import {commandKey, keyCombo, keyName} from '../platform.ts';
import {t, tx, worded} from '../i18n.tsx';
import {BranchMenu} from './BranchMenu.tsx';
import {Dropdown} from './Dropdown.tsx';
import {AttachmentChips, useAttachments} from './Attachments.tsx';
import {ComposerBox} from './Composer.tsx';
import {usePromptRewrite} from './PromptRewrite.tsx';

/** How many projects the list shows, each with a ⌘1–⌘6 shortcut. */
const MAX_PROJECTS = 6;

interface ProjectDraft {
  worktree: boolean;
  branch?: string;
  /** The branch a worktree starts from, when it isn't the one checked out. */
  from?: GitRef;
}

/** A branch name from the first words of the message, else one from the time. */
export function suggestBranch(message: string, now = new Date()): string {
  const words = message
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .join('-')
    .slice(0, 40)
    .replace(/-+$/, '');
  if (words) {
    return `trivium/${words}`;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `trivium/${worded('session')}-${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

/** What the user has done in a project in this app: how many sessions, and when last. */
function projectMeta(
  sessions: SessionSummary[],
  app: AppId,
  cwd: string,
): string | undefined {
  const own = sessions.filter(
    s => s.app === app && s.cwd === cwd && !s.chat && !s.archived,
  );
  if (!own.length) {
    return undefined;
  }
  const last = Math.max(...own.map(s => s.modified));
  const count =
    own.length === 1 ? t('1 session') : t('{n} sessions', {n: own.length});
  return `${count} · ${relativeTime(last)}`;
}

/**
 * Where a session starts: the first message, the project it works in and, for Code in a git repository, whether
 * it works in a worktree of its own. Nothing is made until the user starts it.
 */
export function NewSessionPane({closable}: {closable: boolean}) {
  const app = useStore(s => s.app);
  const sessions = useStore(s => s.sessions);
  const defaults = useStore(s => s.settings?.apps[app]);
  const [pi, setPi] = useState<AppInfo>();
  const [choice, setChoice] =
    useState<Pick<NewSessionInput, 'model' | 'thinkingLevel'>>();
  const [projects, setProjects] = useState<string[]>([]);
  const {open: picking, setOpen: setPicking, root: projectMenu} = useMenu();
  const picker = useRef<HTMLButtonElement>(null);
  // A project folder, or null for a chat without one; undefined until the list has loaded.
  const [cwd, setCwd] = useState<string | null | undefined>();
  const [text, setText] = useState('');
  const files = useAttachments();
  // Each project's checked-out branch: "" when detached, null outside a repository.
  const [branches, setBranches] = useState<Record<string, string | null>>({});
  const [worktree, setWorktree] = useState(false);
  const [branch, setBranch] = useState<string>();
  const [from, setFrom] = useState<GitRef>();
  const [switching, setSwitching] = useState(false);
  const drafts = useRef(new Map<string, ProjectDraft>());
  const branchInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const model = choice?.model ?? defaults?.model ?? pi?.defaultModel;
  const rewrite = usePromptRewrite(text, setText, {model});

  useEffect(() => setState({newModel: model}), [model]);

  const readBranch = useCallback((path: string) => {
    void attempt(() => trivium.projectBranch(path)).then(value =>
      setBranches(map => ({...map, [path]: value ?? null})),
    );
  }, []);

  useEffect(() => {
    input.current?.focus();
    void attempt(() => trivium.appInfo()).then(setPi);
    const wanted = getState().newIn;
    void attempt(() => trivium.recentProjects()).then(list => {
      // Projects this app has used first, then the rest; the one asked for always shows.
      const own = [
        ...new Set(
          getState()
            .sessions.filter(s => s.app === app && !s.chat)
            .map(s => s.cwd),
        ),
      ];
      let merged = [...new Set([...own, ...(list ?? [])])]
        .filter(Boolean)
        .slice(0, MAX_PROJECTS);
      if (wanted && !merged.includes(wanted)) {
        merged = [wanted, ...merged].slice(0, MAX_PROJECTS);
      }
      setProjects(merged);
      setCwd(wanted !== undefined ? wanted : (merged[0] ?? null));
      merged.forEach(readBranch);
    });
  }, [app, readBranch]);

  const choose = (path: string | null) => {
    if (cwd) {
      drafts.current.set(cwd, {worktree, branch, from});
    }
    const saved = path ? drafts.current.get(path) : undefined;
    // Keep isolation on a first visit, but never carry a typed branch across folders.
    setWorktree(saved?.worktree ?? worktree);
    setBranch(saved?.branch);
    setFrom(saved?.from);
    setCwd(path);
    setPicking(false);
    input.current?.focus();
  };

  const pickFolder = async () => {
    const folder = await attempt(() => trivium.pickFolder());
    if (!folder) {
      return;
    }
    setProjects(list =>
      [folder, ...list.filter(p => p !== folder)].slice(0, MAX_PROJECTS),
    );
    choose(folder);
    readBranch(folder);
  };

  const head = cwd ? branches[cwd] : null;
  const repo = typeof head === 'string';
  const useWorktree = repo && worktree;
  const suggested = useMemo(() => suggestBranch(text), [text]);
  const branchName = branch ?? suggested;
  const missingBranch = useWorktree && !branchName.trim();
  const disabled =
    busy ||
    switching ||
    files.pending > 0 ||
    cwd === undefined ||
    head === undefined ||
    missingBranch;
  const restore = () => {
    setBranch(undefined);
    branchInput.current?.focus();
  };

  const switchTo = async (folder: string, target: BranchTarget) => {
    setSwitching(true);
    const switched = await checkOutBranch(folder, target);
    setSwitching(false);
    if (switched !== undefined) {
      setBranches(map => ({...map, [folder]: switched}));
      // Other projects listed may be folders of the same repository.
      projects.filter(path => path !== folder).forEach(readBranch);
    }
  };

  const close = () => setState({overlay: null, newIn: undefined});

  const start = async () => {
    if (disabled) {
      if (missingBranch) {
        branchInput.current?.focus();
      }
      return;
    }
    setBusy(true);
    // A first message with files uses the same delivery and draft recovery as a reply.
    const attachments = files.items;
    if (attachments.length) {
      files.take();
    }
    const view = await startSession({
      app,
      cwd: cwd ?? undefined,
      message: attachments.length ? undefined : text.trim() || undefined,
      ...choice,
      worktree: useWorktree ? {branch: branchName.trim(), from} : undefined,
    });
    if (attachments.length) {
      if (view) {
        void sendMessage(view.path, text.trim(), 'prompt', attachments);
      } else {
        files.restore(current => [...attachments, ...current]);
      }
    }
    setBusy(false);
  };

  const mod = (key: string) => keyCombo(['⌘', key]);
  const row = (selected: boolean) => `ns-row${selected ? ' selected' : ''}`;
  const mark = (selected: boolean) =>
    selected ? 'ns-icon text-(--on-accent)' : 'ns-icon';
  const hasMessage = Boolean(text.trim() || files.items.length);
  const action = busy
    ? t('Starting…')
    : useWorktree
      ? hasMessage
        ? t('Create and send')
        : t('Create worktree and start')
      : hasMessage
        ? t('Start and send')
        : t('Start session');
  return (
    <main
      className="pane"
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing) {
          return;
        }
        if (event.key === 'Escape' && picking) {
          setPicking(false);
          picker.current?.focus();
        } else if (event.key === 'Escape' && closable) {
          close();
        } else if (event.key === 'Enter' && commandKey(event)) {
          void start();
        } else if (
          commandKey(event) &&
          !event.altKey &&
          /^[1-6]$/.test(event.key) &&
          projects[Number(event.key) - 1]
        ) {
          choose(projects[Number(event.key) - 1]);
        } else {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <header className="drag flex h-11 shrink-0 items-center justify-end px-3">
        {closable && (
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Close')}
            title={t('Close')}
            onClick={close}
          >
            <CloseIcon size={14} />
          </button>
        )}
      </header>
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
        <span
          className="flex opacity-55 brightness-150 grayscale"
          aria-hidden="true"
        >
          <TriviumIcon size={48} />
        </span>
        <h1 className="m-0 max-w-full text-xl/snug font-normal text-balance @lg:text-2xl/snug">
          {cwd
            ? tx('What should we work on in {project}?', {
                project: (
                  <button
                    type="button"
                    className="ellipsis max-w-9/10 border-0 bg-transparent p-0 align-bottom underline decoration-muted decoration-dotted decoration-1 underline-offset-4 hover:decoration-ink"
                    title={cwd}
                    onClick={() => {
                      picker.current?.focus();
                      setPicking(true);
                    }}
                  >
                    {baseName(cwd)}
                  </button>
                ),
              })
            : t('What should we work on?')}
        </h1>
      </div>
      <ComposerBox
        input={{
          ref: input,
          'aria-label': t('First message'),
          value: text,
          placeholder: t('Ask anything'),
          onChange: event => setText(event.target.value),
          onKeyDown: event => {
            // ⌘↵ goes on to the pane, which also starts a session without a message.
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !commandKey(event) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              if (hasMessage) {
                void start();
              }
            }
          },
        }}
        model={{
          value: model,
          level:
            choice?.thinkingLevel ??
            (defaults?.model
              ? defaults.thinkingLevel
              : pi?.defaultThinkingLevel),
          onChange: (model, thinkingLevel) => setChoice({model, thinkingLevel}),
        }}
        add={{
          pick: files.pick,
          items: [
            {
              group: t('Add'),
              label: t('Open folder'),
              icon: <FolderOpenIcon />,
              choose: () => void pickFolder(),
            },
            ...projects.map((path, index) => ({
              group: t('Projects'),
              label: baseName(path),
              icon: <FolderIcon />,
              hint: shortPath(path),
              shortcut: mod(String(index + 1)),
              selected: cwd === path,
              choose: () => choose(path),
            })),
            {
              group: t('Projects'),
              label: t('Chat only'),
              icon: <ChatIcon />,
              hint: t("Just chat. Any files go in Trivium's own folder."),
              selected: cwd === null,
              choose: () => choose(null),
            },
          ],
        }}
        onFiles={files.addFiles}
        controls={
          cwd &&
          repo && (
            <BranchMenu
              key={cwd}
              cwd={cwd}
              name={head || 'HEAD'}
              title={head ? undefined : t('Git repository, HEAD detached')}
              start={worktree ? (from ?? null) : undefined}
              placement="up"
              disabled={busy || switching}
              onPick={target => void switchTo(cwd, target)}
              onStart={setFrom}
            >
              <BranchIcon size={14} width={1.7} />
              <span className="ellipsis">
                {worktree
                  ? t('from {branch}', {branch: from?.name ?? (head || 'HEAD')})
                  : head || 'HEAD'}
              </span>
            </BranchMenu>
          )
        }
        action={{
          disabled,
          label: action,
          title: `${action} (${hasMessage ? keyName('↵') : mod('↵')})`,
          onClick: () => void start(),
        }}
        rewrite={rewrite}
        toolbar={
          <>
            {repo && (
              <Dropdown
                label={t('Work location')}
                value={worktree ? 'worktree' : 'local'}
                options={[
                  {
                    value: 'local',
                    label: t('Current directory'),
                    description: t(
                      'Changes go directly into the current directory',
                    ),
                  },
                  {
                    value: 'worktree',
                    label: t('Separate worktree'),
                    description: t('The original directory stays unchanged'),
                  },
                ]}
                icon={
                  worktree ? (
                    <BranchIcon size={15} width={1.7} />
                  ) : (
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect x="3" y="4" width="18" height="13" rx="2" />
                      <path d="M3 17h18l2 2a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1z" />
                    </svg>
                  )
                }
                variant="ghost"
                onChange={value => setWorktree(value === 'worktree')}
              />
            )}
            <div ref={projectMenu} className="min-w-0 flex-1 basis-24">
              <button
                ref={picker}
                type="button"
                className="flex min-h-7 max-w-full items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 text-sm hover:bg-tab aria-expanded:bg-tab"
                aria-expanded={picking}
                title={t('Switch project')}
                onClick={() => setPicking(!picking)}
              >
                <span className="flex shrink-0">
                  {cwd ? (
                    <FolderIcon size={15} width={1.7} />
                  ) : (
                    <ChatIcon size={15} width={1.7} />
                  )}
                </span>
                <span className="ellipsis" title={cwd ?? undefined}>
                  {cwd ? baseName(cwd) : t('Chat only')}
                </span>
              </button>
              {picking && (
                <div
                  role="group"
                  aria-label={t('Switch project')}
                  className="dd-menu left up max-h-56 w-132 max-w-full min-w-0 gap-0.5 overflow-y-auto p-1.5 @xl:max-h-72"
                >
                  <div className="flex items-center justify-between gap-2 px-2 py-1 text-sm font-medium text-muted">
                    {t('Switch project')}
                    <button
                      type="button"
                      className="flex items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-secondary hover:bg-tray hover:text-ink"
                      onClick={() => void pickFolder()}
                    >
                      <FolderOpenIcon size={15} />
                      {t('Open another folder…')}
                    </button>
                  </div>
                  {projects.map((path, index) => {
                    const selected = path === cwd;
                    const meta = projectMeta(sessions, app, path);
                    const tag = branches[path];
                    return (
                      <button
                        key={path}
                        type="button"
                        aria-pressed={selected}
                        className={row(selected)}
                        onClick={() => choose(path)}
                      >
                        <span className={mark(selected)}>
                          <FolderIcon size={14} />
                        </span>
                        <span className="ns-text">
                          <span className="ns-name ellipsis">
                            {baseName(path)}
                          </span>
                          <span className="ns-path mono ellipsis">
                            {shortPath(path)}
                          </span>
                        </span>
                        {tag && (
                          <span className="ns-branch mono">
                            <BranchIcon size={11} />
                            {tag}
                          </span>
                        )}
                        {meta && <span className="ns-meta">{meta}</span>}
                        <kbd className="ns-key">{mod(String(index + 1))}</kbd>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={cwd === null}
                    className={row(cwd === null)}
                    onClick={() => choose(null)}
                  >
                    <span className={mark(cwd === null)}>
                      <ChatIcon size={14} />
                    </span>
                    <span className="ns-text">
                      <span className="ns-name">{t('Chat only')}</span>
                      <span className="ns-sub ellipsis">
                        {t("Just chat. Any files go in Trivium's own folder.")}
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>

            {useWorktree && (
              <div className="flex min-w-0 flex-1 basis-68 items-center gap-1.5 rounded-lg border border-solid border-edge bg-surface pr-0.5 pl-2.5 focus-within:border-muted has-aria-invalid:border-del">
                <label
                  htmlFor="ns-branch"
                  className="text-sm whitespace-nowrap text-muted"
                >
                  {t('New branch')}
                </label>
                <input
                  id="ns-branch"
                  ref={branchInput}
                  className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1 font-mono text-sm text-ink outline-none"
                  value={branchName}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={missingBranch}
                  onChange={event => setBranch(event.target.value)}
                />
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Restore suggested branch name')}
                  title={t('Restore suggested branch name')}
                  onClick={restore}
                >
                  <UndoIcon size={14} />
                </button>
              </div>
            )}
            {missingBranch && (
              <div role="alert" className="w-full px-2 pb-1 text-sm text-del">
                {t('Enter a branch name or ')}
                <button
                  type="button"
                  className="border-0 bg-transparent p-0 text-accent-text underline underline-offset-2"
                  onClick={restore}
                >
                  {t('use the suggestion')}
                </button>
              </div>
            )}
          </>
        }
      >
        <AttachmentChips
          items={files.items}
          pending={files.pending}
          onRemove={files.remove}
        />
      </ComposerBox>
    </main>
  );
}
