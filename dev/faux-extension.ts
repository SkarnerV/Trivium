// Development only: a scripted model so the UI can be exercised without a real provider.
// Loaded into every session when TRIVIUM_DEV_FAUX=1.
//
// Each app gets its own story, picked from the system prompt the app adds:
// - Code fixes a bug in src/reader.ts: investigate, ask where the test goes, fix and test, explain.
// - Research writes notes/electron-vs-tauri.md with a comparison and cited sources, then extends it.
// - Write tightens two paragraphs of docs/rpc-integration.md and adds one.
// - A prompt that mentions "subagent", in any app, delegates: one child, three in parallel, then one in
//   the background whose result arrives later as its own run.
// - A prompt that mentions "server", in Code, starts a small web server in the background, for the Services view.
// - A prompt that mentions "format", in Code, runs a command that rewrites a file and creates another, for the Changes view.
// - A prompt that mentions "slow", in Code, runs a command that outlasts the bash limit; "hang" sets a short timeout, which only shortens the wait.
// - A prompt that mentions "diagram", in any app, gets a reply with a Mermaid diagram.
// - A prompt that says "launch", "restart", "stop" or "status", in Code, calls the launch tool for the task named in
//   double quotes (API when none is), then repeats what it said.
// - "orchestrator", in Code, scouts, then fans out to two worktree writers and a reviewer (plan, waiting, failure,
//   patches, a kept worktree). "orchestrator eight" fans out to eight reviewers with a failure and a timeout;
//   "orchestrator queued" holds its children queued first; "orchestrator limit" cuts the fan-out short with a
//   usage limit; "orchestrator background" starts two background children: one reports back, one never does
//   and its status file goes away, so it stops counting as running.
// Every prompt replays the story from its first step.
import {
  createFauxCore,
  type FauxResponseFactory,
  fauxAssistantMessage,
  fauxText,
  fauxThinking,
  fauxToolCall,
} from '@earendil-works/pi-ai';
import {appendFileSync, existsSync, mkdirSync, readdirSync} from 'node:fs';
import {basename, dirname, join} from 'node:path';
import type {ExtensionAPI} from '@earendil-works/pi-coding-agent';
import {Type} from 'typebox';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';

const fixedReader = [
  'import { RpcClient } from "@earendil-works/pi-coding-agent";',
  'import { piCliPath } from "./paths";',
  '',
  '// RpcClient splits records on \\n only. readline also splits on U+2028 and U+2029.',
  'const client = new RpcClient({ cliPath: piCliPath });',
  'client.onEvent((event) => onRecord(event));',
  'await client.start();',
].join('\n');

const regressionTest = [
  'import assert from "node:assert/strict";',
  'import { test } from "node:test";',
  '',
  'test("a prompt with U+2028 stays one record", () => {',
  '\tconst record = JSON.stringify({ text: "line one\\u2028line two" });',
  '\tassert.equal(record.split("\\n").length, 1);',
  '});',
  '',
].join('\n');

const researchNote = [
  '# Electron vs Tauri for a pi desktop app',
  '',
  '**Recommendation:** Electron. Its main process is Node, so the pi SDK runs there directly [1], and a utility process can host it later if isolation matters [2].',
  '',
  '| | Electron | Tauri |',
  '| --- | --- | --- |',
  '| Runs pi | Main or utility process | Sidecar Node binary |',
  '| Talks to pi | SDK in process | RPC over stdio |',
  '| Download | Larger, ships Chromium | Small, uses the system webview |',
  '| Rendering | Same on every OS | Differs per webview |',
  '',
  'For one user on one machine the larger download costs little, and running pi without a second runtime removes a whole layer.',
  '',
  '## Sources',
  '',
  '1. [Electron process model](https://www.electronjs.org/docs/latest/tutorial/process-model)',
  '2. [Electron utility process](https://www.electronjs.org/docs/latest/api/utility-process)',
  '3. [Tauri sidecar binaries](https://v2.tauri.app/develop/sidecar/)',
  '',
].join('\n');

const securityNote = [
  '## Security',
  '',
  'Both sandbox the page. Electron needs `contextIsolation` and a narrow preload bridge [4]; Tauri limits commands per window through capabilities [5].',
  '',
  '4. [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security)',
  '5. [Tauri capabilities](https://v2.tauri.app/security/capabilities/)',
  '',
].join('\n');

/** The first lines of docs/rpc-integration.md that the Write story edits. The test setup writes the same file. */
const writeEdits = [
  {
    oldText:
      'You start Pi with the --mode rpc flag and then you can send it commands by writing JSON objects to its standard input, one per line, and it will answer you on standard output.',
    newText:
      'Start Pi with `pi --mode rpc`. Write one JSON command per line to stdin; Pi answers on stdout.',
  },
  {
    oldText: '## Reading events',
    newText:
      'To start a run, send `{"type": "prompt", "message": "..."}`.\n\n## Reading events',
  },
  {
    oldText:
      'Some line readers also split on U+2028, which breaks records that contain it.',
    newText:
      "Node's readline also splits on U+2028 and U+2029, which breaks records that contain them. Use pi's RpcClient, which splits on newlines only.",
  },
];

type Step = () => ReturnType<typeof fauxAssistantMessage>;

const RESEARCH: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxThinking(
          'Compare where pi runs and how the app talks to it, then write it up with sources.',
        ),
        fauxText("I'll write the comparison as a note."),
        fauxToolCall('write', {
          path: 'notes/electron-vs-tauri.md',
          content: researchNote,
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      [
        fauxText('Adding the security angle.'),
        // Research has no edit tool, so it rewrites the note.
        fauxToolCall('write', {
          path: 'notes/electron-vs-tauri.md',
          content: researchNote.replace(
            '## Sources',
            `${securityNote}\n## Sources`,
          ),
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        'The note is in `notes/electron-vs-tauri.md`: **Electron**, because pi runs in its Node main process without a second runtime. It cites five sources; the panel on the right lists them.',
      ),
    ),
];

const WRITE: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxThinking(
          'Tighten the wordy setup paragraph, fix the framing advice, and add how to start a run.',
        ),
        fauxToolCall('read', {path: 'docs/rpc-integration.md'}),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      [
        fauxText('Making three small edits.'),
        fauxToolCall('edit', {
          path: 'docs/rpc-integration.md',
          edits: writeEdits,
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        'Three changes are ready to review on the right: a shorter setup paragraph, how to start a run, and the line-splitting advice. Accept or reject each one.',
      ),
    ),
];

/** A scripted child: the tool calls it makes, one every `pace` ms, and what it answers. */
interface FauxChild {
  agent: string;
  task: string;
  label?: string;
  calls: [tool: string, args: string][];
  output: string;
  pace: number;
}

const SCOUT: FauxChild = {
  agent: 'scout',
  task: 'Map how sessions are created and refreshed in the auth flow. List entry points and risks.',
  calls: [
    ['grep', '"createSession" src'],
    ['read', 'src/auth/session.ts'],
    ['read', 'src/auth/refresh.ts'],
    ['grep', '"refreshTimer" src'],
    ['read', 'src/auth/logout.ts'],
    ['bash', 'git log --oneline -5 -- src/auth'],
    ['read', 'src/auth/store.ts'],
    ['read', 'test/auth.test.ts'],
  ],
  output: [
    'Sessions start in `createSession()` (src/auth/session.ts) and refresh in `scheduleRefresh()` (src/auth/refresh.ts).',
    '',
    '- **Entry points:** `login()`, `restoreSession()` on startup, and the 401 retry in `fetchWithAuth()`',
    '- **Risk:** the refresh timer is never cleared on logout, so a signed-out user can get a new token',
  ].join('\n'),
  pace: 700,
};

const REVIEWERS: FauxChild[] = [
  {
    agent: 'reviewer',
    label: 'correctness',
    task: 'Review the logout fix for correctness.',
    calls: [
      ['read', 'src/auth/logout.ts'],
      ['grep', '"refreshTimer" src'],
      ['read', 'src/auth/refresh.ts'],
      ['read', 'src/auth/store.ts'],
      ['grep', '"clearTimeout" src'],
    ],
    output:
      'No correctness problems. `logout()` now clears the timer before dropping the token.',
    pace: 900,
  },
  {
    agent: 'reviewer',
    label: 'tests',
    task: 'Check the logout fix is covered by tests.',
    calls: [
      ['read', 'test/auth.test.ts'],
      ['bash', 'npm test -- auth'],
      ['read', 'test/helpers.ts'],
      ['bash', 'npm test -- auth --coverage'],
    ],
    output: 'Covered: the new test fails without the fix and passes with it.',
    pace: 1300,
  },
  {
    agent: 'reviewer',
    label: 'cleanup',
    task: 'Look for leftover complexity in the change.',
    calls: [
      ['read', 'src/auth/logout.ts'],
      ['read', 'src/auth/refresh.ts'],
    ],
    output: '2 findings: an unused import, and `stopRefresh` could be inlined.',
    pace: 1100,
  },
];

const RESEARCHER: FauxChild = {
  agent: 'researcher',
  task: 'Compare Electron and Tauri cold-start times on macOS, with sources.',
  calls: [],
  output:
    'Electron cold-starts about 2.1× slower than Tauri on the test machine (420 ms vs 200 ms), mostly loading Chromium. Both are under half a second.',
  pace: 0,
};

const BACKGROUND_MS = 6000;
/** When the background child that never reports back loses its status file. */
const LOST_MS = 9000;

/**
 * A background run's folder as pi-subagents keeps it (a pi-subagents-* folder in the temp directory, then
 * async-subagent-runs/<id>/status.json), so the host reads the same evidence of life it reads for real runs.
 */
async function fauxRun(prefix: string) {
  const id = `${prefix}-${Date.now().toString(36)}`;
  const root = await mkdtemp(join(tmpdir(), 'pi-subagents-trivium-faux-'));
  const asyncDir = join(root, 'async-subagent-runs', id);
  await mkdir(asyncDir, {recursive: true});
  const status = (state: string) =>
    writeFile(
      join(asyncDir, 'status.json'),
      JSON.stringify({
        id,
        state,
        pid: process.pid,
        startedAt: Date.now(),
        lastUpdate: Date.now(),
      }),
    );
  await status('running');
  return {
    id,
    asyncDir,
    root,
    status,
    remove: () => rm(root, {recursive: true, force: true}),
  };
}

const LOST_WORKER: FauxChild = {
  agent: 'worker',
  task: 'Regenerate the API client in the background.',
  calls: [],
  output: '',
  pace: 0,
};

/** What a scripted tool call takes and gives back, close enough for the transcript to describe it. */
function fauxCall(
  tool: string,
  arg: string,
): {args: Record<string, string>; result: string} {
  if (tool === 'bash') {
    return {args: {command: arg}, result: 'ok'};
  }
  if (tool === 'grep') {
    return {
      args: {pattern: arg},
      result: 'src/auth/session.ts:12\nsrc/auth/refresh.ts:40',
    };
  }
  return {args: {path: arg}, result: `// ${arg}\nexport {};`};
}

/**
 * Writes a child's session where pi-subagents would, an entry at a time as the child works, so its session
 * can be opened from the thread while it runs.
 */
class FauxChildSession {
  readonly file: string;
  private parentId: string | null = null;
  private seq = 0;
  private written = 0;
  private ended = false;
  private readonly child: FauxChild;

  constructor(
    parentFile: string,
    runId: string,
    index: number,
    child: FauxChild,
    cwd: string,
  ) {
    this.child = child;
    this.file = join(
      dirname(parentFile),
      basename(parentFile, '.jsonl'),
      runId,
      `run-${index}`,
      'session.jsonl',
    );
    mkdirSync(dirname(this.file), {recursive: true});
    appendFileSync(
      this.file,
      `${JSON.stringify({type: 'session', version: 3, id: `faux-${runId}-${index}`, timestamp: new Date().toISOString(), cwd})}\n`,
    );
    this.append({
      role: 'user',
      content: [{type: 'text', text: child.task}],
      timestamp: Date.now(),
    });
  }

  private append(message: Record<string, unknown>): void {
    const id = `f${this.seq++}`;
    appendFileSync(
      this.file,
      `${JSON.stringify({type: 'message', id, parentId: this.parentId, timestamp: new Date().toISOString(), message})}\n`,
    );
    this.parentId = id;
  }

  private assistant(content: unknown[], stopReason: string): void {
    const usage = {
      input: 2400,
      output: 180,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 2580,
      cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0},
    };
    this.append({
      role: 'assistant',
      content,
      api: 'trivium-faux',
      provider: 'trivium-faux',
      model: 'scripted',
      usage,
      stopReason,
      timestamp: Date.now(),
    });
  }

  /** Writes the calls made so far, and the answer once the child is done. */
  advance(done: number, finished: boolean): void {
    while (this.written < done) {
      const [tool, arg] = this.child.calls[this.written];
      const {args, result} = fauxCall(tool, arg);
      const id = `call-${this.written}`;
      const say =
        this.written === 0
          ? [{type: 'text', text: "I'll start by looking at where this lives."}]
          : [];
      this.assistant(
        [...say, {type: 'toolCall', id, name: tool, arguments: args}],
        'toolUse',
      );
      this.append({
        role: 'toolResult',
        toolCallId: id,
        toolName: tool,
        content: [{type: 'text', text: result}],
        isError: false,
        timestamp: Date.now(),
      });
      this.written++;
    }
    if (finished && !this.ended) {
      this.ended = true;
      this.assistant([{type: 'text', text: this.child.output}], 'stop');
    }
  }
}

/** The details pi-subagents streams while its children work, shaped closely enough for Trivium to read. */
function fauxDetails(
  children: FauxChild[],
  elapsed: number,
  mode: string,
  runId?: string,
  sessions: (FauxChildSession | undefined)[] = [],
) {
  const views = children.map((child, index) => {
    const done = Math.min(child.calls.length, Math.floor(elapsed / child.pace));
    const finished = elapsed >= child.pace * (child.calls.length + 1);
    const current = finished ? undefined : child.calls[done];
    const durationMs = finished
      ? child.pace * (child.calls.length + 1)
      : elapsed;
    sessions[index]?.advance(done, finished);
    return {
      result: {
        index,
        agent: child.agent,
        task: child.task,
        workflowKey: child.label,
        exitCode: finished ? 0 : -1,
        model: 'scripted',
        context: 'fresh',
        usage: {
          input: 2400 * (done + 1),
          output: 180 * (done + 1),
          cacheRead: 0,
          cacheWrite: 0,
          cost: 0,
          turns: done + 1,
        },
        finalOutput: finished ? child.output : '',
        ...(finished && sessions[index]
          ? {sessionFile: sessions[index].file}
          : {}),
      },
      progress: {
        index,
        agent: child.agent,
        task: child.task,
        status: finished ? 'completed' : 'running',
        currentTool: current?.[0],
        currentToolArgs: current?.[1],
        recentTools: child.calls
          .slice(0, done)
          .map(([tool, args]) => ({tool, args, endMs: 0})),
        recentOutput: [],
        toolCount: done,
        tokens: 2580 * (done + 1),
        durationMs,
      },
      finished,
    };
  });
  return {
    finished: views.every(view => view.finished),
    details: {
      mode,
      runId,
      results: views.map(view => ({...view.result, progress: view.progress})),
      progress: views.map(view => view.progress),
    },
  };
}

/** Delegates three times: one child, three reviewers at once, then one in the background. */
const SUBAGENT_STORY: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxThinking(
          'Before touching auth, get a map of how sessions are made and refreshed.',
        ),
        fauxText("I'll have scout map the auth flow first."),
        fauxToolCall('subagent', {
          agent: SCOUT.agent,
          task: SCOUT.task,
          async: false,
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      [
        fauxText('Now three reviewers in parallel on the logout fix.'),
        fauxToolCall('subagent', {workflow: true, async: false}),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      [
        fauxText(
          'While that settles, a researcher can look into startup times in the background.',
        ),
        fauxToolCall('subagent', {
          agent: RESEARCHER.agent,
          task: RESEARCHER.task,
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        "Logout now clears the refresh timer, so a signed-out user can't get a new token. The three reviewers found no correctness problems and two small cleanups. The researcher is still running and will report back.",
      ),
    ),
];

const WRITERS: FauxChild[] = [
  {
    agent: 'worker',
    label: 'api',
    task: 'Add the refresh endpoint and tests in src/api/refresh.ts.',
    calls: [
      ['read', 'src/api/refresh.ts'],
      ['edit', 'src/api/refresh.ts'],
      ['write', 'test/refresh.test.ts'],
    ],
    output: 'Refresh endpoint and tests added.',
    pace: 1100,
  },
  {
    agent: 'worker',
    label: 'web',
    task: 'Add an expired-session banner in src/web/banner.tsx. Ask the main agent about sign-in behavior.',
    calls: [
      ['read', 'src/web/banner.tsx'],
      ['contact_supervisor', 'Should the banner appear on the sign-in page?'],
      ['edit', 'src/web/banner.tsx'],
      ['write', 'test/banner.test.ts'],
    ],
    output:
      'Banner added. The worktree was kept because its patch could not be captured.',
    pace: 2000,
  },
  {...REVIEWERS[1], label: 'tests', pace: 900},
];

/** Two background children: the researcher reports back; the worker's run ends without a notice reaching here. */
const BACKGROUND_STORY: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxText(
          'Two things can run in the background while we talk: the startup comparison and the client regeneration.',
        ),
        fauxToolCall('subagent', {
          agent: RESEARCHER.agent,
          task: RESEARCHER.task,
        }),
        fauxToolCall('subagent', {
          agent: LOST_WORKER.agent,
          task: LOST_WORKER.task,
          async: true,
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        "Both are running in the background. The researcher will report back; watch the worker's row once its run goes away.",
      ),
    ),
];

/** The fan-out is cut short by a usage limit: the run ends with the provider's error. */
const LIMIT_REPLY: Step = () =>
  fauxAssistantMessage([], {
    stopReason: 'error',
    errorMessage:
      "usage_limit_reached: You've hit your ChatGPT usage limit. Try again later.",
  });

function orchestratorStory(scenario: string): Step[] {
  if (/background/i.test(scenario)) {
    return BACKGROUND_STORY;
  }
  return [
    SUBAGENT_STORY[0],
    () =>
      fauxAssistantMessage(
        [
          fauxText(
            "The scout found separate API and web files. I'll give each writer its own worktree and have a reviewer check the tests.",
          ),
          fauxToolCall('subagent', {
            workflow: true,
            async: false,
            options: {
              scenario,
              globalConcurrencyLimit: 4,
              preflight: {
                version: 1,
                coverage: 'complete',
                lanes: scenario.includes('eight')
                  ? Array.from({length: 8}, (_, index) => ({
                      key: `review-${index + 1}`,
                      mode: 'review',
                    }))
                  : [
                      {
                        key: 'api',
                        mode: 'mutation',
                        claims: ['src/api/refresh.ts', 'test/refresh.test.ts'],
                      },
                      {
                        key: 'web',
                        mode: 'mutation',
                        claims: ['src/web/banner.tsx', 'test/banner.test.ts'],
                      },
                      {key: 'tests', mode: 'review'},
                    ],
              },
            },
          }),
        ],
        {stopReason: 'toolUse'},
      ),
    /limit/i.test(scenario)
      ? LIMIT_REPLY
      : () =>
          fauxAssistantMessage(
            fauxText(
              'The fan-out finished. Open any agent to read its session. One review failed, and the web worktree was kept for inspection. No patches were applied by this scripted demonstration.',
            ),
          ),
  ];
}

/**
 * Real artifact files, where the package keeps them, and the receipt a real workflow call ends with, so the same
 * manifest validation and patch IPC run as for the package. No git writes.
 *
 * As pi-subagents 0.82.1 reports a workflow (captured from a real run, scripts/real): each writer is a background run
 * of its own, whose manifest is in its run folder. The receipt has no `parallelHandoff` and names no manifest. It
 * gives each child's run id, its files in the artifacts folder (`results[].artifactPaths`), and, in the call's
 * mission, its run folder.
 */
async function orchestratorFanout(
  id: string,
  scenario: string,
  signal: AbortSignal | undefined,
  update: ((value: any) => void) | undefined,
  parentFile?: string,
  cwd = process.cwd(),
) {
  const eight = scenario.includes('eight');
  const queued = scenario.includes('queued');
  const limited = scenario.includes('limit');
  const children = eight
    ? Array.from({length: 8}, (_, index) => ({
        ...REVIEWERS[index % REVIEWERS.length],
        label: `review-${index + 1}`,
        pace: 900 + index * 150,
      }))
    : WRITERS;
  const lanes = children.map((child, index) => ({
    key: child.label!,
    mode: !eight && index < 2 ? 'mutation' : 'review',
    claims:
      !eight && index < 2
        ? [index === 0 ? 'src/api/refresh.ts' : 'src/web/banner.tsx']
        : [],
  }));
  // Where pi-subagents keeps temporary runs, so the host accepts it as the extension's own (extension-paths.ts).
  const dir = await mkdtemp(join(tmpdir(), 'pi-subagents-trivium-faux-'));
  // Each child is a run of its own, whose session sits in that run's first folder.
  const childRuns = children.map(
    (_, index) => `faux-run-${index}-${Date.now().toString(36)}`,
  );
  const runDirs = childRuns.map(run => join(dir, 'async-subagent-runs', run));
  const artifacts = join(dir, 'artifacts');
  const manifests: {path: string; value: object}[] = [];
  for (const [index, child] of children.entries()) {
    if (eight || index > 1) {
      continue;
    }
    const file = index === 0 ? 'src/api/refresh.ts' : 'src/web/banner.tsx';
    const runDir = runDirs[index];
    const branch = `pi-subagents/${child.label}-faux-s0-t0`;
    const worktree = join(dir, `kept-${child.label}`);
    await mkdir(join(runDir, 'worktree-diffs', 'step-0'), {recursive: true});
    await writeFile(
      join(runDir, 'status.json'),
      JSON.stringify({
        runId: childRuns[index],
        mode: 'single',
        state: 'running',
        pid: process.pid,
        startedAt: Date.now(),
        lastUpdate: Date.now(),
        steps: [
          {
            agent: child.agent,
            status: 'running',
            worktreePath: worktree,
            branch,
          },
        ],
      }),
    );
    const path = join(
      runDir,
      'worktree-diffs',
      'step-0',
      `task-0-${child.agent}.patch`,
    );
    const text = `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1,2 @@\n-export const ready = false;\n+export const ready = true;\n+// Added by the scripted writer.\ndiff --git a/test/${child.label}.test.ts b/test/${child.label}.test.ts\nnew file mode 100644\n--- /dev/null\n+++ b/test/${child.label}.test.ts\n@@ -0,0 +1 @@\n+// Regression coverage.\n`;
    await writeFile(path, index === 1 ? '' : text);
    const patch = {
      path,
      branch,
      changed: true,
      diffStat: '',
      filesChanged: 2,
      insertions: 3,
      deletions: 1,
      ...(index === 1
        ? {error: 'Scripted patch capture failed; worktree preserved.'}
        : {}),
    };
    const kept =
      index === 1
        ? {
            worktreeRemoved: false,
            branchRemoved: false,
            preserved: true,
            reason: 'changes were not captured',
          }
        : {worktreeRemoved: true, branchRemoved: true, preserved: false};
    const group = {stepIndex: 0, baseCommit: 'faux', repoRoot: process.cwd()};
    const manifest = {
      version: 1,
      runId: childRuns[index],
      mode: 'single',
      source: 'async',
      cwd: process.cwd(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    // Set up first with its worktree alone, then written again with its patch when the child ends.
    const pending = {
      ...group,
      children: [],
      laneBindings: [
        {
          index: 0,
          taskIndex: 0,
          workflowKey: child.label,
          runId: childRuns[index],
        },
      ],
      cleanup: {
        state: 'partial',
        pruned: false,
        tasks: [
          {
            index: 0,
            path: worktree,
            branch,
            worktreeRemoved: false,
            branchRemoved: false,
            preserved: true,
            reason: 'cleanup pending durable handoff capture',
          },
        ],
      },
    };
    const manifestPath = join(runDir, 'handoff.json');
    await writeFile(
      manifestPath,
      JSON.stringify({...manifest, groups: [pending]}),
    );
    manifests.push({
      path: manifestPath,
      value: {
        ...manifest,
        groups: [
          {
            ...group,
            children: [
              {
                index: 0,
                taskIndex: 0,
                agent: child.agent,
                workflowKey: child.label,
                runId: childRuns[index],
                status: 'completed',
                summary: child.output,
                patch,
              },
            ],
            cleanup: {
              state: index === 1 ? 'partial' : 'complete',
              pruned: true,
              tasks: [{index: 0, path: worktree, branch, ...kept}],
            },
          },
        ],
      },
    });
  }
  const sessions = parentFile
    ? children.map(
        (child, index) =>
          new FauxChildSession(parentFile, childRuns[index], 0, child, cwd),
      )
    : [];
  const started = Date.now();
  for (;;) {
    if (signal?.aborted) {
      throw new Error('Stopped');
    }
    const elapsed = Date.now() - started;
    const {finished, details} = fauxDetails(
      children,
      Math.max(0, elapsed - 1800),
      'workflow',
      undefined,
      elapsed < 1800 ? [] : sessions,
    );
    const results = details.results.map((result, index) => ({
      ...result,
      index: 0,
      runId: childRuns[index],
      artifactPaths: {
        inputPath: join(
          artifacts,
          `${childRuns[index]}_${children[index].agent}_input.md`,
        ),
        outputPath: join(
          artifacts,
          `${childRuns[index]}_${children[index].agent}_output.md`,
        ),
      },
      ...(finished && (eight ? index === 6 : index === 2)
        ? {
            exitCode: 1,
            error: 'Scripted review failed: missing expired-token coverage.',
          }
        : {}),
      ...(finished && eight && index === 7
        ? {timedOut: true, exitCode: 1, error: 'Scripted timeout'}
        : {}),
    }));
    const snapshot = {
      ...details,
      runId: id,
      results,
      preflight: {version: 1, coverage: 'complete', lanes},
      workflowGraph: {
        phases: [{title: eight ? 'Reviewing' : 'Implementing', nodeIds: []}],
      },
      workflowChildren: {
        version: 1,
        workflowRunId: id,
        parentToolCallId: id,
        inventoryComplete: true,
        workflowState: finished
          ? 'completed'
          : queued && elapsed < 1800
            ? 'queued'
            : 'running',
        children: children.map((child, index) => {
          const progress = details.progress[index];
          return {
            childId: child.label,
            runId: childRuns[index],
            agent: child.agent,
            model: 'scripted',
            state:
              elapsed < 1800
                ? 'pending'
                : finished
                  ? results[index].exitCode
                    ? 'failed'
                    : 'completed'
                  : progress.status,
            activity: {
              currentTool: progress.currentTool,
              toolCount: progress.toolCount,
              tokens: progress.tokens,
              durationMs: progress.durationMs,
            },
          };
        }),
      },
      mission: {
        workflowChildren: children.map((child, index) => ({
          workflowRunId: id,
          key: child.label,
          runId: childRuns[index],
          agent: child.agent,
          status: finished ? 'completed' : 'running',
          artifactPaths: [runDirs[index]],
        })),
      },
    };
    // A usage limit cuts the fan-out short once one child has finished: the others stop where they are.
    if (
      limited &&
      !finished &&
      details.progress.some(progress => progress.status === 'completed')
    ) {
      return {
        content: [
          {
            type: 'text' as const,
            text: "usage_limit_reached: You've hit your ChatGPT usage limit.",
          },
        ],
        details: snapshot,
        isError: true,
      };
    }
    const content = [
      {
        type: 'text' as const,
        text: finished ? 'Scripted fan-out finished.' : '(running...)',
      },
    ];
    if (finished) {
      for (const {path, value} of manifests) {
        await writeFile(path, JSON.stringify(value));
      }
      return {content, details: snapshot};
    }
    update?.({content, details: snapshot});
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}

/** A page server on port 4173 that the command leaves running, as `npm run dev &` would. */
const SERVER = `node -e "require('http').createServer((q, s) => { s.setHeader('content-type', 'text/html'); s.end('<h1>Hello from a service</h1>'); }).listen(4173, () => console.log('Ready on http://localhost:4173/'))" &
sleep 1`;

const SERVER_STORY: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxText("I'll start the preview server in the background."),
        fauxToolCall('bash', {command: SERVER}),
      ],
      {
        stopReason: 'toolUse',
      },
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        "The server is running on http://localhost:4173/. Stop it from the Services view when you're done.",
      ),
    ),
];

/** A reply with a Mermaid diagram between two paragraphs, for the drawn diagram in the thread. */
const DIAGRAM_REPLY: Step = () =>
  fauxAssistantMessage(
    fauxText(
      [
        'The renderer never talks to pi directly. Everything goes through the preload bridge:',
        '',
        '```mermaid',
        'flowchart LR',
        '    UI["Renderer<br/>React thread"] -->|"window.trivium"| Bridge["Preload bridge"]',
        '    Bridge -->|"IPC"| Host["Main process<br/>session host"]',
        '    Host --> Pi["pi SDK<br/>agent loop"]',
        '    Pi -->|"events"| Host',
        '```',
        '',
        'So a new capability is a method on the bridge plus a handler in the host.',
      ].join('\n'),
    ),
  );

const NOTICE_REPLY: Step = () =>
  fauxAssistantMessage(
    fauxText(
      "The researcher is back: Electron starts about **2.1× slower** than Tauri here (420 ms vs 200 ms), but both stay under half a second, so it isn't a reason to switch.",
    ),
  );

const SLOW_STORY: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxText('Running the test suite.'),
        fauxToolCall('bash', {
          command: 'echo starting; sleep 14; echo all 42 tests passed',
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        "The tests are still running in the background. I'll report when they end.",
      ),
    ),
];

/** A command that rewrites one file and leaves another, as a formatter or a code generator would, for the Changes view. */
const FORMAT_STORY: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxText('Running the formatter.'),
        fauxToolCall('bash', {
          command:
            "sed -i 's/const /let /' src/reader.ts && printf 'Formatted src/reader.ts\\n' > format.log",
        }),
      ],
      {stopReason: 'toolUse'},
    ),
  () =>
    fauxAssistantMessage(
      fauxText(
        'Formatted `src/reader.ts` and wrote `format.log`. Both are under This session in Changes, where you can revert either.',
      ),
    ),
];

const HANG_STORY: Step[] = [
  () =>
    fauxAssistantMessage(
      [
        fauxText('Waiting a second for it.'),
        fauxToolCall('bash', {command: 'sleep 30', timeout: 1}),
      ],
      {stopReason: 'toolUse'},
    ),
  () => fauxAssistantMessage(fauxText("It's still going in the background.")),
];

function textOf(message: unknown): string {
  return JSON.stringify(message);
}

export default function (pi: ExtensionAPI) {
  const core = createFauxCore({
    provider: 'trivium-faux',
    api: 'trivium-faux',
    models: [
      {
        id: 'scripted',
        name: 'Scripted',
        reasoning: true,
        contextWindow: 200_000,
        maxTokens: 8000,
      },
    ],
    tokensPerSecond: 80,
  });
  const script = [
    () =>
      fauxAssistantMessage(
        [
          fauxThinking(
            'The parse error only happens with pasted text, so look at how records are framed.',
          ),
          fauxText('Let me check how the reader splits records.'),
          fauxToolCall('read', {path: 'src/reader.ts'}),
          fauxToolCall('bash', {command: 'grep -rn readline src'}),
        ],
        {stopReason: 'toolUse'},
      ),
    () =>
      fauxAssistantMessage(
        [
          fauxToolCall('ask_user', {
            question: 'Where should the regression test live?',
            options: [
              'test/reader.test.ts (new file)',
              'Add it to an existing test',
              'Skip the test',
            ],
          }),
        ],
        {stopReason: 'toolUse'},
      ),
    () =>
      fauxAssistantMessage(
        [
          fauxToolCall('edit', {
            path: 'src/reader.ts',
            edits: [
              {
                oldText:
                  'import { createInterface } from "node:readline";\nimport { spawn } from "node:child_process";\nimport { piCliPath } from "./paths";\n\nconst child = spawn("node", [piCliPath, "--mode", "rpc"]);\nconst lines = createInterface({ input: child.stdout });\nlines.on("line", (line) => onRecord(JSON.parse(line)));',
                newText: fixedReader,
              },
            ],
          }),
          fauxToolCall('write', {
            path: 'test/reader.test.ts',
            content: regressionTest,
          }),
          fauxToolCall('bash', {command: 'node --test test/reader.test.ts'}),
        ],
        {stopReason: 'toolUse'},
      ),
    () =>
      fauxAssistantMessage(
        fauxText(
          [
            "Found it. The reader used Node's `readline`, which also breaks lines at **U+2028** and **U+2029**. Text pasted from a PDF often contains those separators, so one JSON record was split into two invalid lines.",
            '',
            "- Switched to pi's `RpcClient`, which splits records on `\\n` only",
            '- Added `test/reader.test.ts`, which keeps a record with U+2028 in one piece',
            '',
            'The test passes. Review the diff on the right, then keep or revert it.',
          ].join('\n'),
        ),
      ),
  ];
  const scripts: Record<string, Step[]> = {
    code: script,
    research: RESEARCH,
    write: WRITE,
  };
  // The step is the number of assistant turns since the user's last message, so every prompt
  // replays its app's story from the start.
  const respond: FauxResponseFactory = context => {
    const system = context.messages
      .filter(m => (m.role as string) === 'system')
      .map(textOf)
      .join('\n');
    const app = system.includes('research assistant')
      ? 'research'
      : system.includes('writing assistant')
        ? 'write'
        : 'code';
    const lastUser = context.messages.findLastIndex(m => m.role === 'user');
    const step = context.messages
      .slice(lastUser + 1)
      .filter(m => m.role === 'assistant').length;
    // pi hands a custom message to the model as a user message.
    const prompt = textOf(context.messages[lastUser]?.content);
    if (prompt.includes('Background task completed')) {
      return NOTICE_REPLY();
    }
    const ended = /Background command [^"\\]*/.exec(prompt)?.[0];
    if (ended) {
      return fauxAssistantMessage(fauxText(`Done. ${ended}`));
    }
    if (/diagram/i.test(prompt)) {
      return DIAGRAM_REPLY();
    }
    // "launch", "restart" or "stop" the app, in Code: the launch tool, then what it said.
    const launching =
      app === 'code' &&
      /\b(launch|restart|stop|status)\b/i.exec(prompt)?.[1]?.toLowerCase();
    if (launching) {
      const action = launching === 'launch' ? 'start' : launching;
      // The prompt is the message as JSON, so the quotes around the task's name come escaped.
      const task = /\\"([^"\\]+)\\"/.exec(prompt)?.[1] ?? 'API';
      if (step === 0) {
        return fauxAssistantMessage(
          [
            fauxText(
              `I'll ${launching} ${action === 'status' ? 'check' : task}.`,
            ),
            fauxToolCall(
              'launch',
              action === 'status' ? {action} : {action, task},
            ),
          ],
          {
            stopReason: 'toolUse',
          },
        );
      }
      const result = context.messages.findLast(m => m.role === 'toolResult');
      const parts = (result?.content ?? []) as {type: string; text?: string}[];
      return fauxAssistantMessage(
        fauxText(
          `Launch said:\n\n${parts.map(part => part.text ?? '').join('\n')}`,
        ),
      );
    }
    const coded =
      app === 'code' &&
      (/server/i.test(prompt)
        ? SERVER_STORY
        : /slow/i.test(prompt)
          ? SLOW_STORY
          : /hang/i.test(prompt)
            ? HANG_STORY
            : /format/i.test(prompt)
              ? FORMAT_STORY
              : undefined);
    const story =
      app === 'code' && /orchestrat/i.test(prompt)
        ? orchestratorStory(prompt)
        : /subagent/i.test(prompt)
          ? SUBAGENT_STORY
          : coded || scripts[app];
    return story[Math.min(step, story.length - 1)]();
  };
  core.setResponses(Array.from({length: 200}, () => respond));

  pi.registerProvider('trivium-faux', {
    name: 'Trivium dev',
    baseUrl: 'http://localhost',
    apiKey: 'faux',
    api: 'trivium-faux',
    models: [
      {
        id: 'scripted',
        name: 'Scripted',
        reasoning: true,
        input: ['text'],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0},
        contextWindow: 200_000,
        maxTokens: 8000,
      },
    ],
    streamSimple: (model, context, options) =>
      core.streamSimple(model, context, options),
  });

  pi.registerTool({
    name: 'ask_user',
    label: 'Ask user',
    description: 'Ask the user to pick one option.',
    parameters: Type.Object({
      question: Type.String(),
      options: Type.Array(Type.String()),
    }),
    execute: async (_id, params, signal, _update, ctx) => {
      const choice = await ctx.ui.select(params.question, params.options, {
        signal,
      });
      return {
        content: [
          {
            type: 'text',
            text: choice
              ? `User chose: ${choice}`
              : 'User dismissed the question',
          },
        ],
        details: {},
      };
    },
  });

  pi.registerTool({
    name: 'subagent',
    label: 'Subagent',
    description: 'Delegate a task to a child agent.',
    parameters: Type.Object({
      agent: Type.Optional(Type.String()),
      task: Type.Optional(Type.String()),
      workflow: Type.Optional(Type.Boolean()),
      async: Type.Optional(Type.Boolean()),
      options: Type.Optional(
        Type.Object({
          scenario: Type.Optional(Type.String()),
          globalConcurrencyLimit: Type.Optional(Type.Number()),
          preflight: Type.Optional(Type.Any()),
        }),
      ),
    }),
    execute: async (_id, params, signal, update, ctx) => {
      if (params.workflow && params.options?.scenario) {
        return orchestratorFanout(
          _id,
          params.options.scenario,
          signal,
          update,
          ctx?.sessionManager?.getSessionFile(),
          ctx?.cwd,
        );
      }
      // Tests call the tool without a session; then no child sessions are written.
      const parentFile = ctx?.sessionManager?.getSessionFile();
      const runId = `faux${Date.now().toString(36)}`;
      if (params.agent === RESEARCHER.agent) {
        const run = await fauxRun('faux-researcher');
        // Its session sits under the run's id, where the launch step's details point.
        const session = parentFile
          ? new FauxChildSession(
              parentFile,
              run.id,
              0,
              RESEARCHER,
              ctx?.cwd ?? process.cwd(),
            )
          : undefined;
        // As pi-subagents' runner does, it watches its folder for a stop request (control/stop-requests).
        const requests = join(run.asyncDir, 'control', 'stop-requests');
        const watch = setInterval(() => {
          if (
            existsSync(requests) &&
            readdirSync(requests).some(name => name.endsWith('.json'))
          ) {
            void stop();
          }
        }, 250);
        watch.unref?.();
        const stop = async () => {
          clearInterval(watch);
          clearTimeout(timer);
          await run.status('stopped');
          pi.sendMessage(
            {
              customType: 'subagent-notify',
              content: `Background task stopped: **${RESEARCHER.agent}**\n\nStopped before it finished.\n\nSession file: ${session?.file ?? '/tmp/faux-researcher.jsonl'}`,
              display: false,
              details: {
                runs: [
                  {
                    runId: run.id,
                    asyncDir: run.asyncDir,
                    agent: RESEARCHER.agent,
                    status: 'stopped',
                    durationMs: Date.now() - started,
                  },
                ],
              },
            },
            {triggerTurn: false},
          );
        };
        const started = Date.now();
        const timer = setTimeout(async () => {
          clearInterval(watch);
          session?.advance(0, true);
          await run.status('complete');
          pi.sendMessage(
            {
              customType: 'subagent-notify',
              content: `Background task completed: **${RESEARCHER.agent}**\n\n${RESEARCHER.output}\n\nSession file: ${session?.file ?? '/tmp/faux-researcher.jsonl'}\n\nParent action: Report the result.`,
              display: false,
              details: {
                runs: [
                  {
                    runId: run.id,
                    asyncDir: run.asyncDir,
                    agent: RESEARCHER.agent,
                    status: 'completed',
                    durationMs: BACKGROUND_MS,
                  },
                ],
              },
            },
            {triggerTurn: true},
          );
        }, BACKGROUND_MS).unref?.();
        return {
          content: [
            {
              type: 'text',
              text: `Started ${RESEARCHER.agent} in the background.`,
            },
          ],
          details: {
            mode: 'single',
            runId: run.id,
            asyncId: run.id,
            asyncDir: run.asyncDir,
            background: true,
            results: [],
          },
        };
      }
      if (params.agent === LOST_WORKER.agent && params.async) {
        // No notice ever comes; the run's folder goes away as a killed or cleaned-up run's would.
        const run = await fauxRun('faux-lost-worker');
        setTimeout(() => void run.remove(), LOST_MS).unref?.();
        return {
          content: [{type: 'text', text: 'Started worker in the background.'}],
          details: {
            mode: 'single',
            runId: run.id,
            asyncId: run.id,
            asyncDir: run.asyncDir,
            background: true,
            results: [],
          },
        };
      }
      const children = params.workflow ? REVIEWERS : [SCOUT];
      const mode = params.workflow ? 'workflow' : 'single';
      const started = Date.now();
      const sessions = parentFile
        ? children.map(
            (child, index) =>
              new FauxChildSession(
                parentFile,
                runId,
                index,
                child,
                ctx?.cwd ?? process.cwd(),
              ),
          )
        : [];
      for (;;) {
        if (signal?.aborted) {
          throw new Error('Stopped');
        }
        const {finished, details} = fauxDetails(
          children,
          Date.now() - started,
          mode,
          runId,
          sessions,
        );
        const text = details.results
          .map(result => result.finalOutput)
          .filter(Boolean)
          .join('\n\n');
        if (finished) {
          return {content: [{type: 'text', text}], details};
        }
        update?.({
          content: [{type: 'text', text: text || '(running...)'}],
          details,
        });
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    },
  });
}
