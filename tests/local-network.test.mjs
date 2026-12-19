import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../dist/local-network.js',import.meta.url),'utf8');
const ok = data => ({ok:true,json:async()=>data});
const sample = {version:4,ip:'192.0.2.1',operator:'CHINANET-BACKBONE No.31, Jin-rong Street',asn:4134};

function page(reply, hasWeather=true) {
  class Node extends EventTarget {
    children = [];
    dataset = {};
    attrs = {};
    append(...nodes) { this.children.push(...nodes); }
    prepend(...nodes) { this.children.unshift(...nodes); }
    setAttribute(name,value) { this.attrs[name]=value; }
    set innerHTML(_) { assert.fail('Do not insert network data as HTML'); }
  }
  const window=new EventTarget(), tools=new Node(), clock=new Node(), weather=new Node();
  tools.append(clock);
  const document=Object.assign(new EventTarget(), {
    createElement:()=>new Node(),createElementNS:()=>new Node(),
    querySelector:selector=>selector==='header .tools'?tools:null,
    getElementById:id=>hasWeather && id==='local-weather'?weather:null
  });
  const calls=[], events=[], writes=[];
  window.addEventListener('naiwa:network',event=>events.push(event));
  const storage={setItem:(...args)=>writes.push(args)};
  runInNewContext(source,{
    window,document,Event,AbortSignal,localStorage:storage,sessionStorage:storage,
    fetch:async (path,options)=>{
      calls.push({path,options});
      return typeof reply==='function' ? reply() : reply;
    }
  });
  const [badges,originalClock]=tools.children;
  assert.equal(originalClock,clock);
  if (hasWeather) assert.equal(badges.children[0],weather);
  const button=badges.children.at(-1);
  assert.equal(button.id,'local-network');
  const [,operator,protocol]=button.children;
  return {
    button,operator,protocol,events,calls,writes,window,document,
    async reconnect(response) {
      reply=response;
      window.dispatchEvent(new Event('online'));
      await setImmediate();
    }
  };
}

test('network badge displays a short carrier name and protocol without retaining the address', async () => {
  const p=page(ok(sample));
  await setImmediate();
  assert.equal(p.calls.length,1);
  const {path,options}=p.calls[0];
  assert.equal(path,'/network.json');
  assert.equal(options.method ?? 'GET','GET');
  assert.equal(options.mode,'same-origin');
  assert.equal(options.cache,'no-store');
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers['X-Naiwa-Network'],'1');
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(p.operator.textContent,'中国电信');
  assert.equal(p.protocol.textContent,'IPv4');
  assert.doesNotMatch(JSON.stringify(p.button),/192\.0\.2\.1|Jin-rong/);
  p.button.dispatchEvent(new Event('click'));
  assert.equal(p.events.length,1);
  assert.equal(p.events[0].detail,undefined);
  assert.equal(p.calls.length,1);
  assert.deepEqual(p.writes,[]);
});

test('IPv6 and unknown operators never expose an IP or untrusted HTML in the badge', async () => {
  const p=page(ok({version:6,ip:'2001:db8::1',operator:'CLOUDFLARENET'}),false);
  await setImmediate();
  assert.equal(p.operator.textContent,'Cloudflare');
  assert.equal(p.protocol.textContent,'IPv6');
  assert.doesNotMatch(JSON.stringify(p.button),/2001:db8/);
  for (const operator of [null,'192.0.2.1 Network','2001:db8::1','<img>','Bad\u202eName']) {
    await p.reconnect(ok({...sample,asn:64500,operator}));
    assert.equal(p.operator.textContent,'AS64500');
    assert.equal(p.protocol.textContent,'IPv4');
    assert.doesNotMatch(JSON.stringify(p.button),/192\.0\.2\.1|2001:db8|<img>|Bad/);
  }
  await p.reconnect(ok({...sample,operator:'An unusually long operator description'}));
  assert.ok(p.operator.textContent.length<=14);
  assert.deepEqual(p.writes,[]);
});

test('offline, timeout, invalid version or server errors leave the panel reachable', async () => {
  const p=page(ok(sample));
  await setImmediate();
  p.window.dispatchEvent(new Event('offline'));
  assert.equal(p.button.dataset.ready,'no');
  for (const failed of [{ok:false},ok(null),ok({version:5}),()=>{throw new Error('timeout');}]) {
    await p.reconnect(failed);
    assert.equal(p.button.dataset.ready,'no');
    assert.doesNotMatch(p.button.title,/IPv4|IPv6|中国电信/);
  }
  p.button.dispatchEvent(new Event('click'));
  assert.equal(p.events.length,1);
  await p.reconnect(ok({...sample,operator:'CMNET-GD'}));
  assert.equal(p.operator.textContent,'中国移动');
  assert.equal(p.protocol.textContent,'IPv4');
});

test('late response from the previous network cannot overwrite the latest connection', async () => {
  let release;
  const first=new Promise(resolve=>{release=resolve;});
  const p=page(first);
  await p.reconnect(ok({version:6,operator:'Example Network'}));
  release(ok(sample));
  await setImmediate();
  assert.equal(p.protocol.textContent,'IPv6');
  assert.equal(p.calls.length,2);
  p.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(p.calls.length,2);
});

