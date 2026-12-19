import { readFileSync, writeFileSync } from 'node:fs';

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
if (home === status) {
  console.error('首页和探针需要使用不同的域名。');
  process.exit(1);
}

const index = new URL('../dist/index.html', import.meta.url);
const shortcuts = new URL('../src/shortcuts.ts', import.meta.url);
const html = readFileSync(index, 'utf8');
const source = readFileSync(shortcuts, 'utf8');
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
writeFileSync(index, page);
writeFileSync(shortcuts, ts);
console.log('域名已更新。请运行 npm run build 重新编译。');
