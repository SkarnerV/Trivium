import {type ReactNode, useEffect, useMemo, useState} from 'react';
import type {
  GitCommitFile,
  GitCompare,
  GitCompareRefs,
  GitFile,
  GitRef,
  GitStatus,
  SessionView,
} from '../../shared/protocol.ts';
import {
  type BranchCompareState,
  changedTree,
  type ChangedFolder,
  pickerOrder,
  refKey,
  startingPair,
  treeRows,
} from '../branch-compare.ts';
import {baseName} from '../format.ts';
import {t} from '../i18n.tsx';
import {
  BackIcon,
  Chevron,
  FolderIcon,
  FolderOpenIcon,
  ReloadIcon,
  SwapIcon,
} from '../icons.tsx';
import {pickedFileKey} from '../panels.ts';
import {
  closeBranchCompare,
  closePickedFile,
  errorText,
  openBranchCompare,
  openPickedFile,
  trivium,
  useStore,
} from '../store.ts';
import {transition} from '../transition.ts';
import type {MenuEntry} from './ContextMenu.tsx';
import {Dropdown, type DropdownOption} from './Dropdown.tsx';
import {MARK} from './FileRow.tsx';

const ICON_BUTTON =
  'grid size-7 flex-none cursor-pointer place-items-center rounded-md border-0 bg-transparent p-0 text-muted hover:bg-tab disabled:cursor-default disabled:opacity-45';
const FILTER =
  'mx-4 mb-1.5 flex min-h-7.5 flex-none items-center rounded-lg bg-soft px-2.5 focus-within:bg-surface focus-within:ring-1 focus-within:ring-edge';
const FILTER_INPUT =
  'min-w-0 flex-1 border-0 bg-transparent p-0 font-sans text-sm text-ink outline-none placeholder:text-ink-4';
const NOTE = 'm-0 px-4 py-2 text-sm text-ink-3';
const FOLDER_ROW =
  'flex min-h-6.5 w-full min-w-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent py-0.5 pr-3 pl-3 text-left font-mono text-sm text-ink-3 hover:bg-tab';
const FILE_ROW =
  'flex min-h-6.5 w-full min-w-0 cursor-pointer items-center gap-1.5 border-0 py-0.5 pr-3 pl-3 text-left font-mono text-sm';
const TONE: Record<GitFile['status'], string> = {
  added: 'text-add',
  untracked: 'text-add',
  deleted: 'text-del',
  conflicted: 'text-del',
  modified: 'text-warn',
  renamed: 'text-warn',
  copied: 'text-warn',
  typechange: 'text-warn',
};

/** The Source Control More menu's ways into a compare: with the branch work merges into, or of any two refs. */
export function compareMenu(path: string, refs: GitCompareRefs): MenuEntry[] {
  const current = refs.refs.find(ref => ref.kind === 'branch' && ref.current);
  const main = refs.defaultBranch;
  const pair = startingPair(refs);
  const entries: MenuEntry[] = [];
  if (main) {
    const onMain = current && refKey(current) === refKey(main);
    entries.push({
      label: t('Compare with {branch}', {branch: main.name}),
      disabled: !current || onMain,
      title: onMain
        ? t('This is {branch}.', {branch: main.name})
        : current
          ? undefined
          : t('Check out a branch to compare it.'),
      onSelect: () =>
        current &&
        openBranchCompare(path, {base: main, compare: current, mode: 'split'}),
    });
  }
  entries.push({
    label: t('Compare branches…'),
    disabled: !pair,
    title: pair ? undefined : t('There are no branches to compare yet.'),
    onSelect: () => pair && openBranchCompare(path, {...pair, mode: 'split'}),
  });
  return entries;
}

/** A picker's options: branches, remote branches and tags, under their headings, with the current and default marked. */
function refOptions(refs: GitCompareRefs): DropdownOption[] {
  return pickerOrder(refs.refs).map(ref => ({
    value: refKey(ref),
    label: ref.name,
    hint: ref.current
      ? t('current')
      : refs.defaultBranch && refKey(ref) === refKey(refs.defaultBranch)
        ? t('default')
        : undefined,
    group:
      ref.kind === 'branch'
        ? t('Branches')
        : ref.kind === 'remote'
          ? t('Remote branches')
          : t('Tags'),
  }));
}

/** What a mode shows, said with the two refs' names. */
function modeNote(state: BranchCompareState): string {
  const names = {base: state.base.name, compare: state.compare.name};
  return state.mode === 'split'
    ? t(
        'What {compare} adds since it split from {base}, as a pull request would show it.',
        names,
      )
    : t(
        'Every difference between {base} and {compare}, what only {base} has too.',
        names,
      );
}

/** Says why a compare lists no files. */
function emptyNote(state: BranchCompareState, result: GitCompare): string {
  const names = {base: state.base.name, compare: state.compare.name};
  if (result.same) {
    return t(
      'Nothing to compare: {base} and {compare} point at the same commit.',
      names,
    );
  }
  return state.mode === 'split'
    ? t('{compare} adds nothing since it split from {base}.', names)
    : t('No files differ between {base} and {compare}.', names);
}

/** A row of the compare's pickers, under the label it names. */
function PickerRow({label, children}: {label: string; children: ReactNode}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="w-14 flex-none text-sm text-ink-3">{label}</span>
      {children}
    </div>
  );
}

/** A tree row's room for how deep it sits, one step a level. */
function Indent({depth}: {depth: number}) {
  return depth > 0 ? (
    <>
      <span className="w-2 flex-none" />
      <Indent depth={depth - 1} />
    </>
  ) : null;
}

/** A folder in the changed files' tree, which opens and shuts what it holds. */
function FolderRow({
  folder,
  depth,
  open,
  onToggle,
}: {
  folder: ChangedFolder;
  depth: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={FOLDER_ROW}
      aria-expanded={open}
      title={folder.path}
      onClick={onToggle}
    >
      <Indent depth={depth} />
      <span className="grid w-2.5 flex-none place-items-center text-ink-4">
        <Chevron open={open} size={10} />
      </span>
      <span className="grid w-3.5 flex-none place-items-center text-muted">
        {open ? <FolderOpenIcon size={13} /> : <FolderIcon size={13} />}
      </span>
      <span className="min-w-0 truncate">{folder.name}</span>
    </button>
  );
}

/** A changed file in the tree: what happened to it, its name and the lines it adds and removes. */
function CompareFileRow({
  file,
  depth,
  current,
  onSelect,
}: {
  file: GitCommitFile;
  depth: number;
  current: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`${FILE_ROW} ${current ? 'bg-soft text-accent-text' : 'bg-transparent text-ink-2 hover:bg-tab'}`}
      aria-current={current}
      title={file.from ? `${file.from} → ${file.rel}` : file.rel}
      onClick={() => transition('tab', onSelect)}
    >
      <Indent depth={depth} />
      <span className="w-2.5 flex-none" />
      <span
        className={`w-3.5 flex-none text-center text-xs font-semibold ${TONE[file.status]}`}
        aria-label={file.status}
      >
        {MARK[file.status]}
      </span>
      <span className="min-w-0 flex-1 truncate">{baseName(file.rel)}</span>
      {file.adds > 0 && (
        <span className="flex-none text-xs text-add">+{file.adds}</span>
      )}
      {file.dels > 0 && (
        <span className="flex-none text-xs text-del">−{file.dels}</span>
      )}
    </button>
  );
}

/** Loads the refs to pick from and the files that differ, again when HEAD moves or the user asks. */
function useCompare(
  path: string,
  state: BranchCompareState,
  head: string | null,
  round: number,
) {
  const [refs, setRefs] = useState<GitCompareRefs>();
  const [shown, setShown] = useState<{
    key: string;
    result?: GitCompare;
    error?: string;
  }>();
  const {base, compare, mode} = state;
  const key = `${refKey(base)}\n${refKey(compare)}\n${mode}\n${head}\n${round}`;

  useEffect(() => {
    let live = true;
    trivium.gitCompareRefs(path).then(
      next => live && setRefs(next),
      () => live && setRefs({refs: []}),
    );
    return () => {
      live = false;
    };
  }, [path, head, round]);

  useEffect(() => {
    let live = true;
    trivium.gitCompare(path, base, compare, mode).then(
      result => live && setShown({key, result}),
      (error: unknown) => live && setShown({key, error: errorText(error)}),
    );
    return () => {
      live = false;
    };
  }, [path, key, base, compare, mode]);

  return {refs, shown: shown?.key === key ? shown : undefined};
}

/**
 * Source Control's compare of two refs, in place of its list: the two pickers and a swap between them, whether to
 * show what one adds since they split or every difference, and the files that differ, in their folders. A file picked
 * opens its diff beside the list, as a changed file does. Back goes back to the list.
 */
export function BranchCompare({
  view,
  git,
  state,
}: {
  view: SessionView;
  git: GitStatus;
  state: BranchCompareState;
}) {
  const [round, setRound] = useState(0);
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(() => new Set());
  const {refs, shown} = useCompare(view.path, state, git.head, round);
  const picked = useStore(s => s.pickedFiles[view.path]);
  const result = shown?.result;

  // A new compare moves the open file to the same file in it, or closes it when that no longer differs.
  useEffect(() => {
    if (picked?.kind !== 'compare' || !result) {
      return;
    }
    if (picked.from === result.from && picked.to === result.to) {
      return;
    }
    const file = result.files.find(each => each.rel === picked.file.rel);
    if (file) {
      openPickedFile(view.path, {
        kind: 'compare',
        from: result.from,
        to: result.to,
        file,
      });
    } else {
      closePickedFile(view.path, pickedFileKey(picked));
    }
  }, [picked, result, view.path]);

  const update = (next: Partial<BranchCompareState>) =>
    openBranchCompare(view.path, {...state, ...next});
  // Until the refs are read, the pickers offer the two already picked.
  const listed = refs ?? {refs: [state.base, state.compare]};
  const options = refOptions(listed);
  const pick = (value: string): GitRef | undefined =>
    listed.refs.find(ref => refKey(ref) === value);
  const modes: DropdownOption[] = [
    {
      value: 'split',
      label: t('Since they split'),
      description: t('What one adds to the other, as a pull request shows'),
    },
    {
      value: 'tips',
      label: t('Tip to tip'),
      description: t('Every difference, what only the base has too'),
    },
  ];

  const text = query.trim().toLowerCase();
  const tree = useMemo(
    () =>
      changedTree(
        (result?.files ?? []).filter(
          file => !text || file.rel.toLowerCase().includes(text),
        ),
      ),
    [result, text],
  );
  // While filtering, every folder shows open, so no match hides in one the user shut.
  const rows = treeRows(tree, text ? new Set() : closed);
  const toggle = (path: string) =>
    setClosed(before => {
      const next = new Set(before);
      if (!next.delete(path)) {
        next.add(path);
      }
      return next;
    });
  const adds = (result?.files ?? []).reduce((sum, file) => sum + file.adds, 0);
  const dels = (result?.files ?? []).reduce((sum, file) => sum + file.dels, 0);

  return (
    <section
      className="flex min-h-0 flex-1 flex-col"
      aria-label={t('Compare branches')}
    >
      <div className="flex flex-none items-center gap-1 pr-2.5 pb-1 pl-2">
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={t('Back to changes')}
          title={t('Back to changes')}
          onClick={() => closeBranchCompare(view.path)}
        >
          <BackIcon size={14} />
        </button>
        <h2 className="m-0 min-w-0 flex-1 truncate text-base font-medium text-ink">
          {t('Compare branches')}
        </h2>
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={t('Swap base and compare')}
          title={t('Swap base and compare')}
          onClick={() => update({base: state.compare, compare: state.base})}
        >
          <SwapIcon size={14} />
        </button>
        <button
          type="button"
          className={ICON_BUTTON}
          aria-label={t('Compare again')}
          title={t('Compare again')}
          onClick={() => setRound(round + 1)}
        >
          <ReloadIcon size={13} />
        </button>
      </div>
      <div className="flex flex-none flex-col gap-0.5 pr-2.5 pl-4">
        <PickerRow label={t('Base')}>
          <Dropdown
            value={refKey(state.base)}
            options={options}
            label={t('Base')}
            searchThreshold={6}
            onChange={value => {
              const ref = pick(value);
              if (ref) {
                update({base: ref});
              }
            }}
          />
        </PickerRow>
        <PickerRow label={t('Compare')}>
          <Dropdown
            value={refKey(state.compare)}
            options={options}
            label={t('Compare')}
            searchThreshold={6}
            onChange={value => {
              const ref = pick(value);
              if (ref) {
                update({compare: ref});
              }
            }}
          />
        </PickerRow>
        <PickerRow label={t('Show')}>
          <Dropdown
            value={state.mode}
            options={modes}
            label={t('Show')}
            onChange={value =>
              update({mode: value === 'tips' ? 'tips' : 'split'})
            }
          />
        </PickerRow>
      </div>
      <p className="m-0 flex-none px-4 pt-1.5 pb-2 text-sm text-ink-4">
        {modeNote(state)}
      </p>
      <div className="flex flex-none items-baseline gap-2 pt-1 pr-3 pb-1.5 pl-4 text-sm">
        <span className="font-medium text-ink-2">{t('Changed files')}</span>
        {result && !result.same && (
          <>
            <span className="text-ink-4">{result.files.length}</span>
            <span className="flex-1" />
            <span className="font-mono text-add">+{adds}</span>
            <span className="font-mono text-del">−{dels}</span>
          </>
        )}
      </div>
      {result && result.files.length > 0 && (
        <div className={FILTER}>
          <input
            className={FILTER_INPUT}
            value={query}
            aria-label={t('Filter files')}
            spellCheck={false}
            placeholder={t('Filter files')}
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                setQuery('');
              }
            }}
          />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-auto pb-2">
        {!shown ? (
          <p className={NOTE}>{t('Comparing…')}</p>
        ) : shown.error !== undefined || !result ? (
          <p className="m-0 px-4 py-2 text-sm text-warn">{shown.error}</p>
        ) : !result.files.length ? (
          <p className={NOTE}>{emptyNote(state, result)}</p>
        ) : !rows.length ? (
          <p className={NOTE}>{t('No changed file matches that name.')}</p>
        ) : (
          rows.map(row =>
            row.kind === 'folder' ? (
              <FolderRow
                key={`d:${row.folder.path}`}
                folder={row.folder}
                depth={row.depth}
                open={row.open}
                onToggle={() => toggle(row.folder.path)}
              />
            ) : (
              <CompareFileRow
                key={row.file.rel}
                file={row.file}
                depth={row.depth}
                current={
                  picked?.kind === 'compare' &&
                  picked.from === result.from &&
                  picked.to === result.to &&
                  picked.file.rel === row.file.rel
                }
                onSelect={() =>
                  openPickedFile(view.path, {
                    kind: 'compare',
                    from: result.from,
                    to: result.to,
                    file: row.file,
                  })
                }
              />
            ),
          )
        )}
        {result?.truncated && (
          <p className={NOTE}>
            {t('Showing the first {n} files.', {n: result.files.length})}
          </p>
        )}
      </div>
    </section>
  );
}
