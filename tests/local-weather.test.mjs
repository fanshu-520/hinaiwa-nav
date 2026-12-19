import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../dist/local-weather.js', import.meta.url), 'utf8');
const now = Date.UTC(2026, 0, 1, 8, 30);
const local = {city:'Singapore',country:'SG',region:'Singapore',temp:26.5,code:2,day:true,at:now};
const hk = {temp:21,condition:'clear',at:now};
const ok = data => ({ok:true, json:async () => data});
const pending = signal => new Promise((_,reject) => signal.addEventListener('abort', () => reject(signal.reason)));

// Run the bundled client with a synthetic toolbar, clock and network. Never resolve an actual IP.
function page(response = ok(local)) {
  const calls = [], timers = new Map();
  let id = 0;
  class Node extends EventTarget {
    children = [];
    dataset = {};
    attrs = {};
    append(...nodes) { this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    get textContent() { return this.children.map(n => typeof n === 'string' ? n : n.textContent).join(''); }
    set textContent(text) { this.children = [text]; }
    set innerHTML(_) { assert.fail('Weather must not insert HTML'); }
    setAttribute(name,value) { this.attrs[name] = value; }
    click() { this.dispatchEvent(new Event('click')); }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const nodes = [], tools = new Node(), clock = new Node();
  tools.append(clock);
  function create() {
    const node = new Node();
    nodes.push(node);
    return node;
  }
  const document = Object.assign(new EventTarget(), {
    body:new Node(), hidden:false, createElement:create, createElementNS:create,
    querySelector:selector => selector === 'header .tools' ? tools : null,
    getElementById:id => nodes.find(n => n.id === id)
  });
  const window = Object.assign(new EventTarget(), {
    setTimeout(fn,delay) { timers.set(++id, {fn,delay}); return id; }
  });
  const env = {
    document,window,AbortController,Date:class extends Date { static now() { return now; } },
    clearTimeout:key => timers.delete(key),
    fetch:async (path,options) => {
      calls.push({path,options});
      return typeof response === 'function' ? response(options.signal) : response;
    }
  };
  runInNewContext(source,env);
  const get = name => nodes.find(n => n.className === 'lw-'+name);
  const badge = tools.children[0], dialog = document.getElementById('local-weather-dialog');
  assert.equal(badge.id,'local-weather');
  assert.equal(tools.children[1],clock);
  return {
    badge,dialog,get,calls,document,window,
    emit:data => window.dispatchEvent(new CustomEvent('naiwa:weather',{detail:data})),
    reply:next => { response = next; },
    delays:() => Array.from(timers.values(),t => t.delay),
    async fireTimer(delay) {
      const entry = [...timers.entries()].find(([,t]) => t.delay === delay);
      assert.ok(entry,'expected timer of '+delay+' ms');
      timers.delete(entry[0]);
      entry[1].fn();
      await setImmediate();
    },
    async refresh(next) {
      response = next;
      get('refresh').click();
      await setImmediate();
    }
  };
}

test('local weather keeps its request private, leaves the clock intact and credits its sources', async () => {
  const p = page(ok({...local,ip:'192.0.2.1'}));
  p.emit(hk);
  await setImmediate();
  assert.equal(p.calls.length,1);
  const {path,options} = p.calls[0];
  assert.equal(path,'/local-weather.json');
  assert.equal(options.method ?? 'GET','GET');
  assert.equal(options.credentials,'omit');
  assert.equal(options.cache,'no-store');
  assert.equal(options.mode,'same-origin');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers['X-Naiwa-Weather'],'1');
  assert.equal(p.badge.dataset.mode,'local');
  assert.equal(p.get('city').textContent,'新加坡');
  assert.equal(p.get('temp').textContent,'27°');
  assert.equal(p.get('sky').textContent,'多云');
  assert.equal(p.get('area').textContent,'新加坡');
  assert.match(p.get('now').textContent,/26\.5 °C.*白天/);
  assert.match(p.get('time').textContent,/16:30.*香港时间/);
  assert.match(p.get('note').textContent,/代理/);
  assert.doesNotMatch(p.badge.textContent+p.dialog.textContent,/192\.0\.2\.1/);
  const links = node => node.children.filter(n => n.href).map(n => {
    assert.equal(n.rel,'noopener noreferrer');
    return n.href;
  });
  const sources = ['https://db-ip.com/','https://open-meteo.com/'];
  assert.deepEqual(links(p.get('sources')),sources);
  assert.deepEqual(links(p.get('cite')),[...sources,'https://creativecommons.org/licenses/by/4.0/']);
  p.get('open').click();
  assert.equal(p.dialog.open,true);
  p.get('x').click();
  assert.equal(p.dialog.open,false);
  assert.deepEqual(p.delays(),[900000]);
});

test('WMO weather, night labels and region fallback work without external icons', async () => {
  const p = page();
  await setImmediate();
  for (const [code,expected] of [[0,'晴'],[3,'阴'],[45,'雾'],[67,'强冻雨'],[75,'大雪'],[82,'强阵雨'],[99,'强雷雹']]) {
    await p.refresh(ok({...local,code,day:false,city:'',region:'Tokyo',country:'JP'}));
    assert.equal(p.get('city').textContent,'东京');
    assert.equal(p.get('sky').textContent,expected);
    assert.match(p.get('now').textContent,/夜间/);
    assert.ok(p.get('symbol').children[0].children.length);
  }
  assert.equal(p.calls.length,8);
  assert.ok(p.calls.every(({path}) => path === '/local-weather.json'));
});

test('local failure uses only explicitly labelled, recent Hong Kong readings', async () => {
  const p = page(() => { throw new Error('offline'); });
  await setImmediate();
  assert.equal(p.badge.dataset.mode,'empty');
  assert.equal(p.get('now').hidden,true);
  p.emit({...hk,at:now-3*3600000});
  assert.equal(p.badge.dataset.mode,'empty');
  p.emit(hk);
  assert.equal(p.badge.dataset.mode,'backup');
  assert.equal(p.get('city').textContent,'香港');
  assert.equal(p.get('temp').textContent,'21°');
  assert.equal(p.get('hk').hidden,false);
  assert.match(p.get('hk').textContent,/备用/);
  assert.match(p.get('open').attrs['aria-label'],/香港备用天气/);
  assert.equal(p.get('sources').hidden,true);
  for (const invalid of [{code:10},{temp:NaN},{at:now-3*3600000},{at:now+3600000},{day:1},
    {city:'192.0.2.1',region:''},{city:'<img>',region:'fe80::1'},{city:'',region:''}]) {
    await p.refresh(ok({...local,...invalid}));
    assert.equal(p.badge.dataset.mode,'backup');
    assert.equal(p.get('city').textContent,'香港');
  }
  p.emit(null);
  assert.equal(p.badge.dataset.mode,'empty');
  await p.refresh(ok(local));
  assert.equal(p.badge.dataset.mode,'local');
  assert.equal(p.get('hk').hidden,true);
});

test('timeout aborts the request, backs off automatically and recovers on reconnect', async () => {
  const p = page(pending);
  p.emit(hk);
  assert.equal(p.get('refresh').disabled,true);
  p.window.dispatchEvent(new Event('online'));
  assert.equal(p.calls.length,1);
  await p.fireTimer(9000);
  assert.equal(p.calls[0].options.signal.aborted,true);
  assert.equal(p.badge.dataset.mode,'backup');
  assert.equal(p.get('refresh').disabled,false);
  assert.deepEqual(p.delays(),[30000]);
  p.reply({ok:false});
  await p.fireTimer(30000);
  assert.deepEqual(p.delays(),[60000]);
  p.reply(ok(local));
  p.window.dispatchEvent(new Event('online'));
  await setImmediate();
  assert.equal(p.badge.dataset.mode,'local');
  assert.deepEqual(p.delays(),[900000]);
});

test('background tabs suspend timers and page restoration resumes an interrupted update once', async () => {
  const p = page();
  await setImmediate();
  p.document.hidden = true;
  p.document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(p.delays(),[]);
  p.document.hidden = false;
  p.document.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(p.delays(),[900000]);
  await p.refresh(pending);
  p.window.dispatchEvent(new Event('pagehide'));
  await setImmediate();
  assert.equal(p.calls[1].options.signal.aborted,true);
  assert.deepEqual(p.delays(),[]);
  p.reply(ok(local));
  p.window.dispatchEvent(new Event('pageshow'));
  await setImmediate();
  assert.equal(p.calls.length,3);
  assert.equal(p.badge.dataset.mode,'local');
  assert.deepEqual(p.delays(),[900000]);
});

