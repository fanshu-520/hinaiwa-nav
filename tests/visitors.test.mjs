import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const file = new URL('../dist/main.js', import.meta.url);
const source = readFileSync(file, 'utf8').match(/^function startVisitors\([\s\S]*?^}/m)?.[0];
assert.ok(source, 'Missing startVisitors in ' + file.pathname);

const stats = {online: 0, today: 23, total: 4567};
const reply = (data = stats) => ({ok: true, json: async () => data});

function page(t, hidden = false) {
  t.mock.timers.enable({apis: ['setTimeout']});
  const calls = [], labels = [{}, {}, {}];
  const strip = {hidden: true, querySelectorAll: q => q === 'strong' ? labels : []};
  const document = Object.assign(new EventTarget(), {
    hidden, visibilityState: hidden ? 'hidden' : 'visible',
    querySelector: q => q === '#visitors' ? strip : null
  });
  const events = new EventTarget();
  const env = {
    document, location: new URL('https://nav.example.org/'), AbortController, setTimeout, clearTimeout,
    addEventListener: events.addEventListener.bind(events),
    fetch(url, options = {}) {
      const visit = new Headers(options.headers).get('X-Naiwa-Visit');
      calls.push({url: new URL(url, env.location).href, visit, signal: options.signal});
      return env.respond(options.signal);
    },
    respond: () => reply()
  };
  runInNewContext(source + '\nstartVisitors();', {...env, window: env});
  return {
    calls, strip, labels, env,
    async tick(ms) { t.mock.timers.tick(ms); await setImmediate(); },
    hide(value) {
      document.hidden = value;
      document.visibilityState = value ? 'hidden' : 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
    },
    event(name, persisted = true) {
      events.dispatchEvent(Object.assign(new Event(name), {persisted}));
    }
  };
}

test('first read does not count, then count after 5 visible seconds and every 30 seconds', async t => {
  const p = page(t);
  p.event('pageshow', false);
  await p.tick(0);
  assert.equal(p.strip.hidden, false);
  assert.deepEqual(p.labels.map(x => x.textContent), ['0', '23', '4,567']);
  await p.tick(4999);
  assert.deepEqual(p.calls.map(x => x.visit), [null]);
  await p.tick(1);
  assert.deepEqual(p.calls.map(x => x.visit), [null, '1']);
  await p.tick(29999);
  assert.equal(p.calls.length, 2);
  await p.tick(1);
  assert.deepEqual(p.calls.map(x => x.visit), [null, '1', '1']);
  assert.ok(p.calls.every(x => x.url === 'https://nav.example.org/visitors.json'));
});

test('background tabs and page cache suspend counting, resume with one fresh timer', async t => {
  const p = page(t, true);
  await p.tick(60000);
  assert.equal(p.calls.length, 0);
  p.hide(false);
  await p.tick(2500);
  p.hide(true);
  await p.tick(60000);
  p.hide(false);
  await p.tick(4999);
  assert.deepEqual(p.calls.map(x => x.visit), [null, null]);
  await p.tick(1);
  p.event('pagehide');
  await p.tick(60000);
  assert.deepEqual(p.calls.map(x => x.visit), [null, null, '1']);
  p.event('pageshow');
  await p.tick(0);
  await p.tick(5000);
  await p.tick(30000);
  assert.deepEqual(p.calls.map(x => x.visit), [null, null, '1', null, '1', '1']);
});

test('HTTP errors, invalid JSON and invalid counters hide the strip until a valid reply', async t => {
  const p = page(t);
  await p.tick(0);
  let delay = 5000;
  for (const bad of [
    {...reply(), ok: false}, {ok: true, json: async () => JSON.parse('{')},
    reply({...stats, online: -1}), reply({...stats, today: 2.5}),
    reply({...stats, total: Number.MAX_SAFE_INTEGER + 1}), reply({...stats, online: '1'})
  ]) {
    p.env.respond = () => bad;
    await p.tick(delay);
    assert.equal(p.strip.hidden, true);
    p.env.respond = () => reply();
    await p.tick(30000);
    assert.equal(p.strip.hidden, false);
    delay = 30000;
  }
});

test('abort stalled requests after 4 seconds or immediately on leaving the foreground', async t => {
  const p = page(t);
  await p.tick(0);
  p.env.respond = signal => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), {once: true});
  });
  await p.tick(5000);
  await p.tick(3999);
  assert.equal(p.calls.at(-1).signal.aborted, false);
  await p.tick(1);
  assert.equal(p.calls.at(-1).signal.aborted, true);
  assert.equal(p.strip.hidden, true);
  await p.tick(26000);
  const active = p.calls.at(-1).signal;
  assert.equal(active.aborted, false);
  p.hide(true);
  assert.equal(active.aborted, true);
});

test('a late response from before suspension cannot overwrite newer counts', async t => {
  const p = page(t);
  await p.tick(0);
  let finish;
  p.env.respond = () => new Promise(resolve => { finish = resolve; });
  await p.tick(5000);
  p.hide(true);
  p.env.respond = () => reply({...stats, online: 7});
  p.hide(false);
  await p.tick(0);
  finish(reply({...stats, online: 2}));
  await p.tick(0);
  assert.equal(p.strip.hidden, false);
  assert.equal(p.labels[0].textContent, '7');
});
