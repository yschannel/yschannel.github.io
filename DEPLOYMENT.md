# 写作后台与公开博客的部署

本机版本已经能编辑、保存、预览、粘贴图片并发布到本机博客。2026-10-30 已通过 Wrangler 部署写作后台并绑定私有 KV，未开通付费计划。GitHub OAuth 的 Client ID / Client Secret 已配置，线上接口已确认 configured=true，用户已报告 GitHub 登录成功，并已验证云端草稿保存、格式与图片恢复以及跨设备同步正常。GitHub Pages 已上线，首页、脚本、图片和文章清单均返回 HTTP 200，浏览器已确认页面正常渲染；首篇文章实际发布仍待验收。

后台地址：https://yschannel-writing-desk.yschannel-blog.workers.dev 。初始 TLS 握手失败现已恢复；在线 `/api/session` 已返回 HTTP 200，状态为未登录且 OAuth 尚未配置。

## 更新写作台

合并改动之后，在自己电脑上的仓库目录运行：

```text
git pull
npm ci
npm run build:admin
npx wrangler deploy
```

第一次在新电脑上部署，先运行 `npx wrangler login` 登录 Cloudflare。草稿在 KV 里，重新部署不会动它们。要退回旧版，在 Cloudflare 控制台的 Deployments 里选上一个版本回滚。

## 先注册 Cloudflare 免费账号

1. 打开 https://dash.cloudflare.com/sign-up ，用自己的邮箱注册并完成验证。
2. 进入控制台即可。这个方案不需要购买域名，也不使用付费 Workers 计划或 R2。
3. 免费 Workers 和 KV 有额度上限，不代表无限使用。保持 Free 计划；遇到需要升级的页面，先暂停，不开通付费。

官方额度与价格：https://developers.cloudflare.com/workers/platform/pricing/ 、https://developers.cloudflare.com/kv/platform/limits/ 。

## 本机使用

```text
npm ci
npm run build:admin
npm run dev
```

- 写作台：http://127.0.0.1:4175/admin/
- 博客：http://127.0.0.1:4175/
- 设备内自动保存：浏览器 IndexedDB。
- 本机后台保存：`.blog-admin/store.json`，已被 Git 忽略。不能将这个目录上传到公开仓库。
- 单张图片不超过 2 MB，支持 PNG/JPG/WebP/GIF；文章总大小不超过 18 MB。
- 本机模式不代表已经通过线上身份验证，也不会向 GitHub 推送；界面会明确提示。

## 部署前需要完成的三项配置

### 1. GitHub Pages

先把公开站点基础文件放进 `yschannel/yschannel.github.io` 的 `main` 分支，再在 Settings → Pages 选择从 `main` 根目录发布。添加 `.nojekyll`，按普通静态文件提供 ES modules。

文章清单是 `content/published.json`；图片在 `assets/uploads/`。文章发布不会把私有草稿提交到仓库。后台发布前会检查博客的 `index.html` 已存在，避免空仓库出现“提交成功但网站不可用”的情况。

公开博客不需要安装编辑器依赖；Tiptap 只用于独立后台。

### 2. Cloudflare Worker 与私有 KV

在自己的本机终端执行下面的命令，并完成 Cloudflare 官方登录授权：

```text
npx wrangler login
npx wrangler kv namespace create DRAFTS
```

把返回的 namespace ID 写入 `wrangler.jsonc` 对应的 `id`；其他占位符不能直接部署。这个 KV 保存私有草稿及会话，不能通过公开静态网址访问。

构建后首次部署获得后台网址：

```text
npm run build:admin
npx wrangler deploy
```

先不要把未经配置的后台当作正式写作入口；未配置登录时，发布按钮不会启用。

### 3. GitHub OAuth 登录

在 GitHub Settings → Developer settings → OAuth Apps 注册自己的应用：

- Homepage URL：刚部署的后台 Worker URL。
- Authorization callback URL：`https://后台域名/auth/callback`。

此实现请求 `public_repo` 权限，用于把文章和图片提交到公开仓库。这是 GitHub OAuth 的公开仓库权限范围，授权范围比单仓库更广；后台代码只允许 `yschannel` 登录，并只向配置的 `yschannel/yschannel.github.io` 写入。正式授权前应审阅权限；后续可改成权限更细的 GitHub App。

将 Client ID 和 Client Secret **直接写入 Cloudflare secrets**，不要放进代码、公开仓库或聊天：

```text
npx wrangler secret put GITHUB_CLIENT_ID
npx wrangler secret put GITHUB_CLIENT_SECRET
```

重新部署，访问后台并用 GitHub 登录。会话 Cookie 为 HttpOnly/Secure，GitHub token 保存在后台 KV，浏览器只能拿到会话与 CSRF 校验值。退出登录会删除会话。

## 验收流程

1. 电脑写草稿，选中文字加粗，粘贴图片，等顶上显示「已保存」。
2. 刷新，确认文字、格式和图片都在。
3. 手机登录同一后台，打开同步的草稿。编辑同一篇文章时避免两台设备同时修改；KV 不是协同编辑数据库，修订号检查只能减少覆盖风险。
4. 点发布，选好分类再确认。
5. 等待 GitHub Pages 完成更新，访问文章链接；检查图片、分类和编号。

后台会保留草稿，发布不等于删除草稿。修改已发布文章后再次发布，会更新同一篇文章；链接与其他文章冲突时拒绝覆盖。设备内自动保存每次编辑后执行，后台同步在停顿约 15 秒后执行，离开写作页时也会同步；每天写入次数仍受 KV 免费额度限制。

## 当前验证边界

已自动测试内容验证、危险内容过滤、图片转静态资源、链接冲突、会话与 CSRF 校验、修订冲突；已在本机浏览器走通可视化编辑、加粗、图片粘贴、保存刷新恢复、预览与本机发布。

线上 OAuth 回调、跨设备同步和 GitHub Pages 实际更新需要账号配置后再验收，不能把本机验证当成这三项已经通过。


## 2027-01 写作台改版

界面换成列表、写、发布三步，旧的「文件管理」弹窗、批量勾选、搜索和预览窗口去掉了。代码在：

| 文件 | 管什么 |
| --- | --- |
| `admin/index.html` `admin/editor.css` | 页面骨架和样式 |
| `admin/editor.js` | 界面、编辑器、保存和画面切换 |
| `admin/store.mjs` | 本机草稿、同步、冲突另存、图片压缩 |
| `admin/articles.mjs` | 把草稿和已发布的文章合成一行，算编号 |
| `backend/editing.mjs` | 打开文章来改、发布文章和「关于我」 |

- 新接口：`POST /api/posts/edit` 取出一篇文章的草稿，没有就用博客上的内容重建；`POST /api/about/edit` 同理。两个接口和其他写入接口一样验证作者、Origin 和 CSRF。
- 「关于我」是编号固定为 `about` 的草稿，发布时写入 `content/about.json`，不进文章清单。
- 草稿停笔 15 秒后同步，离开写作页、切到后台和按 Ctrl+S 时也会同步。没填的标题和分类用「未命名草稿」「未分类」占位，后台拒绝发布。
- 修订号对不上时不覆盖，本机那份另存成新草稿。
- 超过 600 KB 的图片先缩到长边 1800 像素以内，动图不压缩，上限 2 MB。
- 收起来的示例文章不再出现在列表里。
- prosemirror-view 仍固定在 1.42.6，原因见下面的输入法记录。

## 状态和删除规则

所有修改验证会话的 GitHub 用户名与 ALLOWED_GITHUB_USER 一致，并验证 Origin 与 CSRF。文章修改用分支提交版本校验和非强制推送，旧列表不能覆盖新提交。公开状态写在 `content/visibility.json`，与 `published.json` 同一次提交更新；撤回和删除的文章副本存在私有 KV 的 `article:` 前缀下。

草稿删除后保留递增的修订号，挡住其他设备上的旧版本。彻底删除会抹去标题、正文和图片，只留编号和修订号作标记；已导出的备份和 GitHub 历史不受影响。

## 2026-11-01 输入法兼容与剧透折叠

- 当前 Tiptap 3.32.1 的基础依赖会安装 prosemirror-view 1.42.8。上游 issue https://github.com/ueberdosis/tiptap/issues/8626 记录了从 1.42.7 开始的拼音组合退格回归。通过 package.json overrides 固定为兼容的 1.42.6，并使用锁定文件保证 npm ci 一致；后续上游修复后再评估升级，不能直接去掉覆盖规则。
- 组合输入期间暂停自动保存和工具栏状态刷新，组合结束后恢复。全局 Ctrl+S 不拦截输入法组合事件，不自行接管退格键。
- 写作工具栏新增「剧透折叠」：把当前段落或选中的多个段落转换为 spoiler 块，可编辑读者提示；「结束折叠，继续正文」移动到区域外，使用独立「取消当前剧透折叠」按钮还原当前块的正文，工具栏按钮只负责添加。
- 编辑状态展开显示，预览与正式文章均使用默认关闭的 details/summary。支持区域内多段正文、格式和图片，保存/导出/导入/发布保留结构。正文校验允许 spoiler 并清洗标签文字；不向目录泄露块内标题。
- 22 项自动测试通过；浏览器验证剧透块编辑、退出、保存刷新恢复、预览展开和本机发布后默认关闭。微软输入法真实候选窗行为需要在用户实际输入环境复验，不能把普通字符键入测试视为已通过原生 IME 验收。

### 独立取消剧透按钮

在任意剧透块内点击文字，下方控制区提供「取消当前剧透折叠」按钮；直接替换该 isolating 包装节点为原内容片段，不依赖无法跨越 isolating 边界的 toggleWrap/lift。保留所有子节点与格式，仅移除当前块，可用撤销恢复。工具栏改为只添加折叠；光标或选择范围包含已有剧透块时禁用，避免重复嵌套。

24 项自动测试通过，新增拆除多块内容时保留图文、仅影响当前块、撤销恢复和只读能力检查。本机浏览器已验证按钮可见、点击拆除、正文完整及保存刷新后不再出现折叠。
