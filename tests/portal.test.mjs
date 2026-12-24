import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../dist/portal.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const canonical = 'https://nav.example.org/';
const probeUrl = 'https://status.example.org/';
const rssItem = (title, link, description = '', pubDate = '2026-01-02T03:04:05Z') =>
  ({title,link,description,pubDate});
const ok = (probe = {online:3, total:3, at:Date.now()}) => ({ok:true, json:async () => ({probe})});
const offline = () => { throw new TypeError('offline'); };

// A small in-memory surface for the compiled script. No actual requests, storage or browser.
function page(respond = ok, stage = '3', owner = {}) {
  const calls = [], feed = [], opened = [], saved = [
    {name:'天文台',url:'https://forecast.example/',group:'城市',pinned:true},
    {name:'Coffee House',url:'https://brew.example/',group:'手冲',pinned:false}
  ];
  class Node extends EventTarget {
    constructor(tag) {
      super();
      this.tag = tag;
      this.children = [];
      this.value = '';
      this.dataset = {};
      this.classList = new Set();
    }
    get textContent() { return (this.text || '') + this.children.map(c=>c.textContent).join(''); }
    set textContent(value) { this.text = value; this.children = []; }
    set innerHTML(_) { assert.fail('Do not convert remote or local text to markup'); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    setAttribute(name,value) { this[name] = value; }
    contains(target) { return this === target || this.children.some(child=>child.contains(target)); }
    get isConnected() { return ids.shelf.contains(this); }
    querySelectorAll(tags) {
      return this.children.flatMap(c=>[...(tags.split(',').includes(c.tag) ? [c] : []), ...c.querySelectorAll(tags)]);
    }
    click() { this.onclick?.(); }
    focus() { document.activeElement = this; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatchEvent(new Event('close')); }
  }
  class Anchor extends Node {
    constructor() { super('a'); }
    click() { opened.push(this.href); }
  }
  const ids = Object.fromEntries([...html.matchAll(/<(\w+)\b[^>]*\sid="([^"]+)"/g)].map(([,tag,id])=>[id,new Node(tag)]));
  for (const [,id,href,caption] of html.matchAll(/<a id="((?:honey|oci)-direct)" href="([^"]+)"[^>]*>[\s\S]*?<\/svg>\s*([^<]+)<\/a>/g)) {
    Object.assign(ids[id], {href, textContent:caption});
  }
  ids.newest.textContent = '网络笔记、旅行与咖啡';
  const selectors = {'link[rel="canonical"]':{href:canonical},'a.probe':{href:probeUrl},'.quick':{},kbd:{}};
  const document = Object.assign(new EventTarget(), {
    documentElement:{dataset:{stage}}, body:new Node('body'), hidden:false,
    getElementById:id=>ids[id],
    querySelector:selector=>selector === 'dialog[open]' && ids.compass.open ? ids.compass : selectors[selector],
    createElement:tag=>tag === 'a' ? new Anchor() : new Node(tag),
    createElementNS:(_,tag)=>new Node(tag)
  });
  class Feed {
    open(method,path) { this.method = method; this.path = path; }
    overrideMimeType(mime) { this.mime = mime; }
    send() { feed.push(this); }
    finish(rows, status = 200) {
      this.status = status;
      this.responseXML = rows && {querySelectorAll:selector=>{
        assert.equal(selector,'channel > item');
        return rows.map(row=>({querySelector:key=>({textContent:row[key]})}));
      }};
      this.onloadend();
    }
  }
  const window = Object.assign(new EventTarget(), {
    naiwaBookmarks:{read:()=>saved.map(item=>({...item}))},
    open:path=>opened.push(path),
    setTimeout:()=>1
  });
  const env = {window, document, Event, CustomEvent, URL, navigator:{platform:'Desktop'},
    HTMLAnchorElement:Anchor, XMLHttpRequest:Feed, AbortSignal, clearTimeout(){},
    localStorage:{getItem:key=>owner.getItem?.(key) ?? null},
    naiwaSolarPeriod:()=>({sunrise:390,sunset:1095}),
    fetch:async (path, options)=>{
      calls.push({path,options});
      if (path==='/account/owner/session') return owner.respond?.();
      return env.respond();
    }, respond
  };
  runInNewContext(source,env);
  function key(target, key, options = {}) {
    const event = Object.assign(new Event('keydown',{cancelable:true}),{key,...options});
    target.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function search(value) {
    ids.needle.value = value;
    ids.needle.dispatchEvent(new Event('input'));
    return ids.shelf.querySelectorAll('a').map(a=>a.href);
  }
  async function update(reply) {
    env.respond = reply;
    document.dispatchEvent(new Event('visibilitychange'));
    await setImmediate();
  }
  return {ids,document,window,calls,feed,opened,saved,key,search,update,probe:ids['probe-summary']};
}

test('owner entry defaults to sign-in without contacting the account server for visitors', async () => {
  assert.match(html, /<footer>[\s\S]*?<a id="owner-entry" href="\/account\/">.*<span id="owner-label">站长登录<\/span><\/a>/);
  assert.doesNotMatch(html, /站长中心|访客注册/);
  for (const getItem of [()=>null,()=>'',()=>true,()=>0,()=>'yes',offline]) {
    const p=page(ok,'4',{getItem});
    p.window.dispatchEvent(new Event('pageshow'));
    await p.update(ok);
    assert.equal(p.ids['owner-entry'].href,'/account/');
    assert.equal(p.ids['owner-label'].textContent,'站长登录');
    assert.deepEqual(p.calls.map(c=>c.path),['/harbour.json','/harbour.json']);
  }
});

test('only an uncached same-origin session response can switch the owner link', async () => {
  const success=()=>Response.json({role:'owner'});
  const owner={getItem:key=>key==='naiwa.owner.hint'?'1':null,respond:success};
  const p=page(ok,'4',owner);
  const link=p.ids['owner-entry'], label=p.ids['owner-label'];
  assert.deepEqual(p.calls.map(c=>c.path),['/harbour.json']);
  for (const reply of [offline,()=>new Response('{'),()=>Response.json(null),
    ()=>Response.json({role:'guest'}),()=>Response.json({role:'owner'},{status:201}),
    ()=>Response.json({role:'owner'},{status:403}),()=>Response.redirect(canonical)]) {
    owner.respond=success;
    p.window.dispatchEvent(new Event('pageshow'));
    await setImmediate();
    assert.equal(link.href,'/account/owner/');
    assert.equal(label.textContent,'站长中心');
    owner.respond=reply;
    await p.update(ok);
    assert.equal(link.href,'/account/');
    assert.equal(label.textContent,'站长登录');
  }
  for (const {path,options} of p.calls.filter(c=>c.path!=='/harbour.json')) {
    assert.equal(path,'/account/owner/session');
    assert.equal(options.method,'GET');
    assert.equal(options.mode,'same-origin');
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'manual');
  }
});

test('hidden pages, logout and stale owner replies cannot retain a prior session', async () => {
  let finish;
  const success=()=>Response.json({role:'owner'});
  const owner={getItem:()=>'1',respond:()=>new Promise(resolve=>{finish=resolve;})};
  const p=page(ok,'4',owner);
  const label=p.ids['owner-label'];
  p.window.dispatchEvent(new Event('pageshow'));
  owner.respond=()=>Response.json({role:'guest'});
  await p.update(ok);
  finish(success());
  await setImmediate();
  assert.equal(label.textContent,'站长登录');
  owner.respond=success;
  await p.update(ok);
  assert.equal(label.textContent,'站长中心');
  const count=p.calls.length;
  p.document.hidden=true;
  await p.update(ok);
  assert.equal(p.calls.length,count);
  assert.equal(label.textContent,'站长登录');
  p.document.hidden=false;
  await p.update(ok);
  assert.equal(label.textContent,'站长中心');
  p.window.dispatchEvent(new Event('pagehide'));
  assert.equal(label.textContent,'站长登录');
  p.window.dispatchEvent(new Event('pageshow'));
  await setImmediate();
  assert.equal(label.textContent,'站长中心');
  owner.getItem=()=>null;
  p.window.dispatchEvent(Object.assign(new Event('storage'),{key:'naiwa.owner.hint',newValue:null}));
  assert.equal(label.textContent,'站长登录');
});

test('dashboard search reuses the safe direct links without contacting either dashboard', () => {
  const p = page();
  p.ids.explore.click();
  const honey = 'https://honey.example.org/', oci = 'https://oci.example.org/';
  assert.deepEqual(p.search('蜜罐'), [honey]);
  assert.deepEqual(p.search('HONEY'), [honey]);
  assert.deepEqual(p.search('oci'), [oci]);
  assert.deepEqual(p.search('甲骨文'), [oci]);
  assert.deepEqual(p.search('看板'), [honey,oci]);
  assert.ok(p.ids.shelf.querySelectorAll('a').every(a=>a.target==='_blank' && a.rel==='noopener noreferrer'));
  assert.deepEqual(p.calls.map(c=>c.path), ['/harbour.json']);
  assert.deepEqual(p.opened, []);
});

test('direct links open the correct map, harbour settings and network panel', () => {
  const p = page(ok,'4'), opened = [];
  p.window.addEventListener('naiwa:maps', e=>opened.push(e.detail));
  p.ids['travel-direct'].click();
  p.ids['visits-direct'].click();
  assert.deepEqual(opened,['travel','visits']);
  assert.ok(!p.ids.compass.open);
  p.ids['events-direct'].click();
  assert.ok(p.ids.compass.open);
  assert.match(p.ids.shelf.textContent,/日出约 06:30.*生日彩蛋/);
  p.ids.compass.close();
  p.window.dispatchEvent(new Event('naiwa:network'));
  assert.ok(p.ids.compass.open);
  assert.equal(p.ids['compass-title'].textContent,'我的网络');
  assert.equal(p.calls.at(-1).path,'/network.json');
});

test('RSS updates the home caption and exposes only dated local article links as text', async () => {
  const p = page();
  assert.equal(p.feed.length,1);
  const [req] = p.feed;
  assert.equal(req.method,'GET');
  assert.equal(req.path,'/blog/rss.xml');
  assert.equal(req.responseType,'document');
  assert.equal(req.mime,'application/xml');
  req.finish([
    rssItem('外站','https://elsewhere.example/blog/abc/'),
    rssItem('非文章','/blog/admin/dashboard/'),
    rssItem('日期损坏','/blog/broken/','','?'),
    rssItem('','/blog/no-title/'),
    rssItem('  城市 <夜航> & 咖啡  ',canonical+'blog/night-trip/?ref=feed#abc','【AI 生成】示例'),
    rssItem('第 2 篇','/blog/trip-2/'),rssItem('第 3 篇','/blog/trip-3/'),rssItem('第 4 篇','/blog/trip-4/')
  ]);
  const posts = await p.window.naiwaJournal();
  assert.equal(p.feed.length,1);
  assert.equal(posts.length,4);
  assert.equal(posts[0].date,'2026-01-02');
  assert.equal(posts[0].ai,true);
  assert.equal(posts[0].url,'/blog/night-trip/');
  assert.equal(p.ids.newest.textContent,'最新 · 城市 <夜航> & 咖啡');
  p.ids.find.click();
  const links = p.ids.shelf.querySelectorAll('a');
  assert.equal(links.filter(link=>link.classList.has('post')).length,3);
  assert.ok(links.every(link=>link.target === '_blank' && link.rel === 'noopener noreferrer'));
  assert.match(p.ids.shelf.textContent,/AI 生成/);
  assert.deepEqual(p.search('第 4'),['/blog/trip-4/']);
});

test('repeated RSS links do not exhaust the random article pool', async () => {
  const p = page();
  p.feed[0].finish([
    rssItem('第一条','/blog/single/'),
    rssItem('同一篇文章',canonical+'blog/single/#comment')
  ]);
  assert.equal((await p.window.naiwaJournal()).length,1);
  p.window.dispatchEvent(new Event('naiwa:coffee'));
  p.window.dispatchEvent(new Event('naiwa:coffee'));
  assert.deepEqual(p.opened,['/blog/single/','/blog/single/']);
});

test('shortcut searches names, domains, categories and posts locally, with keyboard activation', async () => {
  const p = page();
  p.feed[0].finish([rssItem('Coffee by the harbour','/blog/harbour/')]);
  assert.equal(p.ids['saved-count'].textContent,'2 个网站 · 1 个置顶');
  assert.equal(p.key(p.document,'k',{ctrlKey:true,isComposing:true}),false);
  assert.equal(p.key(p.document,'K',{ctrlKey:true}),true);
  assert.equal(p.document.activeElement,p.ids.needle);
  assert.ok(p.search('').includes('https://forecast.example/'));
  assert.ok(!p.search('').includes('https://brew.example/'));
  assert.deepEqual(p.search('  cOFFee '),['https://brew.example/','/blog/harbour/']);
  assert.deepEqual(p.search('手冲'),['https://brew.example/']);
  assert.deepEqual(p.search('brew.example'),['https://brew.example/']);
  assert.deepEqual(p.search('NEZHA'),[probeUrl]);
  assert.deepEqual(p.search('2026-01'),['/blog/harbour/']);
  assert.equal(p.key(p.ids.compass,'Enter'),true);
  assert.deepEqual(p.opened,['/blog/harbour/']);
  assert.deepEqual(p.search('不存在的关键字'),[]);
  assert.match(p.ids.shelf.textContent,/没有找到/);
  p.saved.length = 0;
  p.window.dispatchEvent(new Event('naiwa:bookmarks'));
  assert.equal(p.ids['saved-count'].textContent,'管理本机常用链接');
  await setImmediate();
  assert.deepEqual(p.calls.map(c=>c.path),['/harbour.json']);
  assert.equal(p.feed.length,1);
});

test('offline leaves navigation, bookmarks and defaults intact and retries the RSS feed on reconnect', async () => {
  const p = page(offline);
  p.feed[0].finish(null,0);
  await setImmediate();
  assert.equal(p.ids.newest.textContent,'网络笔记、旅行与咖啡');
  assert.equal(p.probe.textContent,'查看服务器状态');
  p.ids.find.click();
  assert.deepEqual(p.search('手冲'),['https://brew.example/']);
  assert.deepEqual(p.search('服务器'),[probeUrl]);
  p.window.dispatchEvent(new Event('online'));
  assert.equal(p.feed.length,2);
  p.feed[1].finish([rssItem('已恢复','/blog/again/')]);
  assert.equal(p.ids.newest.textContent,'最新 · 已恢复');
  assert.deepEqual(p.search('恢复'),['/blog/again/']);
});

test('notices move into the open dialog, where a modal cannot cover or silence them', () => {
  const p = page(), toast = p.ids.toast;
  p.feed[0].finish(null,0);
  p.window.dispatchEvent(new Event('naiwa:coffee'));
  assert.ok(p.document.body.contains(toast));
  p.feed[1].finish(null,0);
  p.ids.explore.click();
  p.ids.shelf.querySelectorAll('button').find(b=>b.textContent==='随机读一篇').click();
  assert.ok(p.ids.compass.contains(toast));
  assert.equal(toast.textContent,'暂时读不到订阅，正在重试。');
});

test('a failed article list and a failed network report can be retried in place', async () => {
  const p = page(offline,'4');
  const button = name=>p.ids.shelf.querySelectorAll('button').find(b=>b.textContent===name);
  p.feed[0].finish(null,0);
  p.ids.explore.click();
  button('全部文章').click();
  assert.equal(p.feed.length,2);
  assert.match(p.ids.shelf.textContent,/正在读取文章/);
  assert.equal(button('重试'),undefined);
  p.feed[1].finish(null,0);
  assert.match(p.ids.shelf.textContent,/暂时无法读取文章列表/);
  button('重试').click();
  p.feed[2].finish([rssItem('已恢复','/blog/again/')]);
  assert.match(p.ids.shelf.textContent,/全部文章 · 1.*已恢复/);
  const reports = ()=>p.calls.filter(c=>c.path==='/network.json').length;
  p.window.dispatchEvent(new Event('naiwa:network'));
  await setImmediate();
  assert.match(p.ids.shelf.textContent,/暂时无法读取出口网络/);
  button('重试').click();
  assert.equal(reports(),2);
  // A report that fails after the visitor moved on must not touch the next view.
  p.ids.explore.click();
  await setImmediate();
  assert.equal(button('重试'),undefined);
});

test('probe degrades to the ordinary link for errors, stale or inconsistent summaries', async () => {
  const p = page();
  await setImmediate();
  const base = {total:3,online:2,at:Date.now()};
  assert.equal(p.probe.textContent,'3 / 3 节点在线');
  assert.equal(p.probe.dataset.ok,'true');
  const malformed = [{total:0},{total:2.5},{online:-1},{online:4},{online:'1'},{online:0.5},
    {at:undefined},{at:String(base.at)},{at:[base.at]},{at:base.at-121000},{at:base.at+125000}];
  for (const reply of [offline,()=>({ok:false}),()=>({ok:true,json:()=>{throw new Error();}}),
    ()=>ok(null), ...malformed.map(fields=>()=>ok({...base,...fields}))]) {
    await p.update(reply);
    assert.equal(p.probe.textContent,'查看服务器状态');
    assert.equal(p.probe.dataset.ok,undefined);
    await p.update(()=>ok(base));
    assert.equal(p.probe.textContent,'2 / 3 节点在线');
    assert.equal(p.probe.dataset.ok,'false');
  }
  assert.ok(p.calls.every(({path,options})=>path === '/harbour.json' && options.credentials === 'omit' &&
    options.cache === 'no-store' && options.redirect === 'error'));
});

test('late responses cannot replace a newer summary and hidden tabs stop refreshes', async () => {
  let finish;
  const p = page(()=>new Promise(resolve=>{finish=resolve;}));
  await p.update(ok);
  finish(ok({online:0,total:3,at:Date.now()}));
  await setImmediate();
  assert.equal(p.probe.textContent,'3 / 3 节点在线');
  p.document.hidden = true;
  await p.update(offline);
  assert.equal(p.calls.length,2);
});
