import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Usage: node scripts/configure.mjs example.org status.example.org
const args = process.argv.slice(2);
function hostname(raw) {
  if (!raw || raw.length > 253 || !/^[a-z0-9.-]+$/i.test(raw)) return false;
  const labels = raw.split('.');
  if (labels.length < 2 || !/^[a-z]{2,63}$/i.test(labels.at(-1))) return false;
  if (!labels.every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s))) return false;
  try { return new URL('https://' + raw).hostname === raw.toLowerCase(); }
  catch { return false; }
}
if (args.length !== 2 || !args.every(hostname)) {
  console.error('请输入两个域名，不带协议、端口或路径。例如 node scripts/configure.mjs example.org status.example.org');
  process.exit(1);
}
const [home, status] = args.map(value => value.toLowerCase());
if (home === status || 'www.' + home === status) {
  console.error('首页和探针需要使用不同的域名。');
  process.exit(1);
}

// Limit the public output to a known set of files. Never edit the versioned template.
const base = fileURLToPath(new URL('../', import.meta.url));
const output = join(base, 'release');
if (existsSync(output)) throw new Error('release/ 已存在。请先移动上次生成的目录，以免覆盖。');
const files = [
  'index.html', '_headers', 'main.css', 'shortcuts.css', 'main.js', 'shortcuts.js',
  'scene.js', 'scene.css', 'portal.js', 'portal.css',
  'maps.js', 'maps.css', 'install.js', 'install.css', 'sw.js', 'manifest.webmanifest',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/world.svg',
  'assets/harbour.webp', 'assets/harbour-day.webp', 'assets/naiwa.svg', 'assets/hi.svg', 'assets/icons.svg'
];
for (const dir of ['dist', 'dist/assets']) {
  if (!lstatSync(join(base, dir)).isDirectory()) throw new Error('需要真实的模板目录');
}
const content = new Map(files.map(file => {
  const path = join(base, 'dist', file);
  if (!lstatSync(path).isFile()) throw new Error('只允许常规静态文件');
  return [file, readFileSync(path)];
}));
const html = content.get('index.html').toString('utf8');
const source = content.get('shortcuts.js').toString('utf8');
const dot = home.indexOf('.');
function replaceOne(text, pattern, value) {
  if ([...text.matchAll(pattern)].length !== 1) throw new Error('未找到唯一的域名配置项，请检查模板。');
  return text.replace(pattern, () => value);
}
let page = replaceOne(html, /(?<=<link rel="canonical" href="https:\/\/)[a-z0-9.-]+(?=\/")/gi, home);
page = replaceOne(page, /(?<=<a class="tile probe" href="https:\/\/)[a-z0-9.-]+(?=\/")/gi, status);
page = replaceOne(page, /(?<=>)[a-z0-9-]+<span>\.[a-z0-9.-]+<\/span>(?=<\/div>)/gi,
  home.slice(0, dot) + '<span>' + home.slice(dot) + '</span>');
const ts = replaceOne(source, /(?<=placeholder: 'https:\/\/)[a-z0-9.-]+(?=')/gi, home);
content.set('index.html', page);
content.set('shortcuts.js', ts);
const stage = mkdtempSync(join(base, 'release-tmp-'));
mkdirSync(join(stage, 'assets'));
for (const [file, bytes] of content) writeFileSync(join(stage, file), bytes, {flag: 'wx'});
renameSync(stage, output);
console.log('已生成 release/。请核对后仅发布其中的静态文件。');
