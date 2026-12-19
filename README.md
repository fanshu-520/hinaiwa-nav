# Hi, Naiwa · 维港日夜导航

一个打开就能使用的静态起始页。香港时钟、探针入口、博客和本机收藏都在首页。向下滚动时，入口依次浮起。按右上角的全屏图标可收起导航，按 Esc 恢复。

白天有云和海鸥，夜里有流星与城市灯火。渡轮、海面反光和摩天轮随画面比例定位。右上角可暂停动效，偏好保存在本机，与同源博客共用。页面不可见或背景离开视口时会停止绘制，系统开启减少动态效果时默认静止。

主题默认按设备当地时间切换，07:00 开启亮色，19:00 开启深色。点太阳或月亮可立即切换并记住选择。点旁边的下拉箭头可恢复自动模式。主题偏好保存在本机 `localStorage` 的 `hinaiwa-theme` 中，同源博客可共用。页面时钟始终显示香港时间。

浏览器无需安装扩展。没有数据库、登录服务或运行时第三方脚本。收藏保存在当前浏览器中，不会上传，也不会跨设备同步。

## 30 秒预览

仓库提供已编译的 `dist/`。用 Python 3 启动本地预览。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

打开 [本地首页](http://127.0.0.1:8080/)。预览使用示例域名，博客和探针要另外部署。Python 预览服务不加载生产安全响应头。

## 配置自己的站点

使用 Node.js 22 或更新版本。直接使用预编译页面时，只需执行最后一条命令。修改过 TypeScript 时按顺序执行全部命令。

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm test
npm run site -- example.org status.example.org
```

两个参数依次为首页域名和公开状态页域名。只填写域名，不带协议、端口或路径。首页的 `www` 子域保留给重定向。部署前请替换品牌和图像，或取得相应授权。

| 目录 | 用法 |
| --- | --- |
| [src](src) | 修改时钟、夜景与收藏功能的 TypeScript 源码 |
| [dist](dist) | 版本控制中的静态模板，保留示例地址 |
| `release/` | 本地生成的站点，仅含允许发布的文件，已从 Git 排除 |
| [deploy](deploy) | Caddy、systemd 和博客静态路由示例 |

**旧版升级**　现在先编译，再配置域名。配置脚本只生成 `release/`，不会把真实地址写回源码或 `dist/`。重新生成前先把已有的 `release/` 移到单独的备份目录。发布脚本若原先读取 `dist/`，请改为读取 `release/`。

## 部署与回滚

1. 只上传 `release/` 中的文件到一个新版本目录。用 [Caddy 示例](deploy/Caddyfile.example) 时，在仓库外设置真实域名、回环端口和站点根目录。普通静态托管平台需要支持 `_headers` 或另行配置同等响应头。
2. 如需博客，将博客构建输出复制到该版本的 `blog/` 下，使用本次生成的文件清单替换 [blog.caddy](deploy/blog.caddy)。不使用博客时，可移除 `dist/index.html` 中的博客入口并重新生成站点。
3. 先用 `caddy validate --config /path/to/Caddyfile --adapter caddyfile` 检查配置，再切换 `current` 软链接。示例只监听回环，外层 HTTPS 代理需要保留 Host。静态服务账户仅需读取站点文件。
4. 升级时请把 `/assets/harbour-day.webp` 加入 Caddy 静态文件白名单。验证时钟、主题切换、风景模式、外链和收藏，核对安全响应头。需要回滚时恢复旧版目录与匹配的 Caddy 配置。GitHub 提交不会触发线上部署。

运行 `npm test` 可离线检查域名限制、发布隔离和响应头一致性。更多说明见 [SECURITY.md](SECURITY.md)。

## 许可

原创代码使用 [MIT](LICENSE)。站名、美术、图标和第三方工具的授权范围见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
