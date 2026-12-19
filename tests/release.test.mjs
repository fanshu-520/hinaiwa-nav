import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nav-test-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  for (const sub of ['dist', 'scripts']) cpSync(join(root, sub), join(dir, sub), {recursive: true});
  const read = file => readFileSync(join(dir, file), 'utf8');
  const run = (...args) => spawnSync(process.execPath, ['scripts/configure.mjs', ...args], {
    encoding: 'utf8', cwd: dir
  });
  return {dir, run, read};
}
test('deployment files are isolated, allowlisted and never overwritten', t => {
  const {dir, run, read} = sandbox(t);
  const html = read('dist/index.html'), js = read('dist/shortcuts.js');
  writeFileSync(join(dir, 'dist/notes.txt'), 'not public');
  const result = run('Example.ORG', 'status.example.org');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read('dist/index.html'), html);
  assert.equal(read('dist/shortcuts.js'), js);
  assert.match(read('release/index.html'), /https:\/\/status\.example\.org\//);
  assert.match(read('release/shortcuts.js'), /https:\/\/example\.org/);
  assert.doesNotMatch(read('release/index.html'), /example\.com/);
  assert.deepEqual(readdirSync(join(dir, 'release')).sort(),
    ['_headers', 'assets', 'index.html', 'main.css', 'main.js', 'shortcuts.css', 'shortcuts.js']);
  assert.deepEqual(readdirSync(join(dir, 'release/assets')).sort(),
    ['harbour-day.webp', 'harbour.webp', 'hi.svg', 'icons.svg', 'naiwa.svg']);
  const before = read('release/index.html');
  assert.notEqual(run('example.net', 'status.example.net').status, 0);
  assert.equal(read('release/index.html'), before);
});
test('accept only distinct host names, never paths or private link credentials', t => {
  const {dir, run} = sandbox(t);
  for (const args of [[], ['example.org'], ['example.org','EXAMPLE.ORG'],
    ['example.org', 'www.example.org'], ['https://example.org', 'a.example.org'],
    ['a.example.org', 'a.example.org/path'], ['example.org','user@example.org'],
    ['example.org:443','a.example.org'], ['127.0.0.1','example.org']]) {
    assert.equal(run(...args).status, 1);
  }
  assert.equal(existsSync(join(dir, 'release')), false);
});
test('keep templates anonymous and headers in sync', () => {
  const read = f => readFileSync(join(root, f), 'utf8');
  const html = read('dist/index.html');
  assert.deepEqual([...html.matchAll(/href="https:\/\/([^"]+)"/g)].map(m => m[1]),
    ['example.com/', 'status.example.com/']);
  const headers = read('dist/_headers');
  const config = read('deploy/Caddyfile.example');
  assert.ok(config.includes('/assets/harbour-day.webp'));
  assert.ok(html.indexOf('<script src="/main.js?') >= 0);
  assert.ok(html.indexOf('<script src="/main.js?') < html.indexOf('<link rel="stylesheet"'));
  for (const name of ['Content-Security-Policy', 'Referrer-Policy', 'Permissions-Policy',
    'Cross-Origin-Opener-Policy', 'Cross-Origin-Resource-Policy', 'X-Frame-Options',
    'X-Content-Type-Options', 'Strict-Transport-Security']) {
    const value = headers.split('\n').map(l => l.trim()).find(l => l.startsWith(name + ': '));
    assert.ok(value);
    assert.ok(config.includes(name + ' "' + value.slice(name.length + 2) + '"'), name);
  }
  for (const file of ['src/shortcuts.ts', 'dist/shortcuts.js']) {
    const source = read(file);
    assert.match(source, /dest\.protocol !== 'https:'/);
    assert.match(source, /dest\.username \|\| dest\.password/);
    assert.doesNotMatch(source, /innerHTML|outerHTML|document\.write\(|fetch\(|sendBeacon\(/);
  }
});

test('local day and night, manual override, automatic reset and unavailable storage', () => {
  const listeners = new Map();
  const addEventListener = (name, fn) => {
    if (!listeners.has(name)) listeners.set(name, fn);
  };
  const picker = {addEventListener};
  const button = {addEventListener, setAttribute() {}};
  const nodes = {'#theme-toggle':button, '#theme-choice':picker, '.theme-control':{},
    'meta[name="theme-color"]':{}};
  const dataset = {};
  const document = {documentElement:{dataset}, querySelector: s => nodes[s], addEventListener};
  let hour = 6, timer, blocked = false;
  const saved = new Map();
  const localStorage = {
    getItem: key => saved.get(key),
    setItem(key, value) {
      if (blocked) throw new Error('Storage disabled');
      saved.set(key, value);
    },
    removeItem: key => saved.delete(key)
  };
  class Clock extends Date { constructor() { super(2026, 0, 1, hour, 59, 59); } }
  const window = {addEventListener, setTimeout(fn, ms) { assert.equal(ms, 1000); timer = fn; }};
  runInNewContext(readFileSync(join(root, 'dist/main.js'), 'utf8'), {
    window, document, localStorage, Date: Clock, clearTimeout() { timer = undefined; }
  });
  assert.equal(dataset.theme, 'dark');
  listeners.get('DOMContentLoaded')();
  hour = 7;
  timer();
  assert.equal(dataset.theme, 'light');
  listeners.get('click')();
  assert.equal(saved.get('hinaiwa-theme'), 'dark');
  assert.equal(timer, undefined);
  assert.equal(dataset.theme, 'dark');
  picker.value = 'auto';
  listeners.get('change')();
  assert.equal(saved.has('hinaiwa-theme'), false);
  assert.equal(dataset.theme, 'light');
  hour = 19;
  timer();
  assert.equal(dataset.theme, 'dark');
  saved.set('hinaiwa-theme', 'light');
  listeners.get('storage')({key:'hinaiwa-theme'});
  assert.equal(dataset.theme, 'light');
  blocked = true;
  listeners.get('click')();
  listeners.get('visibilitychange')();
  assert.equal(dataset.theme, 'dark');
});
