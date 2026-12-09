import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Conversations,
  fieldId,
  historyChain,
  parseGroupFields,
  typedText,
} from '../src/main/proxy-groups.ts';

const user = (text: string) => ({role: 'user', content: text});
const assistant = (text: string) => ({role: 'assistant', content: text});

/** An Anthropic request with this system prompt and these messages. */
const request = (system: string, ...messages: object[]) =>
  historyChain({model: 'm', system, messages});

await test('Group requests by takes header names and body paths, and refuses anything else', () => {
  assert.deepEqual(
    parseGroupFields(['metadata.trace_id', '  ', ' header:X-Session-Id ']),
    {fields: ['metadata.trace_id', 'header:X-Session-Id']},
  );
  assert.deepEqual(parseGroupFields(['metadata trace']), {
    invalid: 'metadata trace',
  });
  assert.deepEqual(parseGroupFields(['header:']), {invalid: 'header:'});
  assert.deepEqual(parseGroupFields(['a..b']), {invalid: 'a..b'});
});

await test('the first grouping field a request carries gives its id', () => {
  const headers = [{name: 'X-Session-Id', value: 'abc'}];
  // Named as agents send them.
  const metadata = Object.fromEntries(
    new Map<string, unknown>([
      ['trace_id', 'trace-1'],
      ['n', 0],
    ]),
  );
  const body = {metadata, items: [{id: 7}]};
  assert.equal(
    fieldId(['metadata.trace_id', 'header:x-session-id'], headers, body),
    'trace-1',
  );
  assert.equal(
    fieldId(['metadata.missing', 'header:x-session-id'], headers, body),
    'abc',
  );
  assert.equal(fieldId(['items.0.id'], [], body), '7');
  assert.equal(
    fieldId(['metadata'], [], body),
    undefined,
    'an object is no id',
  );
  assert.equal(fieldId([], headers, body), undefined);
});

await test('the history ignores cache hints and thinking signatures, and needs messages', () => {
  const plain = request('s', user('hi'));
  const hinted = historyChain({
    system: 's',
    messages: [
      {
        content: 'hi',
        role: 'user',
        ...Object.fromEntries(
          new Map<string, unknown>([['cache_control', {type: 'ephemeral'}]]),
        ),
      },
    ],
  });
  assert.deepEqual(hinted, plain);
  assert.notDeepEqual(request('other', user('hi')), plain);
  assert.equal(historyChain({model: 'm'}), undefined);
  assert.equal(historyChain({messages: []}), undefined);
});

await test('a request that adds to the newest one continues its conversation', () => {
  const groups = new Conversations();
  const first = groups.place(request('s', user('fix the build')));
  const second = groups.place(
    request('s', user('fix the build'), assistant('reading'), user('result')),
  );
  assert.equal(second.conversation, first.conversation);
  assert.equal(second.n, 2);
  assert.match(first.conversation, /^conv_/);
});

await test('the same request again is a retry, and an earlier point goes back', () => {
  const groups = new Conversations();
  const a = [user('fix it'), assistant('call 1'), user('result 1')];
  const b = [...a, assistant('call 2'), user('result 2')];
  const start = groups.place(request('s', ...a));
  groups.place(request('s', ...b));
  const retry = groups.place(request('s', ...b));
  assert.equal(retry.conversation, start.conversation);
  assert.equal(retry.retry, true);
  const back = groups.place(request('s', ...a.slice(0, 2), user('edited')));
  assert.equal(back.conversation, start.conversation);
  assert.equal(back.goesBack, true);
  assert.equal(back.retry, undefined);
});

await test('two sessions that start the same way, and a side request, are apart', () => {
  const groups = new Conversations();
  const one = groups.place(
    request('s', user('hi'), assistant('hello'), user('a')),
  );
  const two = groups.place(
    request('s', user('hi'), assistant('hey'), user('b')),
  );
  assert.notEqual(two.conversation, one.conversation);
  const side = groups.place(request('title', user('hi')));
  assert.notEqual(side.conversation, one.conversation);
  assert.notEqual(side.conversation, two.conversation);
});

await test('a grouping id wins, and a request without one can still continue it', () => {
  const groups = new Conversations();
  const history = [user('go'), assistant('ok'), user('more')];
  assert.equal(
    groups.place(request('s', user('go')), 'trace-1').conversation,
    'trace-1',
  );
  assert.equal(groups.place(request('s', user('elsewhere')), 'trace-1').n, 2);
  const after = groups.place(
    request('s', user('elsewhere'), ...history.slice(1)),
  );
  assert.equal(after.conversation, 'trace-1');
  assert.equal(groups.place(undefined, 'trace-1').n, 4);
  assert.match(groups.place(undefined).conversation, /^conv_/);
});

await test('a compacted history starts over without a grouping id', () => {
  const groups = new Conversations();
  const one = groups.place(
    request('s', user('go'), assistant('ok'), user('more')),
  );
  const compacted = groups.place(
    request('s', user('Summary of the conversation so far…')),
  );
  assert.notEqual(compacted.conversation, one.conversation);
});

await test("a conversation's title is what the person typed, without what the agent added", () => {
  assert.equal(
    typedText([
      '<system-reminder data-role="user-context"> <user_info> OS Version: win32 </user_info> </system-reminder>',
      '<session> hi </session>',
    ]),
    'hi',
  );
  assert.equal(
    typedText([
      '<user-context>cwd: /repo</user-context>Fix the build <b>now</b>',
    ]),
    'Fix the build now',
  );
  assert.equal(
    typedText(['<system-reminder>Only context here</system-reminder>']),
    'Only context here',
  );
  assert.equal(typedText(['Is 2 < 3 and 4 > 1?']), 'Is 2 < 3 and 4 > 1?');
});
