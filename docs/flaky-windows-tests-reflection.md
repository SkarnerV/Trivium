# Two flaky Windows tests blocked the v0.20.0 push (reflection)

## What happened?

Releasing v0.20.0 needed a docs-and-version commit pushed to `main` and a `v0.20.0` tag. The pre-push hook runs the whole unit suite, and it failed three pushes in a row on a test the release didn't touch. The tag had already gone out, so the release workflow published v0.20.0 from a commit `main` on GitHub didn't have yet. Once that test was fixed, a second one, in the updater tests, turned out to fail now and then as well.

## How we found the problem

### Phase 1: Is the release commit to blame?

The failing test was `a command the user stops says so, and doesn't start a run` (`scripts/long-commands.test.ts`), with:

```
TypeError: undefined is not iterable (cannot read property Symbol(Symbol.iterator))
    at file:///C:/codebase/Trivium/scripts/long-commands.test.ts:337:27
```

An `Error: AttachConsole failed` from node-pty's `conpty_console_list_agent.js` showed up beside it, which turned out to be noise.

**Evidence:** the commit changed only `CHANGELOG.md`, `docs/releases/v0.20.0.md`, `package.json` and `package-lock.json`. Run by itself, the test passed 3 out of 3 times. In the full suite (`npm test`) it failed in 1 of 2 runs, and in all three pre-push runs. So it was a timing flake that showed up under parallel load.

### Phase 2: Why the service list was empty

Line 337 is `const [service] = tracker.list().s!;`, so the tracker had no service for session `s`. The test sets `backgroundAfterMs: 200` and runs `echo id=$TRIVIUM_COMMAND_ID; sleep 1`. Its fake process probe reports a row only after `onData` has seen the `id=` line.

**Evidence:** nothing made the test wait for that line. `exec` returns as soon as the command moves to the background, after 200 ms. Under load, bash on Windows can take longer than that to start. Then `refresh()` scans before the id is printed, finds no rows and records no service. The other tests in the file don't depend on output arriving before the 200 ms mark, which is why only this one failed.

### Phase 3: The second flake, which never reproduced on demand

`the Windows install script runs, and keeps running after Trivium exits…` (`scripts/updater.test.ts`) failed once in four full-suite runs, after 4112 ms. Six more full runs all passed, so I worked from the timing instead.

**Evidence:** the test's 10 s polling loop hadn't run out, so the failure came from something that throws. The PowerShell script wrote `started` to `ran.txt`, slept 2 s, then appended `outlived Trivium`. The test called `readFileSync` on that same file every 100 ms. About 4 s is when the append happens once Node and PowerShell start up under load. A standalone probe (PowerShell appending 300 lines while Node read in a tight loop) confirmed it fails both ways:

```
{ reads: 377, errors: { EBUSY: 2857 }, ... }
Add-Content : Stream was not readable.
```

Node's reads fail while PowerShell writes, which ends the test at once and fits the 4.1 s. PowerShell's writes fail while Node reads, which would make the test wait the full 10 s and fail there instead.

## What we changed

### The release

- **v0.20.0:** a minor version bump, with `CHANGELOG.md` and `docs/releases/v0.20.0.md` written in the format of the 0.19.0 release.

### The tests

- **`long-commands.test.ts`:** the test waits on a promise that resolves when `onData` sees the id, then calls `refresh()`.
- **`updater.test.ts`:** the script creates two empty files, `started` and later `outlived`, with `New-Item`. The test only checks that they exist and never opens them.
- **`updater.test.ts`:** the script's byte-order mark is written as `\uFEFF` instead of a literal invisible character, which the lint gate flags once the line is touched. PowerShell 5.1 still needs the mark to read the non-ASCII folder name.
- **`eslint-suppressions.json`:** I removed the two entries the fixes made stale: the long-commands `curly` entry (count 1) and the updater `no-irregular-whitespace` entry (count 1). The baseline shrank; nothing was added to it.

## Why did this happen?

1. **A fixed delay stood in for "the command has started":** the long-commands test assumed the shell would print within 200 ms. That holds on an idle machine. With the suite running test files in parallel, bash on Windows doesn't always start that fast.
2. **Two processes shared one file:** on Windows, opening a file can fail when another process holds it open with incompatible sharing. Node and PowerShell 5.1's `Add-Content` turned out to block each other in both directions. Code that only runs on POSIX never meets this.
3. **Pre-push is where these show up:** the suite runs fully parallel on a developer machine that's also doing other work. The Quality run in CI for the previous commit was green, so neither test was failing there.

## My own mistakes

- **I pushed the tag before `main` was safely pushed.** I chained `git push origin main 2>&1 | tail -5 && git push origin v0.20.0`. The pipe into `tail` made the chain see `tail`'s exit code 0 instead of the hook's failure, so the tag went out anyway. The release workflow then published v0.20.0 from a commit that wasn't on `main` until the first test fix landed. Fix next time: push `main` first and check its exit status before pushing the tag (or use `set -o pipefail`).
- **I retried the push once before reading the test.** The second attempt failed the same way, which cost one full pre-push run (several minutes).
- **I didn't run the lint gate before committing.** Three commit attempts failed on lint, all predictable: a stale `curly` suppression, a new `curly` violation over the file's recorded count, and the BOM on a line I had touched. Running `npx eslint <file>` before `git commit` would have caught all three.

## Takeaways

- **Wait for the thing you're testing, not for time to pass.** When a test needs some output before it acts, have it wait on a promise that the output resolves, not on a timeout that's usually long enough.
- **On Windows, don't have a test read a file another process is writing.** Use separate files that are created whole, and check that they exist, or make retrying a failed read part of the polling.
- **When a flake won't reproduce, reason from when it failed.** The 4.1 s duration, compared with the script's 2 s sleep and the 10 s loop, pointed straight at a read error, and a 20-line probe confirmed it in one run.
- **Fixing a line can make suppressions stale.** This repo's lint gate counts violations per file. Removing one leaves an unused suppression, and the gate rejects that too, so update `eslint-suppressions.json` in the same commit.
- **In a release, publishing goes last.** Pushing the tag triggers the release workflow, so it should happen only after everything it depends on has landed.
