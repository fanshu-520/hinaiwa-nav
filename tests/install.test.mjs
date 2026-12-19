import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const dist = name => readFileSync(new URL('../dist/' + name, import.meta.url), 'utf8');
const origin = 'https://nav.example.org';
const swSource = dist('sw.js');
const uiSource = dist('install.js');

function worker() {
  const events = {};
  const archive = new Map();
  const removed = [];
  const requested = [];
  const pool = ['blog-other', 'naiwa-home-old'];
  const caches = {
    open: async key => {
      pool.push(key);
      return {addAll: async entries => {
        for (const req of entries) {
          requested.push(req);
          archive.set(req.url, {key, body:'offline ' + req.url});
        }
      }};
    },
    keys: async () => pool,
    delete: async key => { removed.push(key); },
    match: async (path, {cacheName}) => {
      const stored = archive.get(new URL(path, origin).href);
      return stored?.key === cacheName ? stored.body : undefined;
    }
  };
  let online = true;
  const env = {
    self: {
      location: {origin},
      clients: {claim: async () => {}},
      addEventListener: (name, callback) => { events[name] = callback; }
    },
    Request: class extends Request {
      constructor(path, config) { super(new URL(path, origin), config); }
    },
    URL, caches,
    fetch: async () => {
      if (!online) throw new Error('offline');
      return 'online';
    }
  };
  runInNewContext(swSource, env);
  function fire(name, req) {
    let job;
    const wait = promise => { job = promise; };
    events[name]({request:req, respondWith:wait, waitUntil:wait});
    return job;
  }
  return {
    requested, removed,
    install: () => fire('install'),
    activate: () => fire('activate'),
    offline: () => { online = false; },
    request: (path, mode = 'navigate', init = {}) => fire('fetch', {
      url:new URL(path,origin).href, method:'GET', mode, headers:new Headers(), ...init
    })
  };
}

test('both hosting examples set a manifest MIME and revalidate the offline script', () => {
  const config = readFileSync(new URL('../deploy/Caddyfile.example', import.meta.url),'utf8');
  assert.ok(config.includes('header /manifest.webmanifest >Content-Type "application/manifest+json"'));
  assert.ok(config.includes('header /sw.js >Cache-Control "no-cache"'));
  assert.match(dist('_headers'), /\/manifest\.webmanifest\s+Content-Type: application\/manifest\+json/);
  assert.match(dist('_headers'), /\/sw\.js\s+Cache-Control: no-cache/);
});

test('only an anonymous static shell is precached and older app caches retire alone', async () => {
  const sw = worker();
  await sw.install();
  await sw.activate();
  assert.ok(sw.requested.length > 10);
  assert.deepEqual(sw.removed, ['naiwa-home-old']);
  for (const req of sw.requested) {
    const url = new URL(req.url);
    assert.equal(url.origin, origin);
    assert.equal(req.credentials, 'omit');
    assert.equal(req.redirect, 'error');
    assert.match(url.pathname, /^\/(?:|manifest\.webmanifest|local-network\.js|(?:main|maps|scene|portal|shortcuts|install|local-weather)\.(?:css|js)|assets\/(?:icon-(?:192|512)\.png|harbour(?:-day)?\.webp|(?:icons|hi|world|naiwa)\.svg))$/);
  }
  const staticPaths = new Set(sw.requested.map(req => new URL(req.url).pathname));
  const html = dist('index.html');
  for (const [, path] of html.matchAll(/(?:src|href)="(\/[^"?#]+\.(?:js|css|webmanifest|png|svg))/g)) {
    if (!path.startsWith('/blog/')) assert.ok(staticPaths.has(path), path);
  }
});

test('offline fallback covers home and scripts only, always prefers remote responses', async () => {
  const sw = worker();
  await sw.install();
  assert.equal(await sw.request('/'), 'online');
  sw.offline();
  for (const home of ['/', '/index.html']) assert.equal(await sw.request(home), 'offline ' + origin + '/');
  assert.match(await sw.request('/main.js?v=harbour-5', 'same-origin'), /offline .*main\.js/);
  assert.match(await sw.request('/assets/world.svg', 'same-origin'), /offline .*world\.svg/);
  for (const path of ['/blog/', '/blog/rss.xml', '/visitors.json', '/atlas.json', '/ip.json', '/sw.js',
    '/local-weather.json', '/harbour.json', '/network.json',
    '/?private=data', '/main.js?auth=private', '/assets/unlisted.svg', 'https://another.example/main.js']) {
    assert.equal(sw.request(path), undefined);
    assert.equal(sw.request(path, 'same-origin'), undefined);
  }
  assert.equal(sw.request('/main.js', 'same-origin', {method:'POST'}), undefined);
  assert.equal(sw.request('/', 'navigate', {headers:new Headers({authorization:'test'})}), undefined);
  assert.equal(sw.request('/assets/hi.svg', 'same-origin', {headers:new Headers({range:'bytes=1-7'})}), undefined);
});

function page(stage, existing) {
  const handlers = {}, calls = [], nodes = [];
  const serviceWorker = {
    getRegistration: async () => existing,
    register: async (path, options) => { calls.push({path, options}); return {active:true}; },
    ready: Promise.resolve()
  };
  const window = {
    isSecureContext:true,
    addEventListener: (name, callback) => { handlers[name] = callback; },
    trustedTypes: {createPolicy(name, rules) {
      assert.equal(name, 'naiwa-worker');
      assert.throws(() => rules.createScriptURL('/other.js'));
      return rules;
    }}
  };
  const document = {
    documentElement:{dataset:{stage}},
    body:{append() {}},
    createElement(tag) {
      const element = {tag, setAttribute(){}, addEventListener(){}, append(){}, showModal(){ this.open = true; }};
      nodes.push(element);
      return element;
    }
  };
  runInNewContext(uiSource, {navigator:{userAgent:'iPhone', serviceWorker}, document, window, location:new URL(origin),
    URL, matchMedia: () => ({matches:false})});
  return {calls, handlers, nodes};
}

test('register the fixed worker from stage three on, without replacing an unrelated one', async () => {
  const old = page('2');
  const occupied = page('3',{active:{scriptURL:origin + '/other.js'}});
  const app = page('4');
  await setImmediate();
  assert.equal(old.calls.length, 0);
  assert.equal(occupied.calls.length, 0);
  assert.equal(app.calls.length, 1);
  assert.equal(app.calls[0].path, '/sw.js');
  assert.equal(app.calls[0].options.scope, '/');
  let shown = 0;
  app.handlers.beforeinstallprompt({preventDefault(){}, prompt(){ shown++; }});
  assert.equal(shown, 0);
  await app.handlers['naiwa:install']();
  assert.equal(shown, 1);
  await app.handlers['naiwa:install']();
  assert.equal(shown, 1);
  assert.equal(app.nodes.find(n => n.tag === 'dialog').open, true);
  assert.match(app.nodes.find(n => n.id === 'nw-install-help').textContent, /主屏幕/);
  assert.match(app.nodes.find(n => n.className === 'nw-offline').textContent, /可离线/);
});

test('manifest launches at home and icon sizes match PNG headers', () => {
  const manifest = JSON.parse(dist('manifest.webmanifest'));
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.display, 'standalone');
  assert.deepEqual(manifest.icons.map(icon => icon.sizes), ['192x192','512x512']);
  for (const icon of manifest.icons) {
    const data = readFileSync(new URL('../dist' + icon.src, import.meta.url));
    assert.equal(data.toString('ascii', 1, 4), 'PNG');
    assert.equal(data.readUInt32BE(16) + 'x' + data.readUInt32BE(20), icon.sizes);
  }
});
