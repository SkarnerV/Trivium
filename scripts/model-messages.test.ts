import assert from 'node:assert/strict';
import test from 'node:test';
import {type JsonValue, structure} from '../src/renderer/json-structure.ts';
import {askOf, replyOf} from '../src/renderer/model-messages.ts';

// Bodies are written as the JSON text an app or a provider sends.
const sse = (...lines: string[]) =>
  lines.map(line => `data: ${line}\n\n`).join('');

const read = (text: string) => {
  const data = structure(text, true);
  assert.ok(data);
  return replyOf(data);
};

const json = (text: string): JsonValue => {
  const data = structure(text, true);
  assert.equal(data?.kind, 'json');
  return data.value;
};

await test('an OpenAI stream puts its text, tool calls and stop reason back together', () => {
  const reply = read(
    sse(
      '{"choices":[{"index":0,"delta":{"role":"assistant","content":""}}]}',
      '{"choices":[{"index":0,"delta":{"content":"Reading "}}]}',
      '{"choices":[{"index":0,"delta":{"content":"it."}}]}',
      '{"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"read_file","arguments":""}}]}}]}',
      '{"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"{\\"path\\":"}}]}}]}',
      '{"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"a.ts\\"}"}}]}}]}',
      '{"choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}',
      '[DONE]',
    ),
  );
  assert.deepEqual(reply, {
    role: 'assistant',
    text: 'Reading it.',
    thinking: '',
    calls: [{at: 0, name: 'read_file', input: '{"path":"a.ts"}'}],
    stop: 'tool_calls',
  });
});

await test('an Anthropic stream puts its text, thinking, tool calls and stop reason back together', () => {
  const reply = read(
    sse(
      '{"type":"message_start","message":{"id":"msg_1","role":"assistant"}}',
      '{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}',
      '{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Look first."}}',
      '{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}',
      '{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"On it."}}',
      '{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","name":"bash","input":{}}}',
      '{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\\"command\\":\\"ls\\"}"}}',
      '{"type":"message_delta","delta":{"stop_reason":"tool_use"}}',
    ),
  );
  assert.deepEqual(reply, {
    role: 'assistant',
    text: 'On it.',
    thinking: 'Look first.',
    calls: [{at: 0, name: 'bash', input: '{"command":"ls"}'}],
    stop: 'tool_use',
  });
});

await test('a stream cut short reads as far as it got', () => {
  const reply = read(
    sse(
      '{"choices":[{"index":0,"delta":{"role":"assistant","content":"Half"}}]}',
    ),
  );
  assert.deepEqual([reply?.text, reply?.stop], ['Half', undefined]);
});

await test('a whole response reads the same as a stream would', () => {
  assert.deepEqual(
    read(
      '{"choices":[{"message":{"role":"assistant","content":"Done."},"finish_reason":"stop"}]}',
    ),
    {role: 'assistant', text: 'Done.', thinking: '', calls: [], stop: 'stop'},
  );
  assert.deepEqual(
    read(
      '{"type":"message","role":"assistant","content":[{"type":"text","text":"Done."},{"type":"tool_use","name":"bash","input":{"command":"ls"}}],"stop_reason":"end_turn"}',
    ),
    {
      role: 'assistant',
      text: 'Done.',
      thinking: '',
      calls: [{at: 0, name: 'bash', input: '{"command":"ls"}'}],
      stop: 'end_turn',
    },
  );
  // An error body says nothing a model replied.
  assert.equal(read('{"error": {"message": "Rate limited"}}'), undefined);
});

await test("a request's turn is the messages after the model's last reply", () => {
  const ask = askOf(
    json(`{
      "model": "acme/small",
      "tools": [{"type": "function"}, {"type": "function"}],
      "messages": [
        {"role": "system", "content": "Be brief."},
        {"role": "user", "content": "Fix the build"},
        {"role": "assistant", "content": null,
         "tool_calls": [{"function": {"name": "bash", "arguments": "{}"}}]},
        {"role": "tool", "tool_call_id": "c1", "content": "2 failing"},
        {"role": "user", "content": [
          {"type": "text", "text": "Here is the log"},
          {"type": "image_url", "image_url": {"url": "data:"}}
        ]}
      ]
    }`),
  );
  assert.deepEqual(ask, {
    latest: [
      {
        at: 3,
        role: 'tool',
        text: '2 failing',
        calls: [],
        images: 0,
        result: true,
      },
      {
        at: 4,
        role: 'user',
        text: 'Here is the log',
        calls: [],
        images: 1,
        result: false,
      },
    ],
    earlier: 2,
    system: true,
    tools: 2,
  });
});

await test("an Anthropic request's tool results and system prompt are read too", () => {
  const ask = askOf(
    json(`{
      "system": [{"type": "text", "text": "Be brief."}],
      "messages": [
        {"role": "user", "content": "List files"},
        {"role": "assistant", "content": [
          {"type": "tool_use", "id": "t1", "name": "bash", "input": {"command": "ls"}}
        ]},
        {"role": "user", "content": [
          {"type": "tool_result", "tool_use_id": "t1", "content": "a.ts\\nb.ts"}
        ]}
      ]
    }`),
  );
  assert.deepEqual(ask?.latest, [
    {
      at: 2,
      role: 'user',
      text: 'a.ts\nb.ts',
      calls: [],
      images: 0,
      result: true,
    },
  ]);
  assert.deepEqual([ask?.earlier, ask?.system, ask?.tools], [2, true, 0]);
  // A history that ends with the model's reply shows that reply.
  assert.equal(
    askOf(
      json(
        '{"messages": [{"role": "user", "content": "Hi"}, {"role": "assistant", "content": "Hello"}]}',
      ),
    )?.latest[0]?.text,
    'Hello',
  );
  assert.equal(askOf(json('{"input": "Hi"}')), undefined);
});
