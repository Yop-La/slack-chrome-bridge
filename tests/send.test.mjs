// sendSlack with a fake Slack: no browser, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { callSlack, sendSlack } from '../extension/slack-api.js';

function fakeSlack(answer) {
  const calls = [];
  globalThis.location = { origin: 'https://app.slack.com' };
  globalThis.localStorage = { getItem: () => JSON.stringify({ teams: { T1: { token: 'xoxc-fake', url: 'https://acme.slack.com/' } } }) };
  globalThis.fetch = async (url, { body }) => {
    const [, host, method] = /^https:\/\/([^/]+)\/api\/(.+)$/.exec(url);
    const params = Object.fromEntries(body.entries());
    calls.push({ host, method, params });
    return { status: 200, headers: new Map(), json: async () => answer(method, host, params) };
  };
  return { calls, posts: () => calls.filter((c) => c.method === 'chat.postMessage') };
}
const happy = (method) => ({
  'conversations.info': { ok: true }, 'users.info': { ok: true },
  'conversations.open': { ok: true, channel: { id: 'D0123ABCD' } },
  'chat.postMessage': { ok: true, channel: 'D0123ABCD', ts: '1731000000.000001' },
}[method]);

test('channel message and thread reply', async () => {
  const slack = fakeSlack(happy);
  await sendSlack({ channel: 'C0123ABCD', text: 'hi' }, 'T1');
  await sendSlack({ channel: 'C0123ABCD', ts: '1731000000.123456', text: 'hi' }, 'T1');
  const [first, second] = slack.posts();
  assert.equal('thread_ts' in first.params, false);
  assert.equal(second.params.thread_ts, '1731000000.123456');
});

test('direct message opens the conversation first, and the token is not returned', async () => {
  const slack = fakeSlack(happy);
  const out = await sendSlack({ user: 'U0123ABCD', text: 'hi' }, 'T1');
  assert.equal(slack.posts()[0].params.channel, 'D0123ABCD');
  assert.equal(JSON.stringify(out).includes('xoxc'), false);
});

test('falls back to the other host before sending, then sends once', async () => {
  const slack = fakeSlack((method, host) => {
    if (host === 'acme.slack.com') throw new TypeError('Failed to fetch');
    return happy(method);
  });
  assert.equal((await sendSlack({ channel: 'C0123ABCD', text: 'hi' }, 'T1')).ok, true);
  assert.deepEqual(slack.posts().map((c) => c.host), ['app.slack.com']);
});

test('a failed send is never retried', async () => {
  const slack = fakeSlack((method) => {
    if (method === 'chat.postMessage') throw new TypeError('Failed to fetch');
    return happy(method);
  });
  assert.equal((await sendSlack({ channel: 'C0123ABCD', text: 'hi' }, 'T1')).error, 'send_uncertain');
  assert.equal(slack.posts().length, 1);
});

test('unknown destination: nothing is sent', async () => {
  const slack = fakeSlack(() => ({ ok: false, error: 'channel_not_found' }));
  assert.equal((await sendSlack({ channel: 'C0123ABCD', text: 'hi' }, 'T1')).error, 'channel_not_found');
  assert.equal(slack.posts().length, 0);
});

test('the read path still refuses to write', async () => {
  fakeSlack(happy);
  assert.equal((await callSlack('chat.postMessage', {}, 'T1')).error, 'method_not_allowed');
});
