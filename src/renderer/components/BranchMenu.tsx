import {type ReactNode, useRef, useState} from 'react';
import type {BranchTarget, GitBranches, GitRef} from '../../shared/protocol.ts';
import {newBranchName, refKey} from '../branch-compare.ts';
import {useMenu} from '../hooks.ts';
import {t, tx} from '../i18n.tsx';
import {PlusIcon} from '../icons.tsx';
import {attempt, trivium} from '../store.ts';
import {type DropdownOption, OptionList} from './Dropdown.tsx';

/** The value of the row that makes a branch, which no ref's key can be. */
const CREATE = 'new';

/** A row per branch. One checked out in another worktree can't be checked out here, but a new worktree can start from it. */
function branchOptions(
  branches: GitBranches,
  starting: boolean,
): DropdownOption[] {
  const main = branches.defaultBranch && refKey(branches.defaultBranch);
  return branches.refs.map(ref => {
    const away = starting ? undefined : ref.worktree;
    return {
      value: refKey(ref),
      label: ref.name,
      hint: away
        ? t('in a worktree')
        : refKey(ref) === main
          ? t('default')
          : undefined,
      title: away ? t('Checked out in {path}', {path: away}) : ref.name,
      disabled: !starting && (branches.busy || Boolean(away)),
      group:
        ref.kind === 'remote'
          ? t('Remote branches')
          : starting
            ? t('Start from')
            : t('Branches'),
    };
  });
}

/**
 * The branch a folder is on, as a button that opens a list of the others to check out, or to make a new one by typing
 * its name. For a session in a worktree of its own it only picks the branch the worktree starts from.
 */
export function BranchMenu({
  cwd,
  name,
  title,
  start,
  placement,
  disabled,
  children,
  onPick,
  onStart,
}: {
  cwd: string;
  /** The branch checked out, or what stands for it when HEAD is detached. */
  name: string;
  /** The button's tooltip, when what it does isn't enough. */
  title?: string;
  /** Set for a new worktree: the branch it starts from, or null for the one checked out. */
  start?: GitRef | null;
  placement: 'up' | 'down';
  disabled?: boolean;
  /** What the button shows. */
  children: ReactNode;
  onPick: (target: BranchTarget) => void;
  onStart?: (ref: GitRef) => void;
}) {
  const {open, setOpen, root} = useMenu();
  const [branches, setBranches] = useState<GitBranches>();
  const trigger = useRef<HTMLButtonElement>(null);
  const starting = start !== undefined;
  const label = starting ? t('Start the worktree from') : t('Switch branch');
  const picked = start ?? branches?.refs.find(({current}) => current);
  const value = picked ? refKey(picked) : '';

  // Agents and terminals make and switch branches too, so the list is read as the menu opens.
  const show = async () => {
    const next = await attempt(() => trivium.gitBranches(cwd));
    if (next) {
      setBranches(next);
      setOpen(true);
    }
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) {
      trigger.current?.focus();
    }
  };
  const create = (query: string): DropdownOption | undefined => {
    const typed =
      starting || !branches || branches.busy
        ? undefined
        : newBranchName(query, branches.refs);
    return typed
      ? {
          value: CREATE,
          label: typed,
          icon: <PlusIcon size={13} />,
          content: tx('Create {name} from {branch}', {
            name: <span className="font-medium">{typed}</span>,
            branch: name,
          }),
        }
      : undefined;
  };
  const choose = (option: DropdownOption) => {
    close(true);
    if (option.value === CREATE) {
      onPick({name: option.label, kind: 'new'});
      return;
    }
    const ref = branches?.refs.find(known => refKey(known) === option.value);
    if (!ref || option.value === value) {
      return;
    }
    if (starting) {
      onStart?.({name: ref.name, kind: ref.kind});
    } else if (ref.kind === 'branch' || ref.kind === 'remote') {
      onPick({name: ref.name, kind: ref.kind});
    }
  };

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={trigger}
        type="button"
        className="flex min-h-7 max-w-60 items-center gap-1.5 rounded-lg border-0 bg-transparent px-2 text-sm text-ink-2 hover:bg-soft aria-expanded:bg-soft"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${start?.name ?? name}`}
        title={title ?? label}
        disabled={disabled}
        onClick={() => (open ? close(true) : void show())}
      >
        {children}
      </button>
      {open && branches && (
        <div
          className={`absolute left-0 z-dropdown flex w-80 flex-col rounded-xl border border-solid border-edge bg-surface p-1 ${placement === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'}`}
        >
          <OptionList
            value={value}
            options={branchOptions(branches, starting)}
            label={label}
            searchThreshold={0}
            searchLabel={
              starting ? t('Find a branch') : t('Find or create a branch')
            }
            labelsOnly
            note={
              branches.busy &&
              !starting &&
              t(
                'An agent is working in this folder. You can switch when it finishes.',
              )
            }
            extra={create}
            onChoose={choose}
            onClose={close}
          />
        </div>
      )}
    </div>
  );
}
