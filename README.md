# Hi, Naiwa · 维港日夜导航

在维港看天色、读游记、打开收藏。首页保留哪吒探针、个人博客和我的收藏三个入口。搜索栏下方可直达「旅行足迹」「访客地图」和「天气与节日」，右上角显示当地天气和网络摘要。按 **Ctrl + K**（Mac 上按 **⌘ K**）直接搜索，或点标题下的 **探索** 查看所有工具。

页面可以独立静态托管，无需登录或安装扩展。收藏、生日和风景偏好留在当前浏览器中。博客、探针、天气和访客数据可分别接入。数据暂缺时，首页仍可使用。

页脚的「站长登录」指向同源的 `/account/`。站长在本站登录后，导航页核实会话，再将入口切换到「站长中心」。只部署静态站时，请移除 `dist/index.html` 中的 `#owner-entry` 链接，或在同源接入[站长认证服务](SECURITY.md#站长登录)。

## 使用指南

### 找网站、读文章

| 功能 | 操作 |
| --- | --- |
| 手机导航 | 小屏优先为三个入口留出空间。向下滑动查看页脚统计，在横屏短窗口使用紧凑布局。 |
| 快捷搜索 | 输入网站名、域名、分类、文章标题、日期或功能关键词。按 ↑ 或 ↓ 移动，按 Enter 打开，按 Esc 退出。 |
| 我的收藏 | 新增 HTTPS 网址，给网站命名或分类。点星号置顶，拖动左侧手柄或聚焦手柄后按 ↑ ↓ 排序。置顶与普通收藏分别排序。 |
| 收藏备份 | 在「我的收藏」中导出 JSON。换浏览器后可导入这份备份，或选择浏览器导出的 HTML 书签。先看预览，再确认合并。已有网址优先，重复和无效条目会跳过。 |
| 最新博客 | 首页卡片显示最新标题。「探索」列出最近三篇，「全部文章」显示订阅源提供的文章。 |
| 随机阅读 | 点奶蛙身边的咖啡杯，或点「探索 → 随机读一篇」。有多篇文章时尽量避开上一篇。 |
| 探针摘要 | 卡片显示在线节点数和总数。点击进入完整看板。数据过期或无法获取时保留普通入口。 |

### 和奶蛙看维港

| 功能 | 操作 |
| --- | --- |
| 奶蛙互动 | 点奶蛙看它眨眼、挥手或喝咖啡，连续快点三次还有爱心。也可在「探索」里打招呼。 |
| 随机对话 | 奶蛙按香港时间回应，有时会聊到天气或节日。 |
| 四时段风景 | 点右上角的下拉箭头，在清晨、白昼、黄昏和深夜中选择。太阳或月亮按钮快速切换亮暗。 |
| 日出日落 | 选「自动」后，按维港固定坐标和香港日期估算日出日落。在「天气与节日」可查当天时间。 |
| 所在地天气 | 点首页的城市和气温，查看天气、更新时间（香港时间）或手动刷新。城市按网络出口估算，无需授权定位。代理、漫游和移动网络可能让结果偏到别处。 |
| 香港天气 | 天文台的天气资料会改变云雾、雨点和水面涟漪。点「天气与节日」查看气温和观测时间。 |
| 节日彩蛋 | 平安夜及圣诞节有飘雪，12 月 31 日最后一分钟有倒数，元旦和农历正月初一至初三有烟花。生日彩蛋可在「天气与节日」填写月日，例如 `08-16`。 |
| 隐藏互动 | 点摩天轮加速，点帆船鸣笛，夜间点月亮看流星雨。部分景物在竖屏下会被裁掉，可换横屏再试。 |
| 维港壁纸 | 在「探索 → 维港壁纸」选择白昼或夜色。电脑原图为 1672 × 941 WebP，手机竖版由浏览器裁切并导出为 1080 × 1920 PNG。页面背景优先使用体积更小的同名 AVIF，不支持的浏览器仍用 WebP。更换图片时两种格式一起更新。 |

点右上角的风景按钮可收起导航，再点一次或按 Esc 恢复。暂停按钮控制动画，帆船声仅在点船时合成。页面隐藏或背景离开视口时停止绘制。开启系统减少动态效果时，页面默认静止。

### 地图、网络和离线使用

| 功能 | 操作 |
| --- | --- |
| 旅行足迹 | 切换东亚和世界视图，点地点查看相关游记。站长可在 [maps.ts](src/maps.ts) 的 `trips` 中维护地点和文章路径。 |
| 访客地图 | 按国家和地区看累计人次。累计满 3 人次才显示，地图标记采用地区参考点。 |
| 我的网络 | 右上角的徽章显示网络名称和 IPv4 或 IPv6。点开详情才会获取出口地区和完整地址，地址默认隐藏，点「显示公网 IP」后可见。使用代理时，结果可能是代理出口。 |
| 安装到桌面 | 打开「探索 → 安装到桌面」，按浏览器提示操作。首次联网并成功缓存后，可离线查看首页和本机收藏。离线背景只保留看过的那一张，不会为缓存再下载一次。外站、博客与实时数据仍需要联网。 |

## 本地预览与构建

仓库提供已编译的 [dist](dist)。在仓库根目录运行以下命令并打开 [本地首页](http://127.0.0.1:8080/)。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

静态预览使用示例域名，不包含博客和 API，也不会自动应用生产安全响应头。开发使用 Node.js 22 或更新版本。可选的后端测试使用 Python 3 和标准库。

```sh
npm ci --ignore-scripts
npm run check
npm run build
npm test
python3 -B -m unittest discover -s tests -p 'test_*.py'
npm run site -- example.org status.example.org
```

直接使用预编译页面时，只需最后一条命令。前两个参数依次为首页域名和公开状态页域名。首页的 `www` 子域留给重定向。

如需显示 GitHub 主页和友链，改用下方命令。第三个参数为 GitHub 登录名，第四个为友链主机名。登录名限 1 至 39 个英文字母、数字或中间的单个连字符。所有域名只填主机名，不带协议、凭据、端口、路径、查询参数或片段。生成的外部链接使用 HTTPS 并在新窗口打开。

```sh
npm run site -- example.org status.example.org sample-user friend.example.net
```

不传可选参数时，生成页面会移除这两个入口。仅显示 GitHub 时省略第四个参数，仅显示友链时可用 `node scripts/configure.mjs example.org status.example.org "" friend.example.net` 保留第三个参数的空位。

若两个看板已分别用 Cloudflare Access 保护整个域名，且策略同时要求站长邮箱和奶蛙 OIDC 登录，可在命令末尾追加 `--boards` 和两个主机名，依次接入蜜罐看板与 OCI 看板。入口显示在首页快捷区，也可以在「探索」中搜索。页面只提供链接，不预取看板数据，访问权限由各自的 Cloudflare Access 策略控制。省略此选项会同时移除两个入口。

```sh
npm run site -- example.org status.example.org --boards honey.example.org oci.example.org
```

[配置脚本](scripts/configure.mjs) 只将允许发布的文件写入 `release/`，保留 [src](src) 和 `dist/` 中的示例地址。脚本拒绝覆盖已有的 `release/`，再次生成前先把上次输出单独备份。

## 部署

### 静态站与博客

1. 把 `release/` 中的文件放入新版本目录。按 [Caddy 示例](deploy/Caddyfile.example) 设置站点域名与根目录，或在托管平台应用 [等效响应头](dist/_headers)。示例监听回环地址，由外层 HTTPS 代理保留原始 Host。接入站长登录时，隧道应先匹配受保护的 `/account/owner` 及其子路径，再匹配其余账号路径，最后才转到静态站。
2. 若有博客，将博客构建输出放在同一版本的 `blog/` 下。按实际文件清单更新 [blog.caddy](deploy/blog.caddy)，包含 `/blog/rss.xml` 和 `/blog/archive/`。RSS 的文章链接应与首页规范域名同源，路径形如 `/blog/example-story/`，并提供标题和有效的发布日期。纯静态站可移除未接入的代理路由。
3. 第三阶段的完整首页使用 `data-stage="3"`。检查静态文件清单包含地图、安装脚本与样式、图标、`/manifest.webmanifest` 和 `/sw.js`。更新离线资源时，同步修改 [首页](dist/index.html) 的版本参数和 [服务工作线程](dist/sw.js) 的 `revision`。
4. 在配置目录执行 `caddy validate --config /path/to/Caddyfile --adapter caddyfile`，验证后再切换 `current` 软链接并启用匹配的配置。示例关闭了 Caddy 管理接口，配置变更需由进程管理器重新启动服务。只改静态文件时无须替换服务配置。

### 搜索收录与分享预览

[首页模板](dist/index.html) 提供中文标题和摘要、规范网址、博客 RSS 订阅入口及 `WebSite` 微数据。Open Graph 与 Twitter 卡片共用维港夜景图。配置时会用首页域名生成 HTTPS 规范网址、图片地址和站点地图地址。更换预览图时请一并核对图片尺寸、格式、替代文字及静态文件清单。

本站统一使用「奶蛙」和「奶蛙导航」。旧站名仅在首页搜索摘要中说明一次，并保留为 `WebSite` 的一个 `alternateName`。新增文案、分享卡片和桌面安装信息均使用现名。

按部署方式选择根路径 `/sitemap.xml` 的内容。

| 部署方式 | 根站点地图 |
| --- | --- |
| 独立导航站 | 直接发布 `release/sitemap.xml`，仅列出首页 `/`。 |
| 导航站与同源博客 | 让反向代理在 `/sitemap.xml` 返回博客构建的完整站点地图，包含导航首页、博客首页、归档、关于及已发布文章。更新文章时同步刷新这份地图。 |

两种方式都使用 `release/robots.txt` 中的同一条 `Sitemap` 声明。若入口已配置抓取规则，保留原有规则并合并声明。检查公网 `/robots.txt`、`/sitemap.xml` 及预览图均可直接读取，地图中的网址与各页面的规范网址一致。地图只列公开页面，不收录接口、个人收藏或草稿。

### 可选的同源数据服务

[harbour.py](deploy/harbour.py) 通过私有 Unix 套接字提供以下接口。站点可按需启用，由 Caddy 仅代理对应的路径。

| 路径 | 数据来源和缺失时的行为 |
| --- | --- |
| `/harbour.json` | 从本地公开探针快照提取节点总数、在线数和时间。后台约每 10 分钟向香港天文台读取一次天气，保留气温观测时间，超过 90 分钟的观测会失效。两部分可独立返回 `null`。前台页面约每分钟更新一次。 |
| `/network.json` | 首页徽章使用 `X-Naiwa-Network: summary`，只返回 `version`、`asn`、`operator`。页面在前台时每 5 分钟刷新，失败后 60 秒重试。打开详情才使用 `X-Naiwa-Network: 1` 请求完整出口地址。ASN 在本地 SQLite 中查询，缺少数据库时协议和详情中的地址仍可用。 |
| `/atlas.json` | 返回起算日期和累计满 3 人次的国家或地区。普通读取不会新增访客。记录规则见 [安全说明](SECURITY.md)。 |

在 Linux 上可按 [systemd 单元](deploy/naiwa-harbour.service) 部署。

1. 将服务脚本放到单元的 `ExecStart` 路径，默认是 `/opt/hinaiwa-nav/harbour/harbour.py`。脚本由管理员维护，服务以非特权身份运行。为服务和反向代理准备共用的套接字组（示例为 `nav-visits`）。若使用 [静态服务单元](deploy/navigation.service.example)，可在其 `[Service]` 段加入 `SupplementaryGroups=nav-visits`。
2. 安装该单元后执行 `systemctl daemon-reload` 和 `systemctl enable --now naiwa-harbour.service`。systemd 管理运行与状态目录。确认代理账户可连接 `/run/naiwa-harbour/harbour.sock`，服务账户可读取公开探针快照，状态目录仅供服务访问。
3. 探针发布者独立生成 `/run/naiwa-public/live.json`。`now` 是 Unix 毫秒时间戳，`nodes` 是非空数组，各项的 `on` 是布尔值。与服务时间相差超过 18 秒的快照不参与统计。配置首页的探针链接不会自动创建快照。
4. 若需要网络名称，运行 [索引构建脚本](deploy/build-asn.py)。有目标目录写权限的维护账户可用以下任一方式更新。第一种下载整份 IPtoASN 数据，第二种从本地 TSV 或 gzip 文件读取。

```sh
python3 -I -B deploy/build-asn.py --output /var/lib/naiwa-harbour/asn.sqlite3
python3 -I -B deploy/build-asn.py --input /path/to/ip2asn-combined.tsv.gz --output /var/lib/naiwa-harbour/asn.sqlite3
```

构建器完成校验后才替换旧索引。服务只读该文件，更新周期由维护者决定。出口网络与访客地图依赖可信入口提供的客户端地址和国家码，接入前请核对 [代理配置](SECURITY.md#代理与服务)。

### 可选的所在地天气

首页天气卡片通过 `/local-weather.json` 显示出口所在城市附近的天气。维港背景、日出日落和「天气与节日」仍按香港资料呈现。前台页面约每 15 分钟刷新一次，切到后台会暂停。若当地天气不可用，卡片会将天文台资料标为「香港备用天气」。两处都没有可用资料时，卡片显示「天气待更新」，稍后自动重试。

1. 按 [代理与服务](SECURITY.md#代理与服务) 限制入口，仅允许可信 CDN 代理访问。将 [weather_server.py](deploy/weather_server.py)、[local_weather.py](deploy/local_weather.py) 和 [build-city.py](deploy/build-city.py) 安装在 `/opt/hinaiwa-nav/harbour/`，仅允许管理员修改。准备上文的 `nav-visits` 组。
2. 使用有写权限的维护账户执行下面的城市库构建命令。默认输出到 `/var/lib/naiwa-harbour/city.sqlite3`，为新文件另留约 1 GB 空间。确保服务账户能进入目录并只读数据库。
3. 将 [天气服务单元](deploy/naiwa-local-weather.service) 安装到 `/etc/systemd/system/`，执行 `systemctl daemon-reload` 和 `systemctl enable --now naiwa-local-weather.service`。按 [Caddy 示例](deploy/Caddyfile.example) 将 `/local-weather.json` 转发至 `/run/naiwa-local-weather/weather.sock`。确认首页能显示天气及来源，测试环境可暂停天气服务检查备用提示。

在初始化或手动更新时运行以下命令。构建器从 [DB-IP City Lite 下载页](https://db-ip.com/db/download/ip-to-city-lite) 读取最新月版链接，下载整份压缩数据，核对解压后 CSV 的 SHA1SUM 和记录数。SQLite 检查通过后才原子替换文件，失败时保留旧库。每次查询会重新打开索引，更新后无需重启。项目未安装定时更新任务。

```sh
python3 -I -B /opt/hinaiwa-nav/harbour/build-city.py
```

也可在命令末尾加 `--input /path/to/dbip-city-lite.csv.gz` 导入已自行核验的 CSV 或 gzip 文件。转换时会省略无法定位的地址段，仓库不分发城市库。

定位数据来自 [DB-IP](https://db-ip.com/)，当地天气来自 [Open-Meteo](https://open-meteo.com/)，均按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。页面对地名和天气描述做本地化，按显示精度取整气温，发布时保留来源链接、许可和改动说明。示例使用的 [Open-Meteo 免费接口](https://open-meteo.com/en/terms) 仅限非商业用途，商业部署需另行接入合适的服务。

### 可选的页脚统计

`/visitors.json` 由另一项服务提供，仓库仅包含前端和反向代理示例。返回的 `online`、`today`、`total` 均应是非负整数。打开页面先读取，连续可见 5 秒后才发送计数请求，随后每 30 秒更新，页面隐藏时暂停。接口不可用时自动隐藏统计条。

原配套服务以最近 90 秒的有效请求估算在线人数，按香港日期、来源 IP、浏览器系列及主版本和系统类别做每日去重。访客地图另行统计，两处数字可能不同。部署时核对套接字路径和各站点的存储目录。

### 验收与回滚

检查首页三个入口、搜索、收藏导入预览、天气、探针、RSS 与地图。确认断网可重开已缓存的首页，失效数据不会被显示成节点离线。回滚时恢复上一个版本目录和相应的代理配置。若需要更新浏览器里的离线副本，随回滚版本重新发布对应的 `sw.js`。GitHub 提交不会自动更新服务器。

## 许可

原创代码按 [MIT](LICENSE) 发布。美术、品牌、地图、气象和网络数据的来源及使用范围见 [第三方说明](THIRD_PARTY_NOTICES.md)。
