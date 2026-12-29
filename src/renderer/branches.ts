import type {BranchTarget} from '../shared/protocol.ts';
import {sentences} from '../shared/i18n.ts';
import {t} from './i18n.tsx';
import {
  askConfirm,
  attempt,
  dismissNotice,
  holdNotice,
  notify,
  trivium,
} from './store.ts';

/** The notice in each folder that offers its branch's stashed files back. */
const offers = new Map<string, string>();

function dropOffer(cwd: string): void {
  const id = offers.get(cwd);
  if (id) {
    offers.delete(cwd);
    dismissNotice(id);
  }
}

/** Offers the files stashed on a branch back, until the user answers or the folder leaves the branch. */
function offerStash(cwd: string, branch: string, files: number): void {
  const id = notify(
    files === 1
      ? t('{branch} has 1 stashed file.', {branch})
      : t('{branch} has {n} stashed files.', {branch, n: files}),
    'info',
    {
      action: {
        label: t('Restore'),
        run: () => void restore(cwd, branch, files),
      },
    },
  );
  holdNotice(id);
  offers.set(cwd, id);
}

async function restore(
  cwd: string,
  branch: string,
  files: number,
): Promise<void> {
  offers.delete(cwd);
  const clean = await attempt(() => trivium.restoreStash(cwd, branch));
  if (clean === undefined) {
    // Git kept the stash, so it can be tried again once what stopped it is out of the way.
    offerStash(cwd, branch, files);
  } else if (!clean) {
    notify(
      t(
        'Some restored files conflict with {branch}. Resolve them in Source Control. The stash is kept.',
        {branch},
      ),
      'warning',
    );
  }
}

/**
 * Checks out a branch in a folder. When git would overwrite uncommitted changes, it asks to stash them first, and
 * offers them back once their branch is checked out again. Resolves with the branch checked out, or undefined when the
 * folder stayed where it was.
 */
export async function checkOutBranch(
  cwd: string,
  target: BranchTarget,
): Promise<string | undefined> {
  let result = await attempt(() => trivium.switchBranch(cwd, target, false));
  if (result && !result.done) {
    const {from, blocked, changed} = result;
    const stash = await askConfirm({
      title: t('Stash your changes to switch?'),
      message: sentences(
        blocked.length === 1
          ? t('Switching to {branch} would overwrite your changes to 1 file.', {
              branch: target.name,
            })
          : t(
              'Switching to {branch} would overwrite your changes to {n} files.',
              {branch: target.name, n: blocked.length},
            ),
        changed === 1
          ? t(
              'Trivium can stash it and offer it back when you return to {branch}.',
              {branch: from},
            )
          : t(
              'Trivium can stash all {n} changed files and offer them back when you return to {branch}.',
              {branch: from, n: changed},
            ),
      ),
      files: blocked,
      confirmLabel: t('Stash and switch'),
      safe: true,
    });
    if (!stash) {
      return undefined;
    }
    result = await attempt(() => trivium.switchBranch(cwd, target, true));
  }
  if (!result?.done) {
    return undefined;
  }
  dropOffer(cwd);
  if (result.stashed) {
    notify(
      result.stashed === 1
        ? t('Stashed 1 file from {branch}.', {branch: result.from})
        : t('Stashed {n} files from {branch}.', {
            branch: result.from,
            n: result.stashed,
          }),
      'info',
    );
  }
  if (result.waiting) {
    offerStash(cwd, result.branch, result.waiting);
  }
  return result.branch;
}
