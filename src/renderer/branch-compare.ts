import type {
  CompareMode,
  GitCommitFile,
  GitCompareRefs,
  GitRef,
} from '../shared/protocol.ts';

/** The two refs a session's Source Control compares, and how. */
export interface BranchCompareState {
  base: GitRef;
  compare: GitRef;
  mode: CompareMode;
}

/** A ref's key, the same for a branch however it was listed, and different for a tag of the same name. */
export function refKey(ref: GitRef): string {
  return `${ref.kind}:${ref.name}`;
}

/**
 * The refs a compare starts with: the branch work merges into as the base, and the current branch as the one compared.
 * On that branch itself, the most recently committed other one. Undefined when the repository has no refs yet.
 */
export function startingPair(
  refs: GitCompareRefs,
): Pick<BranchCompareState, 'base' | 'compare'> | undefined {
  const branches = refs.refs.filter(ref => ref.kind === 'branch');
  const current = branches.find(ref => ref.current);
  const base =
    refs.defaultBranch ?? branches.find(ref => !ref.current) ?? refs.refs.at(0);
  if (!base) {
    return undefined;
  }
  const other = (ref: GitRef) => refKey(ref) !== refKey(base);
  const compare =
    (current && other(current) ? current : undefined) ??
    branches.find(other) ??
    refs.refs.find(other) ??
    base;
  return {base, compare};
}

/** The refs in the order a picker lists them: branches, then remote branches, then tags, each as git sorted them. */
export function pickerOrder(refs: GitRef[]): GitRef[] {
  const kinds: Array<GitRef['kind']> = ['branch', 'remote', 'tag'];
  return kinds.flatMap(kind => refs.filter(ref => ref.kind === kind));
}

/** The branch a search makes when nothing has its name: the words joined by dashes. Undefined when a local branch has it. */
export function newBranchName(
  query: string,
  refs: GitRef[],
): string | undefined {
  const name = query.trim().replace(/\s+/g, '-');
  return name && !refs.some(ref => ref.kind === 'branch' && ref.name === name)
    ? name
    : undefined;
}

/** A folder that holds changed files, with only the folders and files below it that hold or are changes. */
export interface ChangedFolder {
  /** From the repository's top folder. */
  path: string;
  /** What its row says: its name, or for a chain of folders that each hold only the next, their names joined. */
  name: string;
  folders: ChangedFolder[];
  files: GitCommitFile[];
}

/** A row of the changed files' tree, in the order it shows. */
export type ChangedRow =
  | {kind: 'folder'; folder: ChangedFolder; depth: number; open: boolean}
  | {kind: 'file'; file: GitCommitFile; depth: number};

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, {numeric: true, sensitivity: 'base'});
const baseOf = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1);

/** A folder that holds only one folder shows as one row with it, as `src/pages`. */
function compact(folder: ChangedFolder): ChangedFolder {
  let shown = folder;
  while (shown.folders.length === 1 && !shown.files.length) {
    const only = shown.folders[0];
    shown = {...only, name: `${shown.name}/${only.name}`};
  }
  return {...shown, folders: shown.folders.map(compact)};
}

/**
 * The changed files in their folders, as a pull request lists them: each folder's subfolders before its files, both
 * by name, and folders that hold nothing changed left out. A renamed file sits where it is now.
 */
export function changedTree(files: GitCommitFile[]): ChangedFolder {
  const root: ChangedFolder = {path: '', name: '', folders: [], files: []};
  for (const file of files) {
    let folder = root;
    for (const part of file.rel.split('/').slice(0, -1)) {
      let next = folder.folders.find(each => each.name === part);
      if (!next) {
        next = {
          path: folder.path ? `${folder.path}/${part}` : part,
          name: part,
          folders: [],
          files: [],
        };
        folder.folders.push(next);
      }
      folder = next;
    }
    folder.files.push(file);
  }
  const sorted = (folder: ChangedFolder): ChangedFolder => ({
    ...folder,
    folders: folder.folders.map(sorted).sort((a, b) => byName(a.name, b.name)),
    files: [...folder.files].sort((a, b) =>
      byName(baseOf(a.rel), baseOf(b.rel)),
    ),
  });
  const tree = sorted(root);
  return {...tree, folders: tree.folders.map(compact)};
}

/** The rows a tree shows, with the folders the user closed shown shut and what they hold left out. */
export function treeRows(
  root: ChangedFolder,
  closed: ReadonlySet<string>,
): ChangedRow[] {
  const rows: ChangedRow[] = [];
  const walk = (folder: ChangedFolder, depth: number) => {
    for (const child of folder.folders) {
      const open = !closed.has(child.path);
      rows.push({kind: 'folder', folder: child, depth, open});
      if (open) {
        walk(child, depth + 1);
      }
    }
    for (const file of folder.files) {
      rows.push({kind: 'file', file, depth});
    }
  };
  walk(root, 0);
  return rows;
}
