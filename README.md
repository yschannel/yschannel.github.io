# 昼夜不息，盈科而后进

[打开博客 →](https://yschannel.github.io/) · [写作台 →](https://yschannel-writing-desk.yschannel-blog.workers.dev/)

Issui 的个人博客。纯 HTML / CSS / JavaScript，不需要构建，由 GitHub Pages 直接发布。

首页是一叠带编号的纸条。点开一张，纸从缝里裂开，露出机芯，分块滑走，最后只剩文字。站名取自《孟子·离娄下》：「原泉混混，不舍昼夜，盈科而后进。」

## 代码在哪

| 文件 | 管什么 |
| --- | --- |
| `index.html` `style.css` | 页面骨架和样式，明暗两套颜色都在 `style.css` 开头 |
| `app.js` | 首页列表、分类、文章渲染、路由、明暗切换 |
| `breech.mjs` | 纸条开合的动画。时间线是 `OPEN` 和 `CLOSE` 两个对象 |
| `catalog.mjs` | 分类和编号的哈希表 |
| `readings.mjs` `long-article.mjs` | 读取已发布文章，以及示例文章 |
| `rich-text.mjs` | 把写作台的内容转成网页，写作台也在用 |
| `content/` | 已发布的文章、显示状态和「关于我」，由写作台提交，不用手改 |
| `assets/fonts/` | 自带字体 |
| `admin/` `backend/` | 写作台，单独部署在 Cloudflare，见 [DEPLOYMENT.md](DEPLOYMENT.md) |

## 编号规则

`6-A4C9` 分两段：

- **6** 是分类所在的格子。分类名算 FNV-1a 哈希，再对 16 取余。撞上就往后找空位（线性探测），0 号格留给「关于我」。
- **A4C9** 是文章链接（slug）的哈希前四位。改标题或正文都不变，改链接才会变。有重复时所有编号一起加长一位。

固定分类是 `catalog.mjs` 里的 `CATEGORIES`。想加分类就在这里加，写作台会跟着多出一格。**已经发过文章的分类不要改名**，编号会跟着变。

## 动画规则

- 每个零件只有一条动画，共用一条时间线。到位后停住，下一拍从停住的位置继续。
- 文字一直在最终位置，由上面的纸和机芯让开，不做淡入。
- 只动屏幕里看得见的纸条。系统开了「减少动态效果」时直接切换。

## 预览

运行 `npm ci`、`npm run build:admin`、`npm run dev`，然后打开 http://127.0.0.1:4175/ 查看博客，或 http://127.0.0.1:4175/admin/ 进入写作台。本机保存和发布只影响这台电脑。ES modules 需要 HTTP 服务，不要直接双击 HTML。

`npm test` 运行全部测试。

## 发布

网站文件放在仓库根目录。GitHub 仓库 Settings → Pages → Deploy from a branch → main / (root)。网站已于 2026-10-30 发布到 https://yschannel.github.io/ ，写作后台为 https://yschannel-writing-desk.yschannel-blog.workers.dev/ 。GitHub Pages 来源是 main 分支根目录；初始部署提交为 9ea7968。用户已验证登录及跨设备草稿同步；首篇文章实际发布仍待验收。

## 写作台

打开[在线写作台](https://yschannel-writing-desk.yschannel-blog.workers.dev/)，用 yschannel 登录。按手机的用法设计，分三步：

1. **列表**：草稿、已发布的文章和「关于我」都在这里，一篇一行，点开就能改。
2. **写**：标题和正文，排版和博客文章页一样。格式栏贴在键盘上面。点图片或剧透块，会多出一行针对它的操作。
3. **发布**：选分类、日期、简介，编号当场算出来。

草稿先存在设备里，再同步到后台，断网和登录过期都能接着写。两台设备同时改了同一篇，后保存的那份会另存成新草稿。

「移到回收站」会把草稿和博客上的文章一起收走，恢复后是草稿，不会自动公开。公开仓库的历史和配图文件不会随之清理。

改了 `admin/` 或 `backend/`，以及它们用到的 `catalog.mjs`、`rich-text.mjs`、`readings.mjs`、`assets/fonts/`，合并之后还要重新部署写作台，见 [DEPLOYMENT.md](DEPLOYMENT.md)。
