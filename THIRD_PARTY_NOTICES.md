# 代码、素材与数据来源

[MIT 许可证](LICENSE) 适用于本项目的原创程序代码，包括 TypeScript、编译生成的应用脚本、样式、页面结构、配置工具和部署示例。

## 站点素材

| 内容 | 来源及范围 |
| --- | --- |
| 站名、奶蛙形象、维港日夜图、字标、图标和个性化文案 | 权利归各自权利人。发布衍生站点时请换成自有或获授权的资源。这些内容不包含在本项目的 MIT 许可中。 |
| 桌面图标与壁纸 | 两种尺寸的 PNG 图标从 [naiwa.svg](dist/assets/naiwa.svg) 导出。手机壁纸由浏览器基于相应的日景或夜景 WebP 原图裁切。原素材的权利范围保持不变。 |
| 世界陆地轮廓、地区标记 | [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) 以公有领域方式提供地图数据。[world.svg](dist/assets/world.svg) 使用简化的等距圆柱投影陆地轮廓。[maps.ts](src/maps.ts) 的地区参考点取自 Admin 0 数据，部分岛屿和地区做过显示调整。 |
| 帆船鸣笛 | 由浏览器 Web Audio 在点击时合成，没有打包第三方录音。 |

## 数据与计算

- **天气与历法**　天气资料由香港特别行政区政府香港天文台经 [DATA.GOV.HK](https://data.gov.hk/en/terms-and-conditions) 提供。相关数据的知识产权归香港特别行政区政府及相关机构所有。使用及再发布时请保留来源和权利归属说明，并遵守所链接的使用条款。[后端](deploy/harbour.py) 读取[香港天文台开放数据](https://www.hko.gov.hk/en/abouthko/opendata_intro.htm)，参照[天气图标说明](https://www.hko.gov.hk/en/textonly/explain/wxicon.htm) 归纳天气类别。场景为艺术化呈现。2027 年春节日期参照[香港天文台公历与农历对照表](https://www.hko.gov.hk/en/gts/time/calendar/pdf/files/2027e.pdf)。
- **日出日落**　[场景计算](src/scene.ts) 参考美国国家海洋和大气管理局（NOAA）的[太阳位置公式](https://gml.noaa.gov/grad/solcalc/solareqns.PDF)，使用维港固定坐标估算。
- **网络名称**　可选的 ASN 索引使用 Frank Denis 维护的 [IPtoASN](https://iptoasn.com/) IPv4 与 IPv6 合并数据，源数据按 [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/) 提供。仓库包含[构建工具](deploy/build-asn.py)，不包含数据集或索引文件。访客地区来自受信任入口提供的国家或地区代码。
- **博客和探针**　订阅内容、旅游文章和探针数据由部署者自行提供。本仓库未随附博客应用、外部监控系统或页脚统计服务。示例链接不授予相关项目或品牌的使用权。

## 工具

TypeScript 及对应平台的编译器仅在开发时使用，沿用上游 [Apache-2.0 许可证](https://github.com/microsoft/TypeScript/blob/main/LICENSE.txt)。版本与校验值见 [锁文件](package-lock.json)。Node.js、Python、SQLite、Caddy 和 systemd 由部署者按需安装，沿用各自上游许可。
