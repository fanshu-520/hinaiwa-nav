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
function page(respond = ok, stage = '3') {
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
  ids.newest.textContent = '网络笔记、旅行与咖啡';
  const selectors = {'link[rel="canonical"]':{href:canonical},'a.probe':{href:probeUrl},'.quick':{},kbd:{}};
  const document = Object.assign(new EventTarget(), {
    documentElement:{dataset:{stage}}, hidden:false,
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
    naiwaSolarPeriod:()=>({sunrise:390,sunset:1095}),
    fetch:async (path, options)=>{
      calls.push({path,options});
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
