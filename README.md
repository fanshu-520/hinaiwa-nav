# Hi, Naiwa · 奶娃导航

简体中文个人导航页，包含哪吒探针入口、个人博客和浏览器本地收藏。右上角的按钮可隐藏导航，单独欣赏维港夜景。按 Esc 可恢复导航。

## 技术栈

| 层次 | 实现 |
| --- | --- |
| 页面 | HTML5、CSS Grid、Flexbox、响应式媒体查询和 SVG 图标 |
| 交互 | 原生 TypeScript 7.0.2，严格类型检查，编译目标为 ES2022 |
| 动效 | Canvas 2D 绘制星光、流星和水面反光，CSS 负责入场及按钮反馈 |
| 图片 | WebP 夜景，SVG 站标和像素图标 |
| 收藏 | 原生 dialog、URL API、localStorage，多标签页同步 |
| 托管 | Oracle Cloud ARM64 Linux VPS、Caddy、systemd、Cloudflare Tunnel |
| 入口 | Cloudflare DNS、HTTPS、WAF 自定义规则、www 永久重定向 |

站点没有服务端业务接口，也不需要数据库。Node.js 和 TypeScript 仅用于本地构建。页面不可见时暂停画布，系统开启减少动态效果时停用装饰动画。

## 本地预览

仓库已包含编译后的 dist。用任意静态 HTTP 服务将 dist 作为网站根目录。示例命令如下。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

打开 http://127.0.0.1:8080/ 。本地预览服务器不会自动应用部署模板中的 HTTP 安全响应头。

## 构建

使用 Node.js 22 或兼容版本。仓库中的域名已替换为示例值。以下命令会改写本地首页和收藏框的示例地址。请用自己的首页域名和公开探针域名替换命令中的两个参数。

```sh
npm install
node scripts/configure.mjs example.org status.example.org
npm run check
npm run build
```

脚本只接受域名，不接受协议、端口、路径或用户信息。不要提交含生产域名的本地配置。修改脚本和样式后，请同步更新首页引用的缓存版本参数。个人博客使用 /blog/ 独立路径，在新标签页打开。先从私有博客项目构建站点，把博客 dist 的内容复制到网站根目录的 blog 子目录。将每次构建生成的 blog.caddy 放在 Caddyfile 旁，替换 deploy 中的示例白名单。

## 部署与回滚

1. 将 dist 中的公开文件部署到新版本目录，检查文件校验值。将 /srv/navigation/current 指向完成检查的新版本。仅发布前端文件，不上传源码、凭据或仓库目录到网站根目录。
2. deploy 中的文件是示例。单独准备 Caddy，修改示例域名、回环端口和目录。用 caddy validate 检查配置，以 systemd 的独立低权限用户运行。Caddy 已设置响应头，部署到 Caddy 时无需将 _headers 当作网页文件提供。
3. 通过 Cloudflare Tunnel 把两个域名映射到回环地址，保留正确的 Host。启用 HTTPS，配置 www 到主域的 301 跳转并保留路径和查询参数。WAF 规则仅作用于这两个网站域名，允许 GET 和 HEAD，并排除 Cloudflare 自用的 /cdn-cgi/ 路径。
4. 从外部核对首页、资源加载、博客入口、收藏和安全头。出现问题时，将 current 原子切回上一版本。仓库代码不会自动同步到生产服务器。

## 安全及隐私

- 收藏只保存在当前浏览器的同源存储中。清除站点数据会删除收藏。请勿保存带密钥、令牌或私人信息的链接。
- 保存和读取收藏时都验证 HTTPS 地址，拒绝内嵌账号密码。用户输入通过 textContent 显示。外部链接启用 noopener 和 noreferrer。
- 采用同源脚本和样式、严格 CSP、HSTS、禁止嵌入、限制权限及禁止 MIME 嗅探。没有第三方脚本或统计服务。
- 本副本使用占位域名和部署示例，不包含生产 IP、主机标识、真实端口、云账户和隧道标识、访问凭据、原始参考图、日志或个人收藏数据。

hinaiwa版权所有
