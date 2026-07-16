<div align="center">

# 📊 抖音经营数据采集器

**把你自己抖音账号的后台经营数据（播放/完播率/粉丝画像/投放/评价）采下来，喂给你自己的系统或 AI 分析。**

只采你登录的自己账号 · 数据发到你指定的地址 · 自带本地接收器开箱即用

[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e.svg)](LICENSE)
[![Chrome MV3](https://img.shields.io/badge/Chrome%20%2F%20Edge-MV3-4c8dff.svg)](#-安装插件)
[![Download](https://img.shields.io/badge/⬇_下载即用-Releases-2ee6d6.svg)](../../releases)

</div>

---

## 它解决什么问题

抖音创作者中心的后台数据（完播率、粉丝画像、流量来源、千川投放……）**只能在网页里看，没有 API、没有导出**。想做数据复盘、想让 AI 结合真实数据给经营建议，数据先得拿出来。

这个插件在你**正常浏览自己后台**的时候，把页面加载的接口数据原样捕获，发送到**你自己指定的接收端**：

| 采集范围（弹窗里按需开关） | 内容 |
|---|---|
| 🎬 创作者中心 | 作品数据、完播率、粉丝画像、流量分析等经营数据 |
| 💰 巨量千川 | 投放数据 |
| 🛍 抖店评价 | 自家店铺评价（也支持采集竞品商品公开评论） |

- ✅ **只采你自己登录浏览到的数据**，不碰别人的账号
- ✅ **数据去向你说了算**：发给自带的本地接收器（存你电脑上），或你自己的服务器
- ✅ token 鉴权，配置存本机浏览器

## 🚀 快速开始（5 分钟全链路跑通）

### ① 启动接收端（自带，零依赖）

```bash
git clone https://github.com/fxl1209739475-fxl/douyin-creator-data-collector.git
cd douyin-creator-data-collector/server-example
node server.mjs 8000 my-secret-token
```

数据会按类型落盘到 `server-example/data/*.jsonl`（JSON Lines，Excel / pandas / AI 都能直接吃）。

### ② 安装插件

1. 去 [Releases](../../releases) 下载 zip 解压（或直接用克隆下来的仓库目录）
2. 浏览器打开 `chrome://extensions`（Edge 是 `edge://extensions`）→ 开「开发者模式」
3. 「加载已解压的扩展程序」→ 选插件文件夹
4. 点工具栏插件图标，填：系统地址 `http://localhost:8000`、token `my-secret-token` → 「测试连接」→ ✅ → 勾选要采集的范围 → 「保存配置」并启用

### ③ 开始采集

正常登录并浏览你的**抖音创作者中心 / 千川 / 抖店后台**——你翻到哪页，数据就采到哪页。接收器控制台每收到一条会打一行 ✔。

## 🔌 对接你自己的系统

接收端只需实现两个 POST 接口（鉴权头 `X-Ingest-Token`）：

```
POST /api/self-data/ingest   # 经营/投放数据
body: { kind, source, source_url, payload, captured_at }

POST /api/reviews/ingest     # 评价数据
body: { scope, source_url, site, payload, captured_at }
```

`payload` 是后台接口的原始 JSON 响应文本，字段最全，怎么解析你说了算。`server-example/server.mjs`（50 行）就是最小实现，照抄改造即可。

> 接收端不在 localhost？把 `manifest.json` 里 `host_permissions` 的 `http://localhost:8000/*` 改成你的服务器地址（一行），重新加载插件。

## ⚠️ 使用边界（认真读）

- 本插件定位是**自有数据导出工具**：只采集你登录后本来就能在浏览器里看到的自己账号的数据
- 请勿用于抓取他人账号非公开数据；被采集平台改版可能导致部分接口失效——**失效了开 Issue 告诉我，我会跟进适配**
- 数据从你的浏览器直发你配置的地址，本项目不经手、不上传任何第三方

## 💬 欢迎提意见！这个项目会持续维护

这个插件是我自己的「流量引擎」经营分析系统的开源采集端，**每天都在真实使用，我会持续修改和更新**。

- 🐛 某个页面采不到 / 平台改版失效 → [提 Bug](../../issues)，带上页面路径
- 💡 想支持新的数据页面 / 新平台 → [提建议](../../issues)
- 🔧 代码就 6 个文件，PR 欢迎

> 觉得有用点个 ⭐ Star，是对持续更新最大的支持。

## License

[MIT](LICENSE)
