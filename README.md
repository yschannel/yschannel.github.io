# 昼夜不息，盈科而后进

[打开博客 →](https://yschannel.github.io/) · [写作台 →](https://yschannel-writing-desk.yschannel-blog.workers.dev/)

Issui 的个人博客。纯 HTML / CSS / JavaScript，不需要构建，由 GitHub Pages 直接发布。

首页是一叠带编号的纸条。点开一张，纸从缝里裂开，露出机芯，分块滑走，最后只剩文字。站名取自《孟子·离娄下》：「原泉混混，不舍昼夜，盈科而后进。」

## 代码在哪

| 文件 | 管什么 |
| --- | --- |
| `index.html` `style.css` | 页面骨架和样式，明暗两套颜色都在 `style.css` 开头 |
| `app.js` | 首页列表、分类、文章渲染、路由、明暗切换，「关于我」的文字在文件开头 |
| `breech.mjs` | 纸条开合的动画。时间线是 `OPEN` 和 `CLOSE` 两个对象 |
| `catalog.mjs` | 分类和编号的哈希表 |
| `readings.mjs` `long-article.mjs` | 读取已发布文章，以及示例文章 |
| `rich-text.mjs` | 把写作台的内容转成网页，写作台也在用 |
| `assets/fonts/` | 自带字体 |
| `admin/` `backend/` | 写作台，单独部署在 Cloudflare，见 [DEPLOYMENT.md](DEPLOYMENT.md) |

## 编号规则

`6-A4C9` 分两段：

- **6** 是分类所在的格子。分类名算 FNV-1a 哈希，再对 16 取余。撞上就往后找空位（线性探测），0 号格留给「关于我」。
- **A4C9** 是文章链接（slug）的哈希前四位。改标题或正文都不变，改链接才会变。有重复时所有编号一起加长一位。

固定分类是 `catalog.mjs` 里的 `CATEGORIES`。在写作台填了新分类，会按首次出现的日期自动排进去。**已经发过文章的分类不要改名**，编号会跟着变。

## 动画规则

- 每个零件只有一条动画，共用一条时间线。到位后停住，下一拍从停住的位置继续。
- 文字一直在最终位置，由上面的纸和机芯让开，不做淡入。
- 只动屏幕里看得见的纸条。系统开了「减少动态效果」时直接切换。

## 预览

运行 `npm ci`、`npm run build:admin`、`npm run dev`，然后打开 http://127.0.0.1:4175/ 查看博客，或 http://127.0.0.1:4175/admin/ 进入写作台。本机保存和发布只影响这台电脑。ES modules 需要 HTTP 服务，不要直接双击 HTML。

`npm test` 运行全部测试。

## 发布

网站文件放在仓库根目录。GitHub 仓库 Settings → Pages → Deploy from a branch → main / (root)。网站已于 2026-10-30 发布到 https://yschannel.github.io/ ，写作后台为 https://yschannel-writing-desk.yschannel-blog.workers.dev/ 。GitHub Pages 来源是 main 分支根目录；初始部署提交为 9ea7968。用户已验证登录及跨设备草稿同步；首篇文章实际发布仍待验收。

## 管理文章

进入在线写作台，使用 yschannel 登录。左侧「文件管理」和独立「回收站」提供取消发布（撤回）、删除文章、恢复与重新发布；「删除当前草稿」只回收草稿，不影响已公开文章。取消发布和删除适用于所有文章，包括示例文章。修改均有作者身份校验和确认弹窗，删除内容保存在私有回收站。公开仓库历史和配图文件不会随网站移除而清理。

文件管理分绿色已发布区与琥珀色草稿 / 未发布区，支持多选、全选和批量操作。回收站支持批量恢复、永久删除及清空，输入“永久删除”后才可提交。永久删除不可从后台恢复，不清理 GitHub 历史及已发布图片；独立草稿需单独处理。
