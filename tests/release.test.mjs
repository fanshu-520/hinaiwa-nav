import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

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
  assert.equal(readdirSync(join(dir, 'release/assets')).length, 4);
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
