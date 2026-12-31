# POP ATLAS · 潮玩图鉴

一个非官方的泡泡玛特（POP MART）潮玩文化与收藏展示网站：用展览馆的方式讲述各 IP 的角色故事，并把各系列、每一款潮玩整理成可检索、可收藏的图鉴。仅供个人学习交流，不提供购物、支付或会员功能（「泡泡互动」聊天室只需用户名和密码注册）。

- 收录多个 IP 的数百个系列、数千款潮玩（含隐藏款），实际数量见「关于本站」
- 首页、IP 系列馆、IP 故事展厅、IP 产品图鉴、系列详情、产品详情、全站系列图鉴、⌘K 搜索、搜索结果页、我的收藏、泡泡互动（实时聊天室）、关于本站
- 简体中文界面，适配桌面、平板与手机

## 快速开始

需要 Node.js 22.13 及以上（聊天室用到 Node 内置的 SQLite；开发时使用 Node 25，服务器为 Node 24），以及 pnpm。

```bash
pnpm install
pnpm dev          # http://localhost:3002，网站和聊天室一起启动
```

生产构建：

```bash
pnpm build && pnpm start
```

## 更新网站数据

在 Codex 中打开本项目，直接发送这句话即可。

> 更新网站数据

Codex 会在本机依次完成以下步骤，无需再单独要求补写故事、提交或推送。

1. 检查工作区，运行 `pnpm data:update`，采集官网数据并生成图鉴。
2. 查看摘要中的 **★ 新收录 IP**。有新 IP 时，逐个调研并[补写故事](#为自动收录的-ip-补写故事)，注明出处，保留原网址，再运行 `pnpm data:build` 和 `pnpm typecheck`。没有新 IP 时跳过这一步。
3. 运行 `pnpm data:check`。检查通过后，只提交本次更新涉及的数据、图片和故事文件，执行 `git commit` 和 `git push origin main`，核对远端提交号。没有相关改动时不创建空提交。
4. 汇报数据变化、故事补写情况和推送结果。**服务器由你手动更新**。推送成功后，登录服务器执行 [`pop`](#更新服务器)。

在终端单独运行 `pnpm data:update` 只会采集、生成图鉴、校验并列出故事待办。调研写作和 Git 提交推送由 Codex 收到上面的指令后执行。

## 更新服务器

日常更新只需在本机将改动推送到 GitHub 的 `main` 分支，然后登录服务器，在任意目录执行 `pop`。

### 首次设置快捷命令

用平时部署网站的账号登录服务器，在 Bash 中执行一次。已经设置过的可以跳过。

```bash
echo "alias pop='bash /var/www/pop/deploy/update.sh'" >> ~/.bashrc
source ~/.bashrc
```

### 什么时候用哪条命令

| 更新内容 | 服务器命令 |
| --- | --- |
| 更新图鉴数据、图片或 IP 故事 | `pop` |
| 调整页面样式、增加功能、修复问题或升级依赖 | `pop` |
| 只修改了服务器上的 `.env.production.local`，或没有新提交但需要重新构建 | `pop --force` |

`pop` 会拉取最新代码，与上次成功部署的提交相同就直接退出。有新提交时，脚本会按需安装依赖、构建网站并用 PM2 重启服务。即使只改了页面间距，也要构建才能生效。重启期间网站可能短暂不可用，聊天室会自动重连。

`pop --force` 也会先拉取代码，随后强制执行依赖安装、构建和重启。看到 `✓ 已更新到` 后，核对后面的提交号是否与本机推送的一致。

如果提示 `pop: command not found`，可直接执行 `bash /var/www/pop/deploy/update.sh`，需要强制重建时在末尾加 `--force`。

> **一次性操作**：服务器第一次更新到带「泡泡互动」的版本时，旧的更新脚本只会按原来的方式重启，聊天室还用不了。更新完成后再执行一次下面这条命令，把站点切换到新的启动方式（以后正常更新即可，不用再执行）：
>
> ```bash
> cd /var/www/pop && pm2 delete pop && pm2 start deploy/ecosystem.config.cjs && pm2 save
> ```

首次部署、Nginx、域名与 HTTPS 见 [DEPLOY.md](DEPLOY.md)。

## 在终端手动更新网站内容

日常更新在 Mac 的项目目录运行。服务器从 GitHub 拉取已生成的图鉴和图片，无需在服务器上采集。

```bash
cd /Users/shixiong/Developer/pop
pnpm data:update
```

- 先核对美国站 CHARACTERS 菜单和所有角色合集，再查两份手办分类。排除商店、活动和重复商品，符合潮玩品类的系列不设数量上限。官网不再列出的旧系列仍保留在图鉴中。
- 自动获取新增商品、列表有变动的商品和缺失的详情。另轮流复查 20 件旧商品，优先为潮玩分配 16 个名额，同类按最久未检查优先。官网单独修改某款信息时，可能要等轮到该商品才能发现。
- 查看摘要里的新增、变更、转为旧链接的数量。完整记录在 `data/reports/latest.json`，其中 `rows` 按商品 ID 列出归属、官网合集和收录结果，`review` 记录缺图、款式、日期和隐藏标记等复核事项。报告保存在本机，下次成功生成时会更新。
- 看到 **★ 新收录 IP** 或 **待补写的自动收录 IP** 时，按下一节处理。已有手写示例单独列出。
- 如果官网请求中断，重跑同一条命令。成功取得的详情可在 24 小时内续用，商品列表变化后自动失效。若仅图片失败，运行 `pnpm data:build` 续传。遇到限流请稍后再试。采集未完成不会替换原始快照，图鉴校验失败不会替换已生成的图鉴。
- 运行 `pnpm data:check` 做离线核对。需要预览时运行 `pnpm dev`，打开 [本地网站](http://localhost:3002)。确认改动后提交数据、图片和相关代码，推送至 GitHub，再按「更新服务器」部署。

### 为自动收录的 IP 补写故事

[更新网站数据](#更新网站数据)时，Codex 会自动处理本次新收录的 IP。要单独补写某个 IP，可以说 **帮我补 XXX 的故事**。

```bash
pnpm data:stories                     # 列出待补的 IP 和已有手写示例
pnpm data:stories keya                # 按本站 slug 查看官网资料和已收录系列
# 有待办时，复制上面清单给出的带 --draft 的命令，已有文件不会覆盖
```

1. 从 `data:stories` 输出的官网合集、商品页开始核对。按创作者、起源、世界观、性格和里程碑分别记录证据。优先查官方公告、设计师专访和创作者原文，媒体报道作补充。商品品牌署名不能证明个人作者，美国站上架时间也不能证明首次亮相。
2. 草稿位于 `src/content/ips/<本站slug>.ts`，已带入两个 slug、名称、主题色和官网链接。参照 `IPContent` 和 `src/content/ips/keya.ts` 填写，正文用中文转述，编辑观点标明「本站解读」。引用链接收进 `sources`，每条里程碑都关联其中的出处。资料不足时写明待核实或省略可选字段，用 `partial` 或 `sample`，有充分依据才用 `verified`。
3. 保留 `slug` 和 `officialSlug`。完成后只需在 `src/content/ips/index.ts` 导入并加入 `IPS` 数组。采集与网站共用该列表。`data/auto-ips.json` 保存历史登记，不必删记录，也不必再改第二份 IP 清单。
4. 运行 `pnpm data:build && pnpm data:check && pnpm typecheck`，无需重新联网抓取详情。核对待办、展厅、系列图鉴和搜索结果。程序会检查来源格式、里程碑引用、封面和角色链接。来源是否可靠、是否支持正文结论需要逐条查证。

在故事写好之前，展厅会展示官网资料并标注「示例数据」。若菜单新增了类似 ALL 的非角色入口，在 `scripts/ips.mjs` 的 `NON_IP_COLLECTIONS` 排除它。对于已发布的入口，先检查历史链接，再决定如何处理。

## 泡泡互动（聊天室）

导航栏「泡泡互动」是一个公共实时聊天室：注册只需用户名和密码，登录后可以实时收发消息、查看历史记录、发表情、撤回自己的消息。每个用户注册时会随机获得一个卡通泡泡头像。

**数据保存在哪里**：服务器上的 `/var/www/pop/data/chat.db`（SQLite 数据库，已加入 .gitignore，不会被 git 同步或覆盖）。网站重启、重新部署后，账号和聊天记录都还在。

**管理员**：先在网站上正常注册一个账号，然后在服务器上把它设为管理员。管理员在聊天室里把鼠标移到任意消息上（手机上点一下消息），就可以删除消息或禁言用户。

```bash
cd /var/www/pop && node scripts/chat-admin.mjs grant 你的用户名
```

其它管理命令（都在 `/var/www/pop` 目录下执行，网站运行中也可以直接用）：

| 命令 | 作用 |
|---|---|
| `node scripts/chat-admin.mjs list` | 列出全部用户 |
| `node scripts/chat-admin.mjs grant 用户名` / `revoke 用户名` | 设为管理员 / 取消管理员 |
| `node scripts/chat-admin.mjs mute 用户名` / `unmute 用户名` | 禁言 / 解除禁言 |
| `node scripts/chat-admin.mjs purge 用户名` | 删除该用户的全部消息 |
| `node scripts/chat-admin.mjs backup` | 备份聊天数据库到 `data/backups/` |

**安全措施**：密码用 scrypt 加盐哈希保存；登录状态用 HttpOnly Cookie 保存 30 天，服务器只存令牌的哈希；接口和 WebSocket 只接受本站页面的请求；注册、登录有频率限制，连续输错密码会被暂时锁定；单条消息最多 500 字，发言过快、重复刷屏会被拦截；消息内容会去掉控制字符和隐形字符，并且始终按纯文本显示，不会被当作网页代码执行。

**本地开发**：`pnpm dev` 会同时启动网站和聊天室，本地聊天数据保存在项目里的 `data/chat.db`，删掉这个文件即可清空。

## 技术栈

| 层 | 选型 |
|---|---|
| 框架 | Next.js 16（App Router、Cache Components、Turbopack）+ React 19 + TypeScript |
| 样式 | Tailwind CSS v4（设计令牌写在 `src/app/globals.css` 的 `@theme` 中） |
| 动画 | Framer Motion（`motion/react`）+ React `<ViewTransition>` 跨页面共享元素过渡 |
| 滚动 | Lenis 平滑滚动 |
| 状态 | Zustand（收藏保存在 localStorage） |
| 搜索 | Fuse.js 模糊搜索 + pinyin-pro（支持拼音全拼与首字母） |
| 图片 | 官网图片下载到本地后用 sharp 处理（WebP、模糊占位、主色），由 `next/image` 输出 AVIF / WebP |
| 字体 | 全部自托管（国内服务器无法访问 Google Fonts），由 `scripts/fetch-fonts.mjs` 下载 |
| 聊天室 | 自定义 Node 服务器 `server.mjs`，网站与 Socket.IO 实时通信共用一个端口；数据存在 Node 内置 SQLite（`node:sqlite`），无需额外数据库服务 |

## 目录结构

```
server.mjs                  启动入口：Next.js 网站 + 聊天接口（/api/chat/*）+ Socket.IO
chat/                       聊天服务端：数据库（db）、接口（http）、实时通信（realtime）、安全校验与限流（security）
src/
  app/                      路由
    page.tsx                首页
    ips/                    IP 系列馆 / [slug] 故事展厅 / [slug]/collection 产品图鉴（构建时生成）
    series/                 全站系列图鉴 / [slug] 系列详情（构建时生成）
    products/[slug]/        产品详情（首次访问时生成并缓存）
    search/ favorites/ about/
    chat/                   泡泡互动聊天室
    search-index/route.ts   构建期生成的静态搜索索引
    sitemap.ts robots.ts opengraph-image.tsx icon.svg
    fonts/                  自托管字体
  components/
    motion/                 Reveal、SplitText、TiltCard、Parallax、Magnetic、Marquee、HorizontalScroll 等动效原语
    home/ ip/ product/ series/ search/ favorites/ cards/ layout/ ui/ seo/ providers/
    chat/                   聊天室界面：消息列表、输入框、表情面板、登录注册弹窗、泡泡头像
  content/
    ips/                    每个 IP 的故事、主题色、出处（手写，结构化）；auto.ts 为自动收录 IP 的占位内容
    sources.ts              全站引用的资料来源
    brand.ts                泡泡玛特品牌编年史
    generated/catalog.json  由数据管线生成的系列与产品图鉴
  lib/                      类型、数据访问、命名翻译、收藏与搜索逻辑；chat/ 为聊天接口与登录状态
scripts/
  ips.mjs                   合并网站故事清单与自动登记记录
  stories.mjs               故事待办、资料、草稿和来源检查
  update-data.mjs           串联采集和生成
  scrape-official.mjs       采集泡泡玛特国际站公开数据 → data/official/raw.json
  catalog-rules.mjs         分类、日期、归属、款式与旧链接匹配
  catalog-images.mjs        下载、转换、缓存与补齐本地图片
  build-data.mjs            生成 catalog.json 和本地核对报告
  check-catalog.mjs         检查系列、商品、图片、链接和故事引用
  fetch-fonts.mjs           下载自托管字体
  chat-admin.mjs            聊天室管理工具（设管理员、禁言、备份）
deploy/                     服务器部署与更新脚本、PM2 与 Nginx 配置
data/
  official/raw.json         原始采集数据
  images.json               图片清单（官网原图 ↔ 本地文件、尺寸、主色、模糊占位）
  chat.db                   聊天数据库（运行时生成，不纳入 git）
```

## 数据管线

```bash
pnpm data:update                 # 日常采集、生成和校验
pnpm data:update --recheck=50    # 另复查 50 件旧商品，设为 0 可跳过轮查
pnpm data:update --refresh       # 重新获取当前角色合集的所有在列详情，耗时较长
pnpm data:update the-monsters --refresh  # 只刷新 LABUBU，使用官网合集 slug
pnpm data:check                  # 离线检查生成结果，无需联网
pnpm test:data                   # 离线回归测试
pnpm data:scrape            # 只采集（也可指定 IP：pnpm data:scrape molly dimoo）
pnpm data:build             # 只生成图鉴并下载新图片（已下载的会复用）
```

- 产品数据来自泡泡玛特国际站（美国区）服务端渲染页面中的公开结构化数据。商品页面使用低频串行请求。仅全量运行时自动登记新角色和刷新分类辅助数据。
- `build-data.mjs` 只收录潮玩本体（盲盒手办、搪胶毛绒、MEGA 珍藏、手办摆件），排除杯子、手机壳、冰箱贴等周边。
- 官网提供具名款式但缺图时，保留名称并标明借用系列图。多款套组未列明细时，只计系列，不按端盒数量推算款数。隐藏款依据官网类型或明确的括号标记识别，类型与文字有冲突时在报告中提示复核。
- 归属按卡片品牌优先，其次按 IP 清单顺序。标题或顺序改变时尽量复用旧网址。移出图鉴的周边、旧占位单品和被替换的款式仍能通过原网址打开，不进入搜索和统计。
- 图片按需从官网阿里云 OSS 取指定尺寸（系列图 1600px、单品 1100px），转为 WebP 存在本地，避免依赖外链。

## 内容真实性原则

- 故事优先采用官方资料（官网「品牌发展」、官方设计师介绍、IP 合集页简介），其次是维基百科、创作者访谈与主流媒体。每个展厅底部列出全部出处，并标注核实状态：已核实 / 部分待核实 / 示例数据。
- 文字由本站转述，不照搬原文；编辑观点会标注「本站解读」。
- 官网没有单品设计说明，产品页的「背后的故事」展示的是所属 IP 的背景，并在页面上注明。
- 系列中文名只在有把握是官方译名时使用（例如「坐坐派对」「前方高能」），其余保留官方英文名，品类名称为本站翻译。
- 有官方发售日时显示发售日；缺失时显示美国站上架时间，并标注为「上架」。

## 免责声明

本站与泡泡玛特及各 IP 创作者均无隶属、授权或合作关系。所有 IP 名称、角色形象、商标与产品图片的权利归泡泡玛特及原作者所有，本站仅用于非商业的学习与交流。
