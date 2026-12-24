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
  assert.doesNotMatch(read('release/index.html'), /example\.com|github\.com|friend\.example\.org/);
  assert.doesNotMatch(read('release/index.html'), /direct boards|honey-direct|oci-direct/);
  assert.equal([...read('release/index.html').matchAll(/<a\b/g)].length, [...html.matchAll(/<a\b/g)].length - 4);
  assert.deepEqual(readdirSync(join(dir, 'release')).sort(),
    ['404.html', '_headers', 'assets', 'index.html', 'install.css', 'install.js', 'local-network.js', 'local-weather.css', 'local-weather.js',
      'main.css', 'main.js',
      'manifest.webmanifest', 'maps.css', 'maps.js', 'portal.css', 'portal.js',
      'robots.txt', 'scene.css', 'scene.js', 'shortcuts.css', 'shortcuts.js', 'sitemap.xml', 'sw.js']);
  assert.deepEqual(readdirSync(join(dir, 'release/assets')).sort(),
    ['harbour-day.avif', 'harbour-day.webp', 'harbour.avif', 'harbour.webp', 'hi.svg', 'icon-192.png', 'icon-512.png',
      'icons.svg', 'naiwa.svg', 'world.svg']);
  const before = read('release/index.html');
  assert.notEqual(run('example.net', 'status.example.net').status, 0);
  assert.equal(read('release/index.html'), before);
});
test('search and social metadata, robots and standalone sitemap share one public HTTPS home', t => {
  const {dir, run, read} = sandbox(t);
  const result = run('Nav.Example.NET', 'status.example.org', 'sample-user', 'friend.example.org');
  assert.equal(result.status, 0, result.stderr);
  const page = read('release/index.html'), base = 'https://nav.example.net/';
  const image = base + 'assets/harbour.webp';
  const title = page.match(/<title>([^<]+)<\/title>/)?.[1];
  const values = key => [...page.matchAll(/<meta (?:name|property|itemprop)="([^"]+)" content="([^"]+)">/g)]
    .filter(([, name]) => name === key).map(([, , content]) => content);
  const meta = key => {
    const matches = values(key);
    assert.equal(matches.length, 1, key);
    return matches[0];
  };
  assert.match(title, /奶蛙导航/);
  assert.match(meta('description'), /旅行/);
  assert.equal(meta('robots'), 'max-image-preview:large');
  assert.ok(page.includes('<link rel="canonical" href="' + base + '">'));
  assert.ok(page.includes('<link rel="alternate" type="application/rss+xml" title="奶蛙的博客" href="/blog/rss.xml">'));
  assert.ok(page.includes('itemscope itemtype="https://schema.org/WebSite"'));
  assert.ok(page.includes('<link itemprop="url" href="' + base + '">'));
  assert.equal(meta('name'), meta('og:site_name'));
  assert.equal(meta('name'), '奶蛙导航');
  assert.deepEqual(values('alternateName'), ['Hi, Naiwa', '奶娃导航']);
  assert.match(meta('description'), /奶蛙导航（原名奶娃导航）/);
  assert.equal(page.match(/奶娃/g)?.length, 2, 'Only the search description and WebSite alias use the former name');
  assert.equal(meta('og:type'), 'website');
  assert.equal(meta('og:url'), base);
  assert.equal(meta('twitter:card'), 'summary_large_image');
  for (const prefix of ['og:', 'twitter:']) {
    assert.equal(meta(prefix + 'title'), title);
    assert.equal(meta(prefix + 'description'), meta('og:description'));
    assert.equal(meta(prefix + 'image'), image);
    assert.equal(meta(prefix + 'image:alt'), meta('og:image:alt'));
  }
  const webp = readFileSync(join(dir, 'release/assets/harbour.webp'));
  assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8 ');
  assert.equal(meta('og:image:type'), 'image/webp');
  assert.equal(Number(meta('og:image:width')), webp.readUInt16LE(26) & 0x3fff);
  assert.equal(Number(meta('og:image:height')), webp.readUInt16LE(28) & 0x3fff);
  assert.doesNotMatch(page, /example\.com|<script\b(?![^>]*\bsrc=)/i);
  assert.equal(read('release/robots.txt'), 'Sitemap: ' + base + 'sitemap.xml\n');
  const sitemap = read('release/sitemap.xml');
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>\s*<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]), [base]);
  assert.doesNotMatch(sitemap, /<lastmod>|\/blog\/|\.json|example\.com/);
});
test('the current brand appears in site text, install prompts and shortcuts', t => {
  const {dir, run, read} = sandbox(t);
  const result = run('example.org', 'status.example.org');
  assert.equal(result.status, 0, result.stderr);
  const page = read('release/index.html');
  assert.match(page, /奶蛙的个人导航站/);
  assert.match(page, /关于奶蛙/);
  assert.match(read('release/install.js'), /已安装奶蛙导航/);
  assert.match(read('release/portal.js'), /和奶蛙打招呼/);
  for (const file of readdirSync(join(dir, 'release'), {recursive:true})) {
    if (/\.(?:js|css|webmanifest|svg)$/.test(file)) assert.doesNotMatch(read('release/' + file), /奶娃/, file);
  }
});
test('optional external links preserve safe new tabs, remove unused anchors and keep the template unchanged', t => {
  for (const [args, expected] of [
    [['Sample-520', 'FRIEND.example.NET'], ['https://github.com/Sample-520', 'https://friend.example.net/']],
    [['a'.repeat(39)], ['https://github.com/' + 'a'.repeat(39)]],
    [['', 'friend.example.net'], ['https://friend.example.net/']]
  ]) {
    const {run, read} = sandbox(t);
    const original = read('dist/index.html');
    const result = run('example.org', 'status.example.org', ...args);
    assert.equal(result.status, 0, result.stderr);
    const page = read('release/index.html');
    const tags = [...page.matchAll(/<a\b[^>]*>/g)].map(m => m[0]);
    assert.equal(tags.length, [...original.matchAll(/<a\b/g)].length - 4 + expected.length);
    assert.doesNotMatch(page, /href="https:\/\/(?:friend\.example\.org|github\.com)\/"/);
    for (const link of expected) {
      const matched = tags.filter(tag => tag.includes('href="' + link + '"'));
      assert.equal(matched.length, 1);
      assert.match(matched[0], /\starget="_blank"/);
      assert.match(matched[0], /\srel="noopener noreferrer"/);
    }
    assert.equal(read('dist/index.html'), original);
  }
});
test('dashboard hosts are opt-in HTTPS links with no prefetch or credentials', t => {
  for (const extras of [[], ['sample-user','friend.example.net']]) {
    const {run, read} = sandbox(t);
    const result = run('example.org','status.example.org',...extras,'--boards','Trap.example.net','Cloud.example.net');
    assert.equal(result.status,0,result.stderr);
    const page = read('release/index.html');
    assert.match(page,/class="direct boards"/);
    for (const host of ['trap.example.net','cloud.example.net']) {
      assert.equal(page.split(host).length,2);
      assert.ok(page.includes('href="https://' + host + '/" target="_blank" rel="noopener noreferrer"'));
      assert.ok(!read('release/sw.js').includes(host));
    }
  }
});
test('reject credentials, paths and malformed optional entries before creating output', t => {
  const {dir, run} = sandbox(t);
  const invalid = [
    ...['-demo', 'demo-', 'two--parts', 'a'.repeat(40), 'a_b', 'a/b', 'a@b', 'x?y', 'u#v',
      'https://github.com/example', 'user:password@example.org', 'a" target="x'].map(value => [value]),
    ...['https://example.org', 'user:password@site.example', 'friend.example.org/path', 'friend.example.org:443',
      'site.example?query', 'site.example#part', 'site.example\\path', '127.0.0.1', 'bad..com', ''].map(value => ['demo', value]),
    ['demo', 'friend.example.org', 'extra'],
    ['--boards','trap.example.net'], ['--boards','trap.example.net','TRAP.example.net'],
    ['--boards','user@trap.example.net','oci.example.net'], ['--boards','trap.example.net','oci.example.net/admin']
  ];
  for (const args of invalid) {
    assert.equal(run('example.org', 'status.example.org', ...args).status, 1, JSON.stringify(args));
    assert.equal(existsSync(join(dir, 'release')), false);
  }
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
  assert.deepEqual([...html.matchAll(/href="https:\/\/([^"]+)"/g)].map(m => m[1]).sort(),
    ['example.com/', 'example.com/', 'friend.example.org/', 'github.com/', 'honey.example.org/', 'oci.example.org/', 'status.example.com/']);
  const headers = read('dist/_headers');
  const config = read('deploy/Caddyfile.example');
  const listed = new Set(config.match(/@files path (.+)/)[1].trim().split(/\s+/));
  for (const [, url] of read('dist/main.css').matchAll(/url\("(\/assets\/[^"]+)"\)/g)) {
    assert.ok(listed.has(url), url + ' is not served');
    assert.ok(existsSync(join(root, 'dist', url)), url);
  }
  for (const name of ['harbour', 'harbour-day']) {
    const plain = 'background(?:-image)?:url\\("/assets/' + name + '\\.webp"\\)[^;}]*;';
    const modern = 'background-image:image-set\\(url\\("/assets/' + name + '\\.avif"\\) type\\("image/avif"\\)';
    assert.match(read('dist/main.css'), new RegExp(plain + modern), 'Older browsers need the plain picture first');
    assert.equal(readFileSync(join(root, 'dist/assets', name + '.avif')).toString('latin1', 4, 12), 'ftypavif');
  }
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

test('the not-found page works at any depth, without scripts, and ships with the same revision', () => {
  const read = f => readFileSync(join(root, 'dist', f), 'utf8');
  const page = read('404.html'), sheet = /\/main\.css\?v=[\w-]+/;
  assert.match(page, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(page, /<script|<style|\sstyle=|\son[a-z]+=|https?:/i);
  assert.deepEqual([...page.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)].map(m => m[1]), ['/', '/', '/blog/']);
  assert.ok([...page.matchAll(/\s(?:src|href)="([^"]+)"/g)].every(([, url]) => /^\/(?!\/)/.test(url)));
  assert.equal(page.match(sheet)[0], read('index.html').match(sheet)[0]);
  assert.doesNotMatch(read('sw.js'), /404\.html/);
});

test('Hong Kong solar clock, manual overrides, shared blog palette and unavailable storage', () => {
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
  let hour = 4, timer, blocked = false;
  const saved = new Map();
  const localStorage = {
    getItem: key => saved.get(key),
    setItem(key, value) {
      if (blocked) throw new Error('Storage disabled');
      saved.set(key, value);
    },
    removeItem: key => saved.delete(key)
  };
  class Clock extends Date {
    constructor(value = Date.UTC(2026, 0, 1, hour - 8, 59, 59)) { super(value); }
  }
  const window = {addEventListener, setTimeout(fn, ms) { assert.equal(ms, 1000); timer = fn; }};
  const scripts = ['scene', 'main'].map(file => readFileSync(join(root, 'dist', file + '.js'), 'utf8'));
  runInNewContext(scripts.join('\n'), {
    window, document, localStorage, Date: Clock, clearTimeout() { timer = undefined; }
  });
  assert.equal(dataset.theme, 'dark');
  listeners.get('DOMContentLoaded')();
  hour = 6;
  timer();
  assert.equal(dataset.period, 'dawn');
  hour = 8;
  timer();
  assert.equal(dataset.theme, 'light');
  assert.equal(dataset.period, 'light');
  listeners.get('click')();
  assert.equal(saved.get('hinaiwa-theme'), 'dark');
  assert.equal(timer, undefined);
  assert.equal(dataset.theme, 'dark');
  picker.value = 'dawn';
  listeners.get('change')();
  assert.equal(saved.get('hinaiwa-theme'), 'light');
  assert.equal(saved.get('naiwa:twilight'), 'dawn');
  listeners.get('pageshow')();
  assert.equal(dataset.period, 'dawn');
  picker.value = 'dusk';
  listeners.get('change')();
  assert.equal(saved.get('hinaiwa-theme'), 'dark');
  assert.equal(saved.get('naiwa:twilight'), 'dusk');
  assert.equal(dataset.period, 'dusk');
  picker.value = 'auto';
  listeners.get('change')();
  assert.equal(saved.has('hinaiwa-theme'), false);
  assert.equal(saved.has('naiwa:twilight'), false);
  assert.equal(dataset.theme, 'light');
  hour = 17;
  timer();
  assert.equal(dataset.period, 'dusk');
  hour = 21;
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
