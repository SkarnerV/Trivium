import assert from 'node:assert/strict';
import test from 'node:test';
import {
  eventSummary,
  finder,
  hasMatch,
  itemName,
  type JsonValue,
  splitMatches,
  structure,
} from '../src/renderer/json-structure.ts';

await test('a whole JSON body reads as one value, and one cut short or not JSON as none', () => {
  assert.deepEqual(structure('{"model": "acme/small", "n": [1, 2]}', true), {
    kind: 'json',
    value: {model: 'acme/small', n: [1, 2]},
  });
  assert.equal(
    structure('{"model": "acme/small", "n": [1, 2]}', false),
    undefined,
  );
  assert.equal(structure('Not found.', true), undefined);
  assert.equal(structure('', true), undefined);
  // A bare string or number is as plain to read as text.
  assert.equal(structure('"hello"', true), undefined);
});

await test('server-sent events read as one event per frame, with their names and JSON data', () => {
  const anthropic = [
    'event: message_start',
    'data: {"type":"message_start","message":{"id":"msg_1"}}',
    '',
    'event: ping',
    'data: {"type": "ping"}',
    '',
    ': keep-alive',
    '',
    'event: message_stop',
    'data: {"type":"message_stop"}',
    '',
    '',
  ].join('\n');
  assert.deepEqual(structure(anthropic, true), {
    kind: 'events',
    events: [
      {
        id: 0,
        name: 'message_start',
        value: {type: 'message_start', message: {id: 'msg_1'}},
      },
      {id: 1, name: 'ping', value: {type: 'ping'}},
      {id: 2, name: 'message_stop', value: {type: 'message_stop'}},
    ],
  });

  const openai = 'data: {"choices":[]}\n\ndata: [DONE]\n\n';
  assert.deepEqual(structure(openai, true), {
    kind: 'events',
    events: [
      {id: 0, name: undefined, value: {choices: []}},
      {id: 1, name: undefined, value: '[DONE]'},
    ],
  });
});

await test('a stream cut short keeps its whole events, and the last one as text', () => {
  const cut = 'data: {"a":1}\n\ndata: {"b":';
  assert.deepEqual(structure(cut, false), {
    kind: 'events',
    events: [
      {id: 0, name: undefined, value: {a: 1}},
      {id: 1, name: undefined, value: '{"b":'},
    ],
  });
});

await test('one JSON per line reads as events, as pi reports a provider’s', () => {
  assert.deepEqual(structure('{"type":"a"}\n{"type":"b"}\n', true), {
    kind: 'events',
    events: [
      {id: 0, value: {type: 'a'}},
      {id: 1, value: {type: 'b'}},
    ],
  });
  // Lines of text with a stray JSON among them are text.
  assert.equal(structure('one\ntwo\n{"type":"a"}', true), undefined);
});

await test('an event sums up as its name or type and what it adds', () => {
  const chunk = (choice: JsonValue): JsonValue => ({
    id: 'chatcmpl-1',
    object: 'chat.completion.chunk',
    choices: [choice],
  });
  assert.deepEqual(
    eventSummary({id: 0, value: chunk({delta: {content: 'The build '}})}),
    {label: undefined, preview: '{"content":"The build "}'},
  );
  // As a stream sends it, in OpenAI's own field names.
  const stopped = structure(
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
    true,
  );
  assert.ok(stopped?.kind === 'events');
  assert.deepEqual(eventSummary(stopped.events[0] ?? {id: 0, value: null}), {
    label: undefined,
    preview: 'finish_reason: stop',
  });
  assert.deepEqual(
    eventSummary({
      id: 2,
      name: 'content_block_delta',
      value: {type: 'content_block_delta', index: 0, delta: {text: 'Hi'}},
    }),
    {
      label: 'content_block_delta',
      preview: '{"index":0,"delta":{"text":"Hi"}}',
    },
  );
  assert.deepEqual(eventSummary({id: 3, value: '[DONE]'}), {
    label: undefined,
    preview: '[DONE]',
  });
});

await test("a list's item is called by its role, its tool's name or its type", () => {
  const names = (text: string) => {
    const data = structure(text, true);
    assert.ok(data?.kind === 'json' && Array.isArray(data.value));
    return data.value.map(itemName);
  };
  assert.deepEqual(
    names(`[
      {"role": "user", "content": "Hi"},
      {"type": "message", "role": "assistant", "content": []},
      {"type": "function", "function": {"name": "read_file", "parameters": {}}},
      {"type": "custom", "custom": {"name": "patch"}},
      {"type": "function", "name": "bash", "parameters": {}},
      {"name": "grep", "input_schema": {"type": "object"}},
      {"type": "web_search"},
      {"id": 1, "role": ""},
      ["user"],
      "user",
      null
    ]`),
    [
      'user',
      'assistant',
      'read_file',
      'patch',
      'bash',
      'grep',
      'web_search',
      undefined,
      undefined,
      undefined,
      undefined,
    ],
  );
});

await test('a search finds text in keys and values, case aside, and marks where', () => {
  const find = finder('Build');
  assert.ok(find);
  assert.equal(finder(''), undefined);
  assert.deepEqual(splitMatches('"the build (a.b) BUILD"', find), [
    {text: '"the ', match: false, at: 0},
    {text: 'build', match: true, at: 5},
    {text: ' (a.b) ', match: false, at: 10},
    {text: 'BUILD', match: true, at: 17},
    {text: '"', match: false, at: 22},
  ]);
  const dots = finder('a.b');
  assert.ok(dots);
  assert.equal(dots.test('axb'), false);
  const value: JsonValue = {
    messages: [{role: 'user', content: 'Why does the build fail?'}],
  };
  assert.equal(hasMatch(value, find), true);
  const key = finder('role');
  assert.ok(key);
  assert.equal(hasMatch(value, key), true);
  const absent = finder('windows');
  assert.ok(absent);
  assert.equal(hasMatch(value, absent), false);
  const number = finder('42');
  assert.ok(number);
  assert.equal(hasMatch([1, 420], number), true);
});
