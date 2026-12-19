import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the shipped parser, normalization and sorting without browser privileges.
const file = readFileSync(new URL('../dist/shortcuts.js', import.meta.url), 'utf8');
const helpers = file.split("const trigger = document.getElementById('shortcuts')")[0];
assert.ok(helpers.length < file.length);
const {parseFile, normalize, move, backup, restorable} = runInNewContext(
  helpers + 'return {parseFile,normalize,move,backup,restorable};})();', {URL,Blob});
const plain = data => JSON.parse(JSON.stringify(data));

test('legacy arrays and versioned backups round-trip without losing order, names or pins', () => {
  const legacy = [{url:'EXAMPLE.com', name:'主页'}, {url:'https://sub.example.org/', name:''}];
  const data = normalize(parseFile(JSON.stringify(legacy))).items;
  assert.deepEqual(plain(data[0]), {url:'https://example.com/', name:'主页', group:'', pinned:false});
  Object.assign(data[1], {group:'阅读', pinned:true});
  const restored = normalize(parseFile(JSON.stringify({version:1, bookmarks:data}))).items;
  assert.deepEqual(plain(restored), plain([data[1], data[0]]));
  assert.throws(() => parseFile('{"version":2,"bookmarks":[]}'));
  assert.throws(() => parseFile('not a backup'));
});

test('browser export preserves folders and entities, ignores markup and rejects unsafe schemes', () => {
  const entries = parseFile(
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<DL><p><DT><H3 ADD_DATE="42">A &amp; B</H3>\n<DL><p>' +
    '<DT><A HREF="https://EXAMPLE.com/?one=1&amp;two=2" ICON="data:fake">Hi &#x2615;</A>' +
    "<DT><A HREF='https://example.org'>Example</A>" +
    '<DT><A HREF="javascript:alert(1)">Bad</A><IMG SRC="https://third.example.org/">' +
    '<DT><A HREF="http://example.org/">Old</A></DL><p><a href="https://another.example/">Other</a></DL>');
  const result = normalize(entries);
  assert.deepEqual(plain(result.items[0]), {
    url:'https://example.com/?one=1&two=2', name:'Hi ☕', group:'A & B', pinned:false
  });
  assert.equal(result.items[1].group, 'A & B');
  assert.equal(result.items[2].group, '');
  assert.equal(result.skipped, 2);
  assert.equal(result.items.length, 3);
  assert.throws(() => parseFile('<html><script>alert(1)</script></html>'));
});

test('merge preview is non-destructive and deduplicates canonical URLs within and across sets', () => {
  const current = normalize([{url:'example.org', name:'Existing'}]).items;
  const raw = ['example.org/', 'new.example.org', 'https://NEW.example.org:443/',
    'https://user:secret@example.org/', 'data:text/html,bad', 'https://example.org/%0d',
    'https://user@domain.example/', 'https://example.org/\u202e', 'file:///etc/passwd'];
  const result = normalize(raw.map(url => ({url, name:'New'})), current);
  assert.equal(current.length, 1);
  assert.equal(current[0].name, 'Existing');
  assert.equal(result.duplicate, 2);
  assert.equal(result.skipped, 6);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].url, 'https://new.example.org/');
});

test('sort within each pin section in either direction', () => {
  const a = {pinned:true}, b = {pinned:false}, c = {pinned:false};
  const items = [a, b, c];
  assert.equal(move(items, b, a), false);
  assert.equal(move(items, b, c), true);
  assert.equal(items[2], b);
  assert.equal(move(items, b, c), true);
  assert.equal(items[1], b);
  assert.equal(move(items, {}, c), false);
});

test('the merged collection must fit import limits, including UTF-8 and unpinning', async () => {
  const item = {url:'https://example.org/', name:'奶蛙', group:'旅行', pinned:true};
  const serialized = await backup([item]).text();
  assert.equal(serialized, JSON.stringify({version:1, bookmarks:[item]}));
  assert.deepEqual(plain(normalize(parseFile(serialized)).items), [item]);
  assert.equal(restorable(Array(50001).fill(item)), false);
  const bytes = Buffer.byteLength(JSON.stringify(item)) + 2; // comma and possible unpin
  const capacity = Math.floor((12 * 1024 * 1024 - backup([]).size + 1) / bytes);
  const long = {...item,url:item.url + 'a'.repeat(1800)};
  const limit = Math.floor((12 * 1024 * 1024 - backup([]).size + 1) / (bytes + 1800));
  assert.ok(capacity > 50000 && limit < 50000);
  assert.equal(restorable(Array(limit).fill(long)), true);
  assert.equal(restorable(Array(limit + 1).fill(long)), false);
});

test('choosing another file immediately invalidates the previous merge, including failed reads', async () => {
  const nodes = [];
  const createElement = tag => {
    const node = {tag, events:{}, classList:{toggle(){}}, setAttribute(k,v){this[k] = v;},
      addEventListener(name,fn){this.events[name]=fn;}, removeAttribute(){}, append(){}, focus(){}, reset(){}};
    nodes.push(node);
    return node;
  };
  const window = {addEventListener(){}};
  const document = {getElementById:()=>createElement('button'), createElement, body:createElement('body')};
  runInNewContext(file, {URL,Blob,document,window,localStorage:{getItem:()=>null}});
  const picker = nodes.find(node=>node.type==='file');
  const confirm = nodes.find(node=>node.textContent==='确认合并');
  const preview = nodes.find(node=>node.class==='nw-preview');
  const choose = (text, size=100) => {
    picker.files=[{size,text}];
    return picker.events.change();
  };
  const valid = async () => '[{"url":"https://example.org","name":"One"}]';
  for (const [read,size] of [[async()=>'{',1], [valid,13*1024*1024], [async()=>{throw Error();},1]]) {
    await choose(valid);
    assert.equal(confirm.disabled,false);
    const next = choose(read,size);
    assert.equal(confirm.disabled,true);
    assert.equal(preview.hidden,true);
    await next;
    confirm.events.click();
    assert.equal(window.naiwaBookmarks.read().length,0);
    assert.equal(confirm.disabled,true);
  }
});
