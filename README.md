# Life OS

一个个人生活管理应用，包含 AI 对话、计划、专注计时、日记、账本和个人资料。Windows 桌面版使用本机 SQLite 数据库，Web 版可通过 Supabase 私人部署。

## Windows 桌面版

下载并运行发布页中的 `Life-OS-Windows-x64-Setup.exe`。安装后可直接使用计划、日记、账本、专注和档案。桌面版依赖 Windows 用户账户保护本机文件，数据库本身未加密。

需要 AI 时，在侧栏打开「设置」，填写支持 **Chat Completions 工具调用**的 OpenAI 兼容服务。API 地址可填写服务商提供的基础 URL，如 `https://api.deepseek.com`，也可填写完整的 `/chat/completions` 地址。模型名使用服务商提供的 API 模型 ID。本机模型可以使用 `http://127.0.0.1:端口/v1`，服务无需认证时可将 API Key 留空。桌面版使用 Windows 系统加密保护已保存的密钥。选择云模型时，发送的对话上下文和工具结果会交给该模型服务。

在「设置 → 数据备份」可导出或恢复本机生活记录。备份是明文 JSON，不包含模型设置、API 密钥或进行中的计时器。恢复会替换本机生活记录。桌面版默认从新数据库开始，已有 Supabase 记录仍可在原 Web 版访问。

### 我的版面

打开侧栏的「我的版面」，点「和 AI 创建」，或在聊天里直接说「帮我做一个雅思备考版面，左边放今日生词，右边放真题链接和附件」。AI 会生成预览，确认后才保存。可以创建单栏或双栏版面，放入笔记、表格、链接、附件和计划进度卡。在版面内点「和 AI 调整」可修改布局和标题，原有记录随组件保留。

计划可以在预览时关联，也可以之后在版面内修改。附件从原文件复制到本机数据中，纳入备份。一次最多添加 4 个文件，单个文件限 12 MB，本机版面附件总计限 48 MB。附件内容不会作为版面上下文发送给模型。

新版面预览可选择显示列。调整已有表格时，隐藏的列和旧值仍保存在本机。你也可以把多条生词贴到聊天里，请 AI 整理进指定表格后一起确认。版面移入回收站后可以恢复，关联计划仍可在「我的计划」里使用。

### 聊天附件和 AI 家园

聊天支持选择、拖入文件或粘贴截图。每次最多两个附件，支持 PNG、JPEG、WebP、文本型 PDF、DOCX、TXT 和 Markdown。PDF 和 DOCX 在本机提取正文，再随消息发送给当前模型。图片需要当前模型支持看图。聊天历史保存图片副本或提取出的文字，以便继续讨论。

AI 可以为回复选表情，或送一个可拆开的虚拟礼物。「AI 家园」包含 AI 日记、朋友圈、共同歌单和自定义性格。日记、动态和 AI 加歌由对话发起、确认后保存。歌单可保存歌曲链接，并在浏览器打开。启用自定义性格后，新对话使用这份提示词，旧对话保留创建时的设定。

### 从源码运行与打包

```sh
npm ci
npm run desktop
npm run test:desktop-db
npm run test:desktop
npm run package:win
```

需要 Node.js 22.12+。`package:win` 在 Windows 上生成 `release/Life-OS-Windows-x64-Setup.exe`，可将安装包单独添加到 GitHub Release。默认构建未签名。公开源码前请核查 Git 历史中的密钥和私人文件，撤销曾进入历史的真实密钥。源码采用 MIT 许可证。

## Supabase Web 版

需要 Node.js 22+。

```sh
npm ci
# 复制 .env.example 为 .env，填写自己的 Supabase URL 和 publishable/anon key
npm run dev
```

浏览器只能使用 Supabase 公开密钥。不要将 DeepSeek 密钥或 Supabase service-role key 写入任何 `VITE_*` 变量。

## 首次配置（必须完成才能进入私人空间）

1. 在 Supabase SQL Editor 执行 `supabase/schema.sql`，建立表、索引、访问策略及聊天原子更新函数。
2. 在 Supabase Authentication → Users 创建自己的邮箱/密码账号，复制用户 UUID。
3. 在 SQL Editor 执行以下语句，替换 UUID：

```sql
INSERT INTO public.workspace_owner (id, user_id)
VALUES (1, 'YOUR_AUTH_USER_UUID')
ON CONFLICT (id) DO UPDATE SET user_id = EXCLUDED.user_id;
```

4. 配置 Auth 的 Site URL 和允许的 Redirect URLs；建议关闭公开注册。使用刚创建的账号登录应用。密码遗失时通过 Supabase 管理端重置。
5. 使用 Supabase CLI 登录并关联项目，设置服务端密钥，部署 AI 代理：

```sh
supabase link --project-ref YOUR_PROJECT_REF
supabase secrets set DEEPSEEK_API_KEY=YOUR_NEW_KEY
supabase functions deploy chat
```

`chat` 函数自己调用 `auth.getUser()` 校验身份并检查空间所有者。`verify_jwt=false` 不代表允许匿名请求。数据库策略同样限制为唯一主人，不支持多人共用一个实例。

## 已有数据库升级

先备份数据库，再依次执行 `supabase/security.sql`、`supabase/chat-mutations.sql`，按上面配置 owner。脚本保留原有记录，替换旧的全公开策略，增加计时记录幂等键；未配置 owner 时会拒绝访问。

新库金额采用 NUMERIC(14,2)，旧库的 REAL 金额未自动强制转换，避免未经审阅的舍入修改。若需升级，备份并核查现有金额后再迁移。

**旧版本曾将 AI 密钥放在前端环境变量和示例文件中。请在 DeepSeek 控制台撤销旧密钥、生成新密钥，并只保存在 Edge Function secrets 中。删除旧部署及其缓存不能替代撤销密钥。** 本次代码修改不会自动改变远端数据库策略或撤销远端密钥。

## 使用与数据行为

- 导航支持 URL hash、刷新和浏览器前进后退；已打开页面的表单状态保留。
- 专注计时以截止时间计算，并在当前设备持久化。关闭页面不会触发系统闹钟；再次打开会恢复状态。暂停不计入专注时间，重复保存使用同一个 client_id。
- 网络失败会显示提示；失败的表单保留输入。云端记录并非离线数据库，离线时不能保存。
- AI 的数据写入需逐次确认；取消后会把拒绝结果反馈给 AI。
- PWA 缓存静态资源，不缓存个人数据 API。新版本不会主动强刷正在填写的页面。

## 检查

```sh
npm run lint
npm run build
npm test
```

浏览器回归使用 Google Chrome 和模拟 Supabase。无 Chrome 的环境可安装 Playwright Chromium 并调整 playwright.config.ts 的 channel。数据库测试用本地 PGlite 执行 SQL，覆盖全新安装、重复执行、旧权限更新和聊天记录替换。截图保存在 test-results。

远端 SQL、真实账号登录及 AI 服务需要在配置完成后验收。

## 发布

运行 `npm run build`，将 dist 部署到 HTTPS 静态托管。每个部署设置自己的 Supabase 公开连接信息；先完成数据库权限和 Edge Function 部署，再开放站点。禁止上传 .env。建议上线前完成数据库备份、真实账号及移动设备验收。

权限实现参考 [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) 和 [Auth getUser](https://supabase.com/docs/reference/javascript/auth-getuser)。
