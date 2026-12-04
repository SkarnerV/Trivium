# Quality gates

Use the Node version in `.nvmrc`. Run `npm run setup:dev` after installing dependencies, then `npm run hooks:doctor` to verify the Husky 9 installation.

The pre-commit hook runs `npm run quality:commit`. It checks out the complete Git index in a temporary directory, links the installed dependencies, runs the checks there and removes the snapshot. This includes partial staging and alternate indexes. Stage generated files and fixes together.

The gate checks dependency versions, shrink-only baselines, DTCG outputs and contrast, the CSS inventory and freeze, Stylelint, ESLint, Prettier, all five TypeScript layers, the compiled stylesheet and the UI and translation tests. Commits lint changed sources. An existing ESLint allowance cannot move to a newly edited line. Token, CSS and style registry changes also lint the renderer. Touching a legacy file requires formatting it. Use `npm run quality` for a full working-tree check, and `npm run test:gate` to exercise real commits in a disposable repository.

The pre-push hook also runs the complete unit suite and build. Windows and macOS CI compare against the pull request, push or merge queue base and run the full gate, tests and build. Release packaging runs the gate first. Configure both Quality jobs as required checks and require code owner review in GitHub branch protection.

Retire stale ESLint counts with `npx eslint . --prune-suppressions`. Format the updated suppression file with `npx prettier --write eslint-suppressions.json`. Remove paths from the formatting list when converting a file. Every baseline is shrink-only. Never bypass hooks with `--no-verify`, add disable directives, expand a debt list or weaken a rule to pass a gate.
