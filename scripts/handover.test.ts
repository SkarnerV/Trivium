import assert from 'node:assert/strict';
import test from 'node:test';
import type {AgentMessage} from '@earendil-works/pi-agent-core';
import {
  HANDOVER_TOKENS,
  itemsOf,
  recordFor,
  selected,
} from '../src/main/handover.ts';

/** What of a conversation another agent is given, and what the thread is told of that. The switch itself is in host-agents.test.ts. */

const usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0},
};
const user = (text: string): AgentMessage => ({
  role: 'user',
  content: [{type: 'text', text}],
  timestamp: 1,
});
let calls = 0;
type Part = (AgentMessage & {role: 'assistant'})['content'][number];
/** A reply by pi, or by another agent. */
const reply = (content: Part[], agent?: string): AgentMessage => ({
  role: 'assistant',
  content,
  api: agent === undefined ? 'openai-responses' : 'acp',
  provider: agent ?? 'openai',
  model: 'm',
  usage,
  stopReason: 'stop',
  timestamp: 1,
});
const said = (text: string, agent?: string) =>
  reply([{type: 'text', text}], agent);
const tool = (
  name: string,
  args: Record<string, string>,
  output: string,
): AgentMessage[] => {
  const id = `call-${++calls}`;
  return [
    reply([
      {type: 'thinking', thinking: 'Hm.'},
      {type: 'toolCall', id, name, arguments: args},
    ]),
    {
      role: 'toolResult',
      toolCallId: id,
      toolName: name,
      content: [{type: 'text', text: output}],
      isError: false,
      timestamp: 1,
    },
  ];
};
const codex = {id: 'codex', name: 'Codex', remembers: false};
const nameOf = (agent: string | undefined) => agent ?? 'Trivium';

void test('a conversation in words has what was said and done, without thinking and images', () => {
  const items = itemsOf([
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: '<file name="/tmp/a.png"></file>\nMake it blue',
        },
        {type: 'image', data: 'AAAA', mimeType: 'image/png'},
      ],
      timestamp: 1,
    },
    ...tool('read', {path: 'a.css'}, 'color: red'),
    ...tool('edit', {path: 'a.css'}, 'Edited'),
    ...tool('bash', {command: 'npm test'}, 'ok 1'),
    said('It is blue.'),
  ]);
  assert.deepEqual(
    items.map(({kind, text}) => [kind, text]),
    [
      ['user', 'User: Make it blue\n[Attached: /tmp/a.png]'],
      ['step', '[read a.css]'],
      ['change', '[edit a.css]'],
      ['command', '[bash npm test]\nok 1'],
      ['reply', 'Agent: It is blue.'],
    ],
  );
});

void test('a long message keeps its start and end, a long output its end, and a whole record all of both', () => {
  const messages = [
    user(`first ${'x'.repeat(20_000)} last`),
    ...tool('bash', {command: 'build'}, `${'y'.repeat(5000)} exit 1`),
  ];
  const [message, command] = itemsOf(messages);
  assert.match(
    message?.text ?? '',
    /^User: first x+\n\[… \d+ characters left out …\]\nx+ last$/,
  );
  assert.match(command?.text ?? '', /characters left out …\]\ny+ exit 1$/);
  assert.ok(message?.cut && command?.cut);
  const whole = itemsOf(messages, true);
  assert.ok(whole.every(item => !item.cut));
  assert.equal(whole[0]?.text.length, 'User: first  last'.length + 20_000);
  // Half an emoji is no text that every agent can read.
  const [emoji] = itemsOf([user('😀'.repeat(6000))]);
  assert.ok(emoji?.cut);
  assert.equal(Buffer.from(emoji.text).toString(), emoji.text);
});

void test('what fits is the first request, the latest messages and the last change, not whatever comes first', () => {
  const messages = [
    user('The first request'),
    ...Array.from({length: 40}, (_, n) => [
      user(`Question ${n} ${'q'.repeat(400)}`),
      ...tool('edit', {path: `file-${n}.ts`}, 'Edited'),
      ...tool('read', {path: `file-${n}.ts`}, 'text'),
      said(`Answer ${n} ${'a'.repeat(400)}`),
    ]).flat(),
  ];
  const items = itemsOf(messages);
  const budget = 1200;
  const texts = [...selected(items, budget)]
    .toSorted((a, b) => a - b)
    .map(index => items[index]?.text ?? '');
  assert.equal(texts[0], 'User: The first request');
  assert.match(texts.at(-1) ?? '', /^Agent: Answer 39/);
  assert.ok(texts.includes('[edit file-39.ts]'));
  assert.ok(texts.some(text => text.startsWith('User: Question 39')));
  assert.ok(!texts.some(text => text.startsWith('User: Question 0 ')));
  assert.ok(Buffer.byteLength(texts.join('\n\n')) / 4 <= budget);
});

void test('the record says who wrote it and what is missing, and so does the thread', () => {
  const short = [user('Hello'), said('Hi')];
  const all = recordFor(
    short,
    {...codex, model: 'Luna', level: 'Medium'},
    nameOf,
  );
  assert.deepEqual(all?.handover, {
    from: 'Trivium',
    to: 'Codex',
    model: 'Luna',
    level: 'Medium',
    how: 'record',
    kept: 2,
    total: 2,
    cut: 0,
    limit: HANDOVER_TOKENS,
  });
  const text = all.text('/tmp/all.md');
  assert.match(text, /Another agent \(Trivium\) worked on it before you/);
  assert.match(text, /<record>\nUser: Hello\n\nAgent: Hi\n<\/record>/);
  assert.doesNotMatch(text, /all\.md/, 'nothing is missing');

  const long = Array.from({length: 60}, (_, n) => [
    user(`Question ${n} ${'q'.repeat(3000)}`),
    said(`Answer ${n}`),
  ]).flat();
  const part = recordFor(long, codex, nameOf);
  const {kept = 0, total = 0} = part?.handover ?? {};
  assert.equal(total, 120);
  assert.ok(kept > 20 && kept < 120, String(kept));
  const given = part?.text('/tmp/all.md') ?? '';
  assert.match(given, new RegExp(`It has ${kept} of 120 messages and steps`));
  assert.match(given, /All of them are in \/tmp\/all\.md/);
  assert.match(given, /left out …\]/);
  // An agent with little room gets a quarter of it at most.
  const small = recordFor(long, {...codex, window: 8000}, nameOf);
  assert.equal(small?.handover.limit, 2000);
  assert.ok((small?.text().length ?? 0) < given.length / 4);
});

void test('an agent is told only what it does not know', () => {
  assert.equal(recordFor([], codex, nameOf), undefined);
  assert.equal(
    recordFor([said('Mine', 'codex')], {...codex, remembers: true}, nameOf),
    undefined,
  );
  const back = recordFor(
    [user('And now?'), said('Done', 'claude'), said('Checked')],
    {...codex, remembers: true},
    nameOf,
  );
  assert.equal(back?.handover.how, 'since');
  assert.equal(back?.handover.from, 'claude, Trivium');
  assert.match(back?.text() ?? '', /^Since your last answer/);
  const lost = recordFor([user('Hello'), said('Hi', 'codex')], codex, nameOf);
  assert.equal(lost?.handover.from, 'Codex');
  assert.match(lost?.text() ?? '', /your own memory of it is gone/);
});
