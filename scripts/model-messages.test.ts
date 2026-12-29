import assert from 'node:assert/strict';
import test from 'node:test';
import {type JsonValue, structure} from '../src/renderer/json-structure.ts';
import {askOf, combined, replyOf} from '../src/renderer/model-messages.ts';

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

/** The one response a stream of these events adds up to, which must read as the reply the stream does. */
const whole = (...lines: string[]) => {
  const data = structure(sse(...lines), true);
  assert.ok(data?.kind === 'events');
  const before = JSON.stringify(data.events);
  const value = combined(data.events);
  assert.equal(JSON.stringify(data.events), before, 'the events stay as sent');
  const reply = replyOf(data);
  if (value && reply) {
    assert.deepEqual(replyOf({kind: 'json', value}), {
      stop: undefined,
      ...reply,
    });
  }
  return value;
};

await test("OpenAI's chunks combine into one chat completion, whatever a provider repeats", () => {
  assert.deepEqual(
    whole(
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"role":"assistant","content":"","reasoning":"Look "},"finish_reason":null}],"usage":null}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"role":"assistant","content":"Reading ","reasoning":"first."},"finish_reason":null}],"usage":null}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"role":"assistant","content":"both."},"finish_reason":null}]}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"t1","type":"function","function":{"name":"read","arguments":""}}]},"finish_reason":null}]}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"","type":"function","function":{"arguments":"{\\"path\\":"}}]},"finish_reason":null}]}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"tool_calls":[{"index":1,"id":"t2","type":"function","function":{"name":"bash","arguments":"{}"}}]},"finish_reason":null}]}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"a\\"}"}}]},"finish_reason":null}]}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[{"index":0,"delta":{},"finish_reason":"tool_calls"}]}',
      '{"id":"c","object":"chat.completion.chunk","model":"small","choices":[],"usage":{"prompt_tokens":9,"completion_tokens":4}}',
      '[DONE]',
    ),
    json(`{
      "id": "c",
      "object": "chat.completion",
      "model": "small",
      "choices": [{
        "index": 0,
        "message": {
          "role": "assistant",
          "content": "Reading both.",
          "reasoning": "Look first.",
          "tool_calls": [
            {"index": 0, "id": "t1", "type": "function",
             "function": {"name": "read", "arguments": "{\\"path\\":\\"a\\"}"}},
            {"index": 1, "id": "t2", "type": "function",
             "function": {"name": "bash", "arguments": "{}"}}
          ]
        },
        "finish_reason": "tool_calls"
      }],
      "usage": {"prompt_tokens": 9, "completion_tokens": 4}
    }`),
  );
});

await test("Anthropic's events combine into one message, its tool inputs read", () => {
  const events = [
    '{"type":"message_start","message":{"id":"m","type":"message","role":"assistant","content":[],"stop_reason":null,"usage":{"input_tokens":9,"output_tokens":1}}}',
    '{"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":"","signature":""}}',
    '{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Look "}}',
    '{"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"first."}}',
    '{"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"s1"}}',
    '{"type":"content_block_stop","index":0}',
    '{"type":"content_block_start","index":1,"content_block":{"type":"text","text":""}}',
    '{"type":"ping"}',
    '{"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"On it."}}',
    '{"type":"content_block_delta","index":1,"delta":{"type":"citations_delta","citation":{"title":"A"}}}',
    '{"type":"content_block_start","index":2,"content_block":{"type":"tool_use","id":"t","name":"bash","input":{}}}',
    '{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"{\\"command\\":"}}',
  ];
  // Cut short, a tool's input stays the text it got to.
  const cut = whole(...events)?.content;
  assert.ok(Array.isArray(cut));
  assert.deepEqual(cut.at(-1), {
    type: 'tool_use',
    id: 't',
    name: 'bash',
    input: '{"command":',
  });
  assert.deepEqual(
    whole(
      ...events,
      '{"type":"content_block_delta","index":2,"delta":{"type":"input_json_delta","partial_json":"\\"ls\\"}"}}',
      '{"type":"message_delta","delta":{"stop_reason":"tool_use"},"usage":{"output_tokens":7}}',
      '{"type":"message_stop"}',
    ),
    json(`{
      "id": "m",
      "type": "message",
      "role": "assistant",
      "content": [
        {"type": "thinking", "thinking": "Look first.", "signature": "s1"},
        {"type": "text", "text": "On it.", "citations": [{"title": "A"}]},
        {"type": "tool_use", "id": "t", "name": "bash", "input": {"command": "ls"}}
      ],
      "stop_reason": "tool_use",
      "usage": {"input_tokens": 9, "output_tokens": 7}
    }`),
  );
});

await test("the Responses API's events combine into the response they end with, or as far as they got", () => {
  const events = [
    '{"type":"response.created","response":{"id":"r","object":"response","status":"in_progress","output":[]}}',
    '{"type":"response.output_item.added","output_index":0,"item":{"type":"message","role":"assistant","content":[]}}',
    '{"type":"response.output_text.delta","output_index":0,"content_index":0,"delta":"On "}',
    '{"type":"response.output_text.delta","output_index":0,"content_index":0,"delta":"it."}',
    '{"type":"response.output_item.added","output_index":1,"item":{"type":"function_call","name":"bash","arguments":""}}',
    '{"type":"response.function_call_arguments.delta","output_index":1,"delta":"{}"}',
  ];
  assert.deepEqual(
    whole(...events),
    json(`{
      "id": "r",
      "object": "response",
      "status": "in_progress",
      "output": [
        {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "On it."}]},
        {"type": "function_call", "name": "bash", "arguments": "{}"}
      ]
    }`),
  );
  const done = '{"id":"r","status":"completed","output":[{"type":"message"}]}';
  assert.deepEqual(
    whole(...events, `{"type":"response.completed","response":${done}}`),
    json(done),
  );
  // Another API's stream can't be combined.
  assert.equal(whole('{"candidates":[]}', '{"candidates":[]}'), undefined);
});
