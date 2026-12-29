import {type ReactNode, useEffect, useRef, useState} from 'react';
import type {
  BranchTarget,
  FileChange,
  GitAction,
  GitDiff,
  GitFile,
  GitHistoryCommit,
  GitStatus,
  ProjectFile,
  SessionView,
} from '../../shared/protocol.ts';
import {checkOutBranch} from '../branches.ts';
import {baseName} from '../format.ts';
import {sentences} from '../../shared/i18n.ts';
import {languageOf} from '../highlight.ts';
import {t} from '../i18n.tsx';
import {
  BranchIcon,
  Chevron,
  CheckIcon,
  CloudDownIcon,
  CloudUpIcon,
  ExternalIcon,
  MinusIcon,
  MoreIcon,
  PlusIcon,
  UndoIcon,
} from '../icons.tsx';
import {IS_WINDOWS} from '../platform.ts';
import {type PickedFile, pickedFileKey} from '../panels.ts';
import {
  askConfirm,
  attempt,
  closePickedFile,
  errorText,
  openPickedFile,
  setState,
  trivium,
  useStore,
} from '../store.ts';
import {
  changeMarks,
  ContentPane,
  FileText,
  type PaneMode,
  Pinned,
  WideListView,
} from './ContentPane.tsx';
import {BranchCompare, compareMenu} from './BranchCompare.tsx';
import {BranchMenu} from './BranchMenu.tsx';
import {ContextMenu, type MenuEntry} from './ContextMenu.tsx';
import {DiffView} from './DiffView.tsx';
import {dirName, emptyNote, FileRow} from './FileRow.tsx';
import {HistorySection} from './HistoryPanel.tsx';

/** A path to compare by: git and the session's records may write the same Windows path with other slashes or case. */
export function pathKey(path: string): string {
  const slashed = path.replaceAll('\\', '/');
  return IS_WINDOWS ? slashed.toLowerCase() : slashed;
}

/** The branch as the panel shows it: its name, or the commit a detached HEAD is at. */
export function branchLabel(git: GitStatus): string {
  return (
    git.branch ??
    (git.head ? t('detached at {commit}', {commit: git.head}) : t('detached'))
  );
}

/** How many files git has changed, counting a file staged and changed again once. */
export function changedCount(git: GitStatus | null | undefined): number {
  return new Set(git?.files.map(file => file.rel)).size;
}

function totals(changes: FileChange[]): {adds: number; dels: number} {
  return changes.reduce(
    (sum, change) => ({
      adds: sum.adds + change.adds,
      dels: sum.dels + change.dels,
    }),
    {adds: 0, dels: 0},
  );
}

export function ChangeCount({changes}: {changes: FileChange[]}) {
  const {adds, dels} = totals(changes);
  return (
    <span className="mono change-count">
      <span className="plus">+{adds}</span>{' '}
      <span className="minus">−{dels}</span>
    </span>
  );
}

/** What Source Control opens beside its list: a changed file, a file of a commit, or one of this session's edits outside a repository. */
type Picked = Exclude<PickedFile, {kind: 'project'}>;

/** The file of this session's Source Control open beside its list, if one is. */
function usePicked(path: string): Picked | undefined {
  return useStore(s => {
    const shown = s.pickedFiles[path];
    return shown?.kind === 'project' ? undefined : shown;
  });
}

/** Marks a file changed while a subagent or a background command worked: the edits may be the user's. */
function uncertainTag(change: FileChange | undefined): string | undefined {
  return change?.uncertain ? t('may include your edits') : undefined;
}

/** What to add before undoing files that may hold the user's own edits. */
function uncertainWarning(changes: (FileChange | undefined)[]): string | false {
  const doubtful = changes.filter(change => change?.uncertain);
  if (!doubtful.length) {
    return false;
  }
  return doubtful.length === 1 && changes.length === 1
    ? t(
        'It changed while a subagent or a background command was working, so it may include your own edits, and they would be lost too.',
      )
    : t(
        'Some changed while a subagent or a background command was working, so they may include your own edits, and those would be lost too.',
      );
}

/** A path as the agent reads it: from the project folder when it is inside, else whole. */
function projectRel(cwd: string, path: string): string {
  const root = `${pathKey(cwd).replace(/\/$/, '')}/`;
  return pathKey(path).startsWith(root)
    ? path.replaceAll('\\', '/').slice(root.length)
    : path;
}

/** A row's actions, shown over its right end while it is hovered or focused, wherever the list is scrolled to. */
function RowActions({
  current,
  children,
}: {
  current: boolean;
  children: ReactNode;
}) {
  return (
    <span className="sticky -right-px w-0">
      <span
        className={`sc-row-actions inset-y-0 right-0 items-center pr-2.5 pl-2 ${current ? 'bg-soft' : 'bg-surface group-hover:bg-tab'}`}
      >
        {children}
      </span>
    </span>
  );
}

/** A file's row in a group, with its actions beside it, shown while the row is hovered or focused. */
function Row({
  file,
  current,
  counts,
  onSelect,
  actions,
}: {
  file: GitFile;
  current: boolean;
  counts?: FileChange;
  onSelect: () => void;
  actions: ReactNode;
}) {
  return (
    <div className="group sc-row flex">
      <FileRow
        status={file.status}
        rel={file.rel}
        title={file.from ? `${file.from} → ${file.rel}` : file.rel}
        current={current}
        tag={uncertainTag(counts)}
        onSelect={onSelect}
      >
        {counts && counts.adds > 0 && (
          <span className="plus">+{counts.adds}</span>
        )}
        {counts && counts.dels > 0 && (
          <span className="minus">−{counts.dels}</span>
        )}
      </FileRow>
      <RowActions current={current}>{actions}</RowActions>
    </div>
  );
}

function Group({
  label,
  count,
  tone,
  actions,
  children,
}: {
  label: string;
  count: number;
  tone?: 'conflict';
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [folded, setFolded] = useState(false);
  return (
    <section className="sc-group" aria-label={label}>
      <Pinned>
        {/* As tall as its actions, which show on hover, so showing them moves nothing. */}
        <div
          className={`sc-section-head min-h-8.5 ${tone === 'conflict' ? 'is-conflict' : ''}`}
        >
          <button
            type="button"
            className="sc-fold"
            aria-expanded={!folded}
            onClick={() => setFolded(!folded)}
          >
            <Chevron open={!folded} size={10} />
            <span>{label}</span>
            <span className="sc-count">{count}</span>
          </button>
          {actions && <span className="sc-section-actions">{actions}</span>}
        </div>
      </Pinned>
      {!folded && children}
    </section>
  );
}

function IconAction({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="icon-btn sc-action"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Loads what the pane shows for a pick, again whenever git is read again, since the file may have changed. */
function usePaneContent(
  view: SessionView,
  git: GitStatus | null | undefined,
  picked: Picked,
  mode: PaneMode,
) {
  const [shown, setShown] = useState<{
    key: string;
    diff?: GitDiff;
    file?: ProjectFile;
    error?: string;
  }>();
  const key = `${JSON.stringify(picked)}:${mode}`;
  useEffect(() => {
    if (picked.kind === 'session') {
      return;
    }
    let live = true;
    const load = async () => {
      if (picked.kind === 'compare') {
        const {from, to, file} = picked;
        const [diff, shownFile] = await Promise.all([
          trivium.gitCompareDiff(view.path, from, to, file),
          mode === 'file'
            ? trivium.gitFileAt(view.path, to, file.rel)
            : undefined,
        ]);
        return shownFile ? {diff, file: shownFile} : {diff};
      }
      if (picked.kind === 'commit') {
        return mode === 'file'
          ? {
              file: await trivium.gitFileAt(
                view.path,
                picked.id,
                picked.file.rel,
              ),
            }
          : {
              diff: await trivium.gitCommitDiff(
                view.path,
                picked.id,
                picked.file,
              ),
            };
      }
      const listed = git?.files.find(
        file => file.rel === picked.rel && file.area === picked.area,
      );
      const diff = await trivium.gitDiff(view.path, {
        rel: picked.rel,
        area: picked.area,
      });
      if (mode === 'changes' || !listed) {
        return {diff};
      }
      return {diff, file: await trivium.projectFile(view.path, listed.path)};
    };
    load().then(
      result => live && setShown({key, ...result}),
      (error: unknown) => live && setShown({key, error: errorText(error)}),
    );
    return () => {
      live = false;
    };
  }, [view.path, key, git]);
  return shown?.key === key ? shown : undefined;
}

/**
 * The Code panel's Source Control tab, as VS Code has it: the branch and its sync, a commit message box, the staged
 * and unstaged files, and every branch's history. A picked file's diff opens beside the list.
 * Outside a repository it lists this session's edits to review or revert, and offers to make one.
 */
export function SourceControlBody({
  view,
  git,
}: {
  view: SessionView;
  git: GitStatus | null | undefined;
}) {
  const picked = usePicked(view.path);
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState('');
  const [linkSession, setLinkSession] = useState(true);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    entries: MenuEntry[];
  }>();
  const closed = useRef(0);
  const comparing = useStore(s => s.branchCompare[view.path]);

  const pick = (next: Picked) => openPickedFile(view.path, next);

  const run = async (label: string, action: GitAction): Promise<boolean> => {
    setBusy(label);
    const next = await attempt(() => trivium.gitAction(view.path, action));
    setBusy(undefined);
    if (next === undefined) {
      return false;
    }
    setState(s => ({git: {...s.git, [view.path]: next}}));
    return true;
  };

  const switchTo = async (target: BranchTarget) => {
    setBusy(t('Switching'));
    const branch = await checkOutBranch(view.cwd, target);
    const next =
      branch === undefined
        ? undefined
        : await attempt(() => trivium.gitStatus(view.path));
    setBusy(undefined);
    if (next !== undefined) {
      setState(s => ({git: {...s.git, [view.path]: next}}));
    }
  };

  const openMenu = (button: HTMLElement, entries: MenuEntry[]) => {
    if (Date.now() - closed.current < 300) {
      return;
    }
    const rect = button.getBoundingClientRect();
    setMenu({x: rect.right, y: rect.bottom + 6, entries});
  };
  // The compare entries name the branch work merges into, so the refs are read as the menu opens.
  const openSyncMenu = async (button: HTMLElement, entries: MenuEntry[]) => {
    if (Date.now() - closed.current < 300) {
      return;
    }
    const rect = button.getBoundingClientRect();
    const refs = await attempt(() => trivium.gitCompareRefs(view.path));
    setMenu({
      x: rect.right,
      y: rect.bottom + 6,
      entries: [
        ...entries,
        'separator',
        ...compareMenu(view.path, refs ?? {refs: []}),
      ],
    });
  };

  if (git === undefined) {
    return <div className="sc-body" />;
  }
  if (git === null) {
    return (
      <NoRepository
        view={view}
        picked={picked?.kind === 'session' ? picked.path : undefined}
        onPick={change =>
          pick({kind: 'session', path: change.path, rel: change.rel})
        }
        onInit={() => void run(t('Initializing'), {kind: 'init'})}
        busy={Boolean(busy)}
      />
    );
  }
  if (comparing) {
    return (
      <div className="sc-body">
        <BranchCompare view={view} git={git} state={comparing} />
      </div>
    );
  }

  const files = git.files;
  const conflicts = files.filter(file => file.area === 'conflicted');
  const staged = files.filter(file => file.area === 'staged');
  const changes = files.filter(
    file => file.area === 'unstaged' || file.area === 'untracked',
  );
  const counts = new Map(
    view.changes.map(change => [pathKey(change.path), change]),
  );
  const isCurrent = (file: GitFile) =>
    picked?.kind === 'change' &&
    picked.rel === file.rel &&
    picked.area === file.area;

  const discard = async (list: GitFile[]) => {
    const ok = await askConfirm({
      title:
        list.length === 1
          ? t('Discard changes to {file}?', {file: baseName(list[0].rel)})
          : t("Discard {n} files' changes?", {n: list.length}),
      message: sentences(
        list.some(file => file.area === 'untracked')
          ? t(
              "Changes that aren't staged are lost, and new files are deleted. This can't be undone.",
            )
          : t("Changes that aren't staged are lost. This can't be undone."),
        uncertainWarning(list.map(file => counts.get(pathKey(file.path)))),
      ),
      confirmLabel: t('Discard'),
    });
    if (ok) {
      await run(t('Discarding'), {
        kind: 'discard',
        files: list.map(({rel, area}) => ({rel, area})),
      });
    }
  };
  const stage = (list: GitFile[]) =>
    run(t('Staging'), {
      kind: 'stage',
      files: list.map(({rel, area}) => ({rel, area})),
    });
  const unstage = (list: GitFile[]) =>
    run(t('Unstaging'), {
      kind: 'unstage',
      files: list.map(({rel, area}) => ({rel, area})),
    });
  const openFile = (file: GitFile) =>
    void attempt(() => trivium.openInEditor(file.path));

  const nothing = !files.length;
  const commit = async (options: {amend?: boolean; push?: boolean} = {}) => {
    if (!message.trim() && !options.amend) {
      return;
    }
    const ok = await run(
      options.push ? t('Committing and pushing') : t('Committing'),
      {
        kind: 'commit',
        message,
        all: !staged.length && !options.amend,
        amend: options.amend,
        push: options.push,
        linkSession,
      },
    );
    if (ok) {
      setMessage('');
    }
  };
  const draft = async () => {
    setBusy(t('Drafting'));
    const text = await attempt(() => trivium.gitDraftMessage(view.path));
    setBusy(undefined);
    if (text) {
      setMessage(text);
    }
  };

  const commitMenu: MenuEntry[] = [
    {
      label: t('Commit and push'),
      disabled: nothing || !message.trim(),
      onSelect: () => void commit({push: true}),
    },
    {
      label: t('Amend last commit'),
      disabled: !git.head,
      onSelect: () => void commit({amend: true}),
    },
    {
      label: t('Undo last commit'),
      disabled: !git.head,
      onSelect: () => void run(t('Undoing'), {kind: 'undoCommit'}),
    },
    'separator',
    {
      label: t('Link this session in commits'),
      checked: linkSession,
      onSelect: () => setLinkSession(!linkSession),
    },
  ];
  const syncMenu: MenuEntry[] = [
    {
      label: t('Pull'),
      disabled: !git.upstream,
      onSelect: () => void run(t('Pulling'), {kind: 'pull'}),
    },
    {
      label: t('Push'),
      disabled: !git.branch,
      onSelect: () => void run(t('Pushing'), {kind: 'push'}),
    },
    {
      label: t('Fetch'),
      onSelect: () => void run(t('Fetching'), {kind: 'fetch'}),
    },
  ];

  const list = (
    <>
      <Pinned>
        <div className="sc-commit">
          <label className="sr-only" htmlFor={`commit-${view.path}`}>
            {t('Commit message')}
          </label>
          <textarea
            id={`commit-${view.path}`}
            className="sc-message"
            rows={2}
            value={message}
            placeholder={
              git.branch
                ? t('Message (Ctrl+Enter to commit on {branch})', {
                    branch: git.branch,
                  })
                : t('Message (Ctrl+Enter to commit)')
            }
            onChange={event => setMessage(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void commit();
              }
            }}
          />
          <div className="sc-commit-bar flex-wrap">
            <button
              type="button"
              className="sc-ghost is-accent"
              disabled={nothing || Boolean(busy)}
              title={t(
                'Draft a message from the staged changes and this session',
              )}
              onClick={() => void draft()}
            >
              {busy === t('Drafting') ? t('Drafting…') : t('Draft message')}
            </button>
            <span className="sc-busy @max-3xs:hidden">
              {busy && busy !== t('Drafting') ? `${busy}…` : ''}
            </span>
            <span className="sc-split ml-auto max-w-full">
              <button
                type="button"
                className="sc-primary min-w-0 text-(--on-accent) @max-3xs:px-2"
                disabled={nothing || !message.trim() || Boolean(busy)}
                onClick={() => void commit()}
              >
                <span className="flex @max-3xs:hidden">
                  <CheckIcon size={13} width={2.4} />
                </span>
                <span className="truncate">
                  {staged.length
                    ? t('Commit {n}', {n: staged.length})
                    : t('Commit all')}
                </span>
              </button>
              <button
                type="button"
                className="sc-primary sc-more text-(--on-accent)"
                aria-label={t('More commit actions')}
                title={t('More commit actions')}
                disabled={Boolean(busy)}
                onClick={event => openMenu(event.currentTarget, commitMenu)}
              >
                <Chevron open size={10} />
              </button>
            </span>
          </div>
          {view.running && !nothing && (
            <p className="sc-note">
              {t(
                'The agent is still working, so a commit now may take half-done edits.',
              )}
            </p>
          )}
        </div>
      </Pinned>
      {conflicts.length > 0 && (
        <Group
          label={t('Merge conflicts')}
          count={conflicts.length}
          tone="conflict"
        >
          {conflicts.map(file => (
            <Row
              key={`${file.area}:${file.rel}`}
              file={file}
              current={isCurrent(file)}
              onSelect={() =>
                pick({kind: 'change', rel: file.rel, area: file.area})
              }
              actions={
                <>
                  <IconAction
                    label={t('Open in VS Code')}
                    onClick={() => openFile(file)}
                  >
                    <ExternalIcon size={12} />
                  </IconAction>
                  <IconAction
                    label={t('Mark as resolved')}
                    disabled={Boolean(busy)}
                    onClick={() => void stage([file])}
                  >
                    <PlusIcon size={13} />
                  </IconAction>
                </>
              }
            />
          ))}
        </Group>
      )}
      {staged.length > 0 && (
        <Group
          label={t('Staged')}
          count={staged.length}
          actions={
            <IconAction
              label={t('Unstage all')}
              disabled={Boolean(busy)}
              onClick={() => void unstage(staged)}
            >
              <MinusIcon size={13} />
            </IconAction>
          }
        >
          {staged.map(file => (
            <Row
              key={`${file.area}:${file.rel}`}
              file={file}
              current={isCurrent(file)}
              counts={counts.get(pathKey(file.path))}
              onSelect={() =>
                pick({kind: 'change', rel: file.rel, area: file.area})
              }
              actions={
                <>
                  {file.status !== 'deleted' && (
                    <IconAction
                      label={t('Open in VS Code')}
                      onClick={() => openFile(file)}
                    >
                      <ExternalIcon size={12} />
                    </IconAction>
                  )}
                  <IconAction
                    label={t('Unstage')}
                    disabled={Boolean(busy)}
                    onClick={() => void unstage([file])}
                  >
                    <MinusIcon size={13} />
                  </IconAction>
                </>
              }
            />
          ))}
        </Group>
      )}
      <Group
        label={t('Changes')}
        count={changes.length}
        actions={
          changes.length > 0 && (
            <>
              <IconAction
                label={t('Discard all changes')}
                disabled={Boolean(busy) || view.running}
                onClick={() => void discard(changes)}
              >
                <UndoIcon size={12} />
              </IconAction>
              <IconAction
                label={t('Stage all changes')}
                disabled={Boolean(busy)}
                onClick={() => void stage(changes)}
              >
                <PlusIcon size={13} />
              </IconAction>
            </>
          )
        }
      >
        {changes.map(file => (
          <Row
            key={`${file.area}:${file.rel}`}
            file={file}
            current={isCurrent(file)}
            counts={counts.get(pathKey(file.path))}
            onSelect={() =>
              pick({kind: 'change', rel: file.rel, area: file.area})
            }
            actions={
              <>
                {file.status !== 'deleted' && (
                  <IconAction
                    label={t('Open in VS Code')}
                    onClick={() => openFile(file)}
                  >
                    <ExternalIcon size={12} />
                  </IconAction>
                )}
                <IconAction
                  label={
                    view.running
                      ? t('Stop the run before discarding')
                      : t('Discard changes')
                  }
                  disabled={Boolean(busy) || view.running}
                  onClick={() => void discard([file])}
                >
                  <UndoIcon size={12} />
                </IconAction>
                <IconAction
                  label={t('Stage')}
                  disabled={Boolean(busy)}
                  onClick={() => void stage([file])}
                >
                  <PlusIcon size={13} />
                </IconAction>
              </>
            }
          />
        ))}
        {!changes.length && (
          <Pinned>
            <p className="sc-empty">
              {nothing
                ? t(
                    'Nothing to commit. The working tree matches the last commit.',
                  )
                : t('Everything is staged.')}
            </p>
          </Pinned>
        )}
        {git.truncated && (
          <Pinned>
            <p className="sc-empty">
              {t('Showing the first {n} changes.', {n: files.length})}
            </p>
          </Pinned>
        )}
      </Group>
      <HistorySection
        view={view}
        git={git}
        picked={
          picked?.kind === 'commit'
            ? {id: picked.id, rel: picked.file.rel}
            : undefined
        }
        onPick={(commit: GitHistoryCommit, file) =>
          pick({
            kind: 'commit',
            id: commit.id,
            short: commit.id.slice(0, 7),
            file,
          })
        }
      />
    </>
  );

  return (
    <div className="sc-body">
      <div className="sc-branch" title={git.root}>
        <span className="-ml-2 flex min-w-0">
          <BranchMenu
            cwd={view.cwd}
            name={branchLabel(git)}
            placement="down"
            disabled={Boolean(busy)}
            onPick={target => void switchTo(target)}
          >
            <BranchIcon size={13} />
            <span className="mono ellipsis">{branchLabel(git)}</span>
            <Chevron open size={10} />
          </BranchMenu>
        </span>
        {git.upstream && (
          <span className="sc-upstream mono ellipsis shrink-999">
            {git.upstream}
          </span>
        )}
        <span className="sc-spacer" />
        {git.behind > 0 && (
          <button
            type="button"
            className="sc-ghost"
            disabled={Boolean(busy)}
            title={t("Pull the upstream's commits")}
            onClick={() => void run(t('Pulling'), {kind: 'pull'})}
          >
            <CloudDownIcon size={13} />
            {t('Pull {n}', {n: git.behind})}
          </button>
        )}
        {(git.ahead > 0 || (!git.upstream && git.branch && git.head)) && (
          <button
            type="button"
            className="sc-ghost is-accent"
            disabled={Boolean(busy)}
            title={
              git.upstream
                ? t("Push this branch's commits")
                : t('Publish this branch to the remote')
            }
            onClick={() => void run(t('Pushing'), {kind: 'push'})}
          >
            <CloudUpIcon size={13} />
            {git.upstream ? t('Push {n}', {n: git.ahead}) : t('Publish')}
          </button>
        )}
        <button
          type="button"
          className="icon-btn sc-action"
          aria-label={t('More git actions')}
          title={t('Pull, push, fetch and compare')}
          disabled={Boolean(busy)}
          onClick={event => void openSyncMenu(event.currentTarget, syncMenu)}
        >
          <MoreIcon size={15} />
        </button>
      </div>
      <WideListView list={list} />
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          align="right"
          label={t('More')}
          entries={menu.entries}
          onClose={() => {
            closed.current = Date.now();
            setMenu(undefined);
          }}
        />
      )}
    </div>
  );
}

/** Outside a repository: this session's edits, each with its diff and a revert, and a way to make the folder a repository. */
/** Reverts one of this session's edits once the user confirms, saying while it works through `setReverting`. */
async function revertChange(
  view: SessionView,
  target: FileChange,
  setReverting: (reverting: boolean) => void,
): Promise<void> {
  const file = baseName(target.rel);
  const ok = await askConfirm({
    title: t('Revert {files}?', {files: file}),
    message: sentences(
      t(
        target.status === 'added'
          ? 'This session created {file}, so reverting deletes it.'
          : '{file} goes back to how it was before this session changed it.',
        {file},
      ),
      uncertainWarning([target]),
    ),
    confirmLabel: t('Revert'),
  });
  if (!ok) {
    return;
  }
  setReverting(true);
  const next = await attempt(() =>
    trivium.revertChanges(view.path, [target.path]),
  );
  setReverting(false);
  if (next) {
    setState(s => {
      const latest = s.views[view.path];
      return latest
        ? {views: {...s.views, [view.path]: {...latest, changes: next}}}
        : {};
    });
  }
}

function NoRepository({
  view,
  picked,
  onPick,
  onInit,
  busy,
}: {
  view: SessionView;
  picked: string | undefined;
  onPick: (change: FileChange) => void;
  onInit: () => void;
  busy: boolean;
}) {
  const [reverting, setReverting] = useState(false);
  const revert = (target: FileChange) =>
    revertChange(view, target, setReverting);
  const list = (
    <>
      <Pinned>
        <div className="sc-norepo">
          <p>
            {t(
              "This folder has no git repository. This session's edits still show here, each with its diff, and each can be reverted.",
            )}
          </p>
          <button
            type="button"
            className="sc-ghost is-outline"
            disabled={busy}
            onClick={onInit}
          >
            {t('Initialize repository')}
          </button>
        </div>
      </Pinned>
      {view.changes.length > 0 && (
        <Group label={t('This session')} count={view.changes.length}>
          {view.changes.map(each => (
            <div key={each.path} className="group sc-row flex">
              <FileRow
                status={each.status}
                rel={each.rel}
                current={each.path === picked}
                tag={uncertainTag(each)}
                onSelect={() => onPick(each)}
              >
                {each.adds > 0 && <span className="plus">+{each.adds}</span>}
                {each.dels > 0 && <span className="minus">−{each.dels}</span>}
              </FileRow>
              <RowActions current={each.path === picked}>
                <IconAction
                  label={
                    view.running
                      ? t('Stop the run before reverting')
                      : t('Revert this file')
                  }
                  disabled={reverting || view.running}
                  onClick={() => void revert(each)}
                >
                  <UndoIcon size={12} />
                </IconAction>
              </RowActions>
            </div>
          ))}
        </Group>
      )}
    </>
  );
  return (
    <div className="sc-body">
      <WideListView list={list} />
    </div>
  );
}

/**
 * A file picked in Source Control, beside the list: its diff or its lines, with Stage or Unstage, or outside a
 * repository one of this session's edits with Revert. A file that leaves git's list, as a commit or a discard takes
 * it, closes; one staged or unstaged from here shows where it went.
 */
export function ChangeFileView({
  view,
  git,
  picked: tab,
}: {
  view: SessionView;
  git: GitStatus | null | undefined;
  picked: Picked;
}) {
  const [mode, setMode] = useState<PaneMode>('changes');
  const [busy, setBusy] = useState(false);
  const key = pickedFileKey(tab);
  const current =
    tab.kind === 'change'
      ? (git?.files.find(
          file => file.rel === tab.rel && file.area === tab.area,
        ) ?? git?.files.find(file => file.rel === tab.rel))
      : undefined;
  const change =
    tab.kind === 'session'
      ? view.changes.find(each => each.path === tab.path)
      : undefined;
  const picked: Picked =
    tab.kind === 'change' && current
      ? {kind: 'change', rel: current.rel, area: current.area}
      : tab;
  const shown = usePaneContent(view, git, picked, mode);
  const gone =
    tab.kind === 'change'
      ? git !== undefined && !current
      : tab.kind === 'session' && !change;
  useEffect(() => {
    if (gone) {
      closePickedFile(view.path, key);
    }
  }, [gone, view.path, key]);
  const close = () => closePickedFile(view.path, key);

  const run = async (action: GitAction) => {
    setBusy(true);
    const next = await attempt(() => trivium.gitAction(view.path, action));
    setBusy(false);
    if (next !== undefined) {
      setState(s => ({git: {...s.git, [view.path]: next}}));
    }
  };

  if (tab.kind === 'session') {
    return (
      change && (
        <div className="sc-body">
          <ContentPane
            name={baseName(change.rel)}
            dir={dirName(change.rel)}
            title={change.rel}
            meta={<ChangeCount changes={[change]} />}
            onClose={close}
            mention={{session: view.path, rel: change.rel}}
            actions={
              <button
                type="button"
                className="sc-ghost"
                disabled={busy || view.running}
                onClick={() => void revertChange(view, change, setBusy)}
              >
                {t('Revert')}
              </button>
            }
          >
            <DiffView
              lines={change.lines}
              tooLarge={change.tooLarge}
              empty={emptyNote(change.status, change.binary)}
              language={languageOf(change.rel)}
            />
          </ContentPane>
        </div>
      )
    );
  }

  if (tab.kind === 'commit' || tab.kind === 'compare') {
    const {file} = tab;
    const hasFile = file.status !== 'deleted';
    const shownMode = hasFile ? mode : 'changes';
    return (
      <div className="sc-body">
        <ContentPane
          name={baseName(file.rel)}
          dir={dirName(file.rel)}
          title={file.from ? `${file.from} → ${file.rel}` : file.rel}
          meta={
            <>
              {tab.kind === 'commit' && (
                <>{t('in {commit}', {commit: tab.short})} </>
              )}
              {(file.adds > 0 || file.dels > 0) && (
                <span className="mono">
                  <span className="plus">+{file.adds}</span>{' '}
                  <span className="minus">−{file.dels}</span>
                </span>
              )}
            </>
          }
          modes={hasFile ? ['changes', 'file'] : undefined}
          mode={shownMode}
          onMode={setMode}
          onClose={close}
        >
          {shown?.error ? (
            <p className="diff-note">{shown.error}</p>
          ) : shownMode === 'file' && shown?.file ? (
            <FileText
              file={shown.file}
              marks={changeMarks(shown.diff?.lines)}
              language={languageOf(file.rel)}
            />
          ) : shownMode === 'changes' && shown?.diff ? (
            <DiffView
              lines={shown.diff.lines}
              tooLarge={shown.diff.tooLarge}
              empty={emptyNote(file.status, shown.diff.binary)}
              language={languageOf(file.rel)}
            />
          ) : null}
        </ContentPane>
      </div>
    );
  }

  if (!current) {
    return null;
  }
  const hasFile = current.status !== 'deleted';
  const shownMode = hasFile ? mode : 'changes';
  const diff = shown?.diff;
  const files = [{rel: current.rel, area: current.area}];
  return (
    <div className="sc-body">
      <ContentPane
        name={baseName(current.rel)}
        dir={dirName(current.rel)}
        title={current.rel}
        meta={
          diff &&
          (diff.adds > 0 || diff.dels > 0) && (
            <span className="mono">
              <span className="plus">+{diff.adds}</span>{' '}
              <span className="minus">−{diff.dels}</span>
            </span>
          )
        }
        modes={hasFile ? ['changes', 'file'] : undefined}
        mode={shownMode}
        onMode={setMode}
        onClose={close}
        mention={{session: view.path, rel: projectRel(view.cwd, current.path)}}
        actions={
          <>
            {hasFile && (
              <IconAction
                label={t('Open in VS Code')}
                onClick={() =>
                  void attempt(() => trivium.openInEditor(current.path))
                }
              >
                <ExternalIcon size={13} />
              </IconAction>
            )}
            {current.area === 'staged' ? (
              <button
                type="button"
                className="sc-ghost is-accent"
                disabled={busy}
                onClick={() => void run({kind: 'unstage', files})}
              >
                {t('Unstage')}
              </button>
            ) : (
              <button
                type="button"
                className="sc-ghost is-accent"
                disabled={busy}
                onClick={() => void run({kind: 'stage', files})}
              >
                {current.area === 'conflicted'
                  ? t('Mark as resolved')
                  : t('Stage')}
              </button>
            )}
          </>
        }
      >
        {shown?.error ? (
          <p className="diff-note">{shown.error}</p>
        ) : shownMode === 'file' && shown?.file ? (
          <FileText
            file={shown.file}
            marks={changeMarks(shown.diff?.lines)}
            language={languageOf(current.rel)}
          />
        ) : shownMode === 'changes' && diff ? (
          <DiffView
            lines={diff.lines}
            tooLarge={diff.tooLarge}
            empty={emptyNote(current.status, diff.binary)}
            language={languageOf(current.rel)}
          />
        ) : null}
      </ContentPane>
    </div>
  );
}
