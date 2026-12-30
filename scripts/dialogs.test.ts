import assert from 'node:assert/strict';
import test, {beforeEach} from 'node:test';
import {DialogBroker} from '../src/main/dialogs.ts';
import type {
  DialogRequest,
  HostEvent,
  TrustRequest,
} from '../src/shared/protocol.ts';

/**
 * The questions agents ask: the broker that keeps them, and the window's store that shows them after a reload, along
 * with the projects waiting to be trusted, which the host keeps.
 */

let told: HostEvent[] = [];
const broker = new DialogBroker(event => void told.push(event));
const ask = (title: string, sessionPath = '/a.jsonl', signal?: AbortSignal) =>
  broker.ask(sessionPath, {kind: 'input', title}, {signal});
const titles = (dialogs: DialogRequest[]) =>
  dialogs.map(dialog => dialog.title);

beforeEach(() => {
  broker.cancelAll();
  told = [];
});

void test('the broker lists each question as it was asked until it is answered', async () => {
  const first = ask('First');
  const second = ask('Second', '/b.jsonl');
  assert.deepEqual(
    broker.requests(),
    told.map(event => event.type === 'dialog' && event.request),
  );
  assert.deepEqual(titles(broker.requests()), ['First', 'Second']);

  broker.answer(broker.requests()[0].id, {value: 'yes'});
  assert.deepEqual(await first, {value: 'yes'});
  assert.deepEqual(titles(broker.requests()), ['Second']);
  assert.equal(broker.hasPending('/a.jsonl'), false);
  assert.equal(broker.hasPending('/b.jsonl'), true);

  broker.cancelAll('/b.jsonl');
  assert.equal(await second, undefined);
  assert.deepEqual(broker.requests(), []);
});

void test('the broker drops a question whose run is stopped or whose time is up', async () => {
  const stop = new AbortController();
  const stopped = ask('Stopped', '/a.jsonl', stop.signal);
  const late = broker.ask(
    '/a.jsonl',
    {kind: 'confirm', title: 'Late', message: ''},
    {timeout: 1},
  );
  assert.deepEqual(titles(broker.requests()), ['Stopped', 'Late']);
  stop.abort();
  assert.equal(await stopped, undefined);
  assert.equal(await late, undefined);
  assert.deepEqual(broker.requests(), []);
});

let emit: (event: HostEvent) => void = () => {};
/** What the main process answers, and what reaches the window before that answer does. */
let onPending: () => Promise<DialogRequest[]> = () => Promise.resolve([]);
let onPendingTrust: () => Promise<TrustRequest[]> = () => Promise.resolve([]);

const host: Record<string, unknown> = {
  onEvent: (listener: typeof emit) => {
    emit = listener;
  },
  listSessions: () => Promise.resolve([]),
  pendingDialogs: () => onPending(),
  pendingTrust: () => onPendingTrust(),
};

Object.assign(globalThis, {
  window: {
    trivium: new Proxy(host, {
      get: (target, name: string) => target[name] ?? (() => Promise.resolve()),
    }),
  },
  matchMedia: () => ({matches: false, addEventListener: () => {}}),
  document: {
    documentElement: {dataset: {}, style: {setProperty: () => {}}},
  },
});

const store = await import('../src/renderer/store.ts');

const question = (id: string): DialogRequest => ({
  id,
  sessionPath: '/a.jsonl',
  kind: 'input',
  title: id,
});

/** Loads the window anew, as a reload does, and says which questions it then shows. */
async function reload(): Promise<string[]> {
  store.setState({dialogs: []});
  await store.init();
  return titles(store.getState().dialogs);
}

void test('a reloaded window shows the questions still waiting', async () => {
  onPending = () => Promise.resolve([question('one'), question('two')]);
  assert.deepEqual(await reload(), ['one', 'two']);
});

void test('a question that also arrives as an event shows once', async () => {
  onPending = () => {
    emit({type: 'dialog', request: question('two')});
    emit({type: 'dialog', request: question('three')});
    return Promise.resolve([question('one'), question('two')]);
  };
  assert.deepEqual(await reload(), ['one', 'two', 'three']);
  emit({type: 'dialog', request: question('one')});
  assert.deepEqual(titles(store.getState().dialogs), ['one', 'two', 'three']);
});

void test('a question closed while the window reloads does not come back', async () => {
  onPending = () => {
    emit({type: 'dialog_closed', id: 'one'});
    return Promise.resolve([question('one'), question('two')]);
  };
  assert.deepEqual(await reload(), ['two']);
  emit({type: 'dialog_closed', id: 'two'});
  assert.deepEqual(store.getState().dialogs, []);
});

void test('a project waiting to be trusted asks again, once, unless answered while the window reloads', async () => {
  const project = (id: string): TrustRequest => ({
    id,
    cwd: `/work/${id}`,
    resources: ['settings.json'],
  });
  const asking = () => store.getState().trust.map(({id}) => id);
  onPending = () => Promise.resolve([question('one')]);
  onPendingTrust = () => {
    emit({type: 'trust', request: project('shop')});
    emit({type: 'trust_closed', id: 'site'});
    return Promise.resolve([project('api'), project('site'), project('shop')]);
  };
  assert.deepEqual(await reload(), ['one']);
  assert.deepEqual(asking(), ['api', 'shop']);
  emit({type: 'trust', request: project('api')});
  assert.deepEqual(asking(), ['api', 'shop']);
  emit({type: 'trust_closed', id: 'api'});
  assert.deepEqual(asking(), ['shop']);
});
