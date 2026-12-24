import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// Usage: node scripts/configure.mjs example.org status.example.org [github-login [friend.example.org]] [--boards honey.example.org oci.example.org]
const args = process.argv.slice(2);
function hostname(raw) {
  if (!raw || raw.length > 253 || !/^[a-z0-9.-]+$/i.test(raw)) return false;
  const labels = raw.split('.');
  if (labels.length < 2 || !/^[a-z]{2,63}$/i.test(labels.at(-1))) return false;
  if (!labels.every(s => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(s))) return false;
  try { return new URL('https://' + raw).hostname === raw.toLowerCase(); }
  catch { return false; }
}
let honey, oci;
if (args.at(-3) === '--boards') {
  [, honey, oci] = args.splice(-3);
  if (![honey, oci].every(hostname) || honey.toLowerCase() === oci.toLowerCase()) {
    console.error('请提供两个不同的看板域名。');
    process.exit(1);
  }
}
const [, , login, friend] = args;
if (args.length < 2 || args.length > 4 || !args.slice(0, 2).every(hostname)
    || (friend !== undefined && !hostname(friend))) {
  console.error('请输入首页和探针域名，可追加 GitHub 登录名和友链域名。域名不带协议、端口或路径。');
  process.exit(1);
}
if (login !== undefined && !(login === '' && friend !== undefined) &&
    (login.length > 39 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(login))) {
  console.error('GitHub 登录名仅限 1 至 39 位英文字母、数字及中间的单个连字符。');
  process.exit(1);
}
const [home, status] = args.slice(0, 2).map(value => value.toLowerCase());
if (home === status || 'www.' + home === status) {
  console.error('首页和探针需要使用不同的域名。');
  process.exit(1);
}

// Limit the public output to a known set of files. Never edit the versioned template.
const base = fileURLToPath(new URL('../', import.meta.url));
const output = join(base, 'release');
if (existsSync(output)) throw new Error('release/ 已存在。请先移动上次生成的目录，以免覆盖。');
const files = [
  'index.html', '404.html', '_headers', 'main.css', 'shortcuts.css', 'main.js', 'shortcuts.js',
  'scene.js', 'scene.css', 'portal.js', 'portal.css', 'local-weather.css', 'local-weather.js', 'local-network.js',
  'maps.js', 'maps.css', 'install.js', 'install.css', 'sw.js', 'manifest.webmanifest',
  'assets/icon-192.png', 'assets/icon-512.png', 'assets/world.svg',
  'assets/harbour.avif', 'assets/harbour-day.avif', 'assets/harbour.webp', 'assets/harbour-day.webp', 'assets/naiwa.svg', 'assets/hi.svg', 'assets/icons.svg'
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
function optionalLink(text, placeholder, destination) {
  const links = [...text.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)]
    .filter(([link]) => link.slice(0, link.indexOf('>')).match(/\shref="([^"]+)"/)?.[1] === placeholder);
  if (links.length !== 1) throw new Error('未找到唯一的可选链接，请检查模板。');
  const [link] = links[0];
  if (!destination) return text.replace(link, '');
  const tag = link.slice(0, link.indexOf('>'));
  if (!/\starget="_blank"/.test(tag) || !/\srel="noopener noreferrer"/.test(tag)) {
    throw new Error('外部链接需要使用安全的新窗口设置。');
  }
  return text.replace(link, () => link.replace('href="' + placeholder + '"', 'href="' + destination + '"'));
}
let page = replaceOne(html, /(?<=<link rel="canonical" href="https:\/\/)[a-z0-9.-]+(?=\/")/gi, home);
page = replaceOne(page, /(?<=<link itemprop="url" href="https:\/\/)[a-z0-9.-]+(?=\/")/gi, home);
page = replaceOne(page, /(?<=<meta property="og:url" content="https:\/\/)[a-z0-9.-]+(?=\/")/gi, home);
page = replaceOne(page, /(?<=<meta property="og:image" content="https:\/\/)[a-z0-9.-]+(?=\/assets\/harbour\.webp")/gi, home);
page = replaceOne(page, /(?<=<meta name="twitter:image" content="https:\/\/)[a-z0-9.-]+(?=\/assets\/harbour\.webp")/gi, home);
page = replaceOne(page, /(?<=<a class="tile probe" href="https:\/\/)[a-z0-9.-]+(?=\/")/gi, status);
page = optionalLink(page, 'https://github.com/', login && 'https://github.com/' + login);
page = optionalLink(page, 'https://friend.example.org/', friend && 'https://' + friend.toLowerCase() + '/');
page = optionalLink(page, 'https://honey.example.org/', honey && 'https://' + honey.toLowerCase() + '/');
page = optionalLink(page, 'https://oci.example.org/', oci && 'https://' + oci.toLowerCase() + '/');
if (!honey) page = replaceOne(page, /<div class="direct boards"[^>]*>\s*<\/div>/g, '');
page = replaceOne(page, /(?<=>)[a-z0-9-]+<span>\.[a-z0-9.-]+<\/span>(?=<\/div>)/gi,
  home.slice(0, dot) + '<span>' + home.slice(dot) + '</span>');
const ts = replaceOne(source, /(?<=placeholder: 'https:\/\/)[a-z0-9.-]+(?=')/gi, home);
content.set('index.html', page);
content.set('shortcuts.js', ts);
// The standalone build owns only the canonical home page. A combined site can
// serve the blog publisher's full URL set at the same public sitemap path.
const rootURL = 'https://' + home + '/';
content.set('robots.txt', 'Sitemap: ' + rootURL + 'sitemap.xml\n');
content.set('sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  '  <url><loc>' + rootURL + '</loc></url>',
  '</urlset>',
  ''
].join('\n'));
const stage = mkdtempSync(join(base, 'release-tmp-'));
mkdirSync(join(stage, 'assets'));
for (const [file, bytes] of content) writeFileSync(join(stage, file), bytes, {flag: 'wx'});
renameSync(stage, output);
console.log('已生成 release/。请核对后仅发布其中的静态文件。');
