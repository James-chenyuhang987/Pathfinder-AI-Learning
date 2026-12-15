# Pathfinder AI Learning

Pathfinder 是一个面向学生与教师的自适应 AI 学习平台。系统根据学习目标和每日反馈生成学习计划，并通过练习、AI 评估、错题复习和苏格拉底式对话持续调整学习路径。

[更新日志](CHANGELOG.md) · [产品计划与参考](docs/product-plan.md) · [验收记录](docs/verification.md) · [登录排查](docs/authentication-troubleshooting.md) · [设计素材](docs/design-assets.md) · [MIT License](LICENSE)

仓库配置的线上地址为 [Pathfinder AI Learning](https://pathfinder-ai-learning.pages.dev/)。线上版本以实际部署记录为准。

## 使用流程

- 学生可直接注册，选择学生身份后输入班级码或跳过。首页能创建计划、继续当天课程、查看进度和打开历史记录。后续可以在设置里加入、切换或退出班级。
- 新计划先保存草稿，再生成日程、审核目标、准备第一课。通过审核并成功生成第一课后才替换当前计划。未完成时可返回继续，无法按时完成的目标可修改后重试。
- 普通课包含 10 道基础题和 5 道进阶题。冲突日期安排 10 道轻量复习题。提交后显示成绩、逐题反馈与复习建议。学生能在错题本标记复习、回看原课和打开知识图谱。
- 「今日复习」把有参考答案的错题安排到次日。首页显示到期题数，学生逐题重做并自评。需要再练的题安排到次日，连续答对会将间隔延长至 3、7、14 和 30 天。
- 练习或订正时可点「给我一个提示」。AI 读取本题和当前解题步骤，先提问，再按需给下一步提示。核对错题后可以做一道同知识点的变式题。
- 新建计划时可选「百以内加法」，在填写基础时做 6 题起点测验，或跳过并沿用原流程。0–2 题正确时先练数位，3–4 题从无进位加法起步，5–6 题从进位加法起步。知识图谱可查看三个知识点的作答记录，最近一次复测两题全对时显示「复测通过」。
- 学生可在「讲义练习」粘贴讲义，教师可在「班级作业」选择按讲义出题。支持本机提取文本型 PDF，文件限 10 MB、40 页和 10 万字符，扫描件暂不支持文字识别。可编辑文本后再生成，每组 3 道题，解析能跳回讲义原段落并标出引用。
- 教师首次使用时创建班级，将六位班级码分享给学生。教师工作台显示当前成员、计划与近期学习情况。管理员另有账户与学习统计概览。
- 教师在工作台按知识点或讲义预览三道题，核对内容并设置本地截止时间后发布。学生在首页或「班级作业」打开作业，每份作业只能交一次。服务器计分后显示解析。教师能查看当前成员的提交情况，按答错人数从多到少讲评。
- 社区支持发帖审核、评论、点赞、邀请 AI 导师回复和从公开资料发起私信。个人资料和奖励商店可查看积分、兑换和佩戴头像框。
- 界面支持简体中文和英文。课程、计划及批改内容以英文生成，导师可以用中文交流。

## 系统架构

前端部署到 Cloudflare Pages，认证、数据和 AI 接口运行在 Supabase。

| 部分 | 技术与职责 |
| --- | --- |
| 前端 | React 18、Vite、Tailwind CSS、React Router 和按需加载页面 |
| 后端 | Supabase Auth、PostgreSQL、Realtime、Row Level Security 和 Edge Functions |
| AI 服务 | `supabase/functions/ai` 调用 OpenAI 兼容接口或本机 Ollama |
| 自动部署 | GitHub Actions 在 `main` 分支更新后执行静态检查、类型检查、前端测试和构建，再部署到 Cloudflare Pages |

### 主要目录

```text
pathfinder-代码/src/             React/Vite 前端
pathfinder-代码/scripts/         本地运行和后端验收
pathfinder-代码/tests/           Vitest 回归测试
pathfinder-代码/e2e/             Playwright 端到端测试
supabase/migrations/             数据库表、函数、权限和 RLS 策略
supabase/functions/ai/           AI Edge Function
supabase/config.toml             Supabase Auth 与 Edge Function 配置
.github/workflows/               Cloudflare Pages 自动部署
```

Supabase 数据库存储用户资料、学习计划、打卡记录、错题、班级、论坛、EXP 流水、头像框所有权、AI 对话和请求记录。所有业务表均启用 RLS，普通用户只能访问自己有权限的数据；每日任务生成和学习评分均由 Edge Function 完成，EXP 发放和头像框兑换由数据库事务处理，浏览器不能自行创建奖励任务、修改成绩或修改余额。

## 本地运行

建议使用 Node.js 22.13 或更高版本、npm 和正在运行的 Docker。项目开发依赖包含 Supabase CLI 和 Deno。首次运行需要下载依赖和数据库镜像。

```bash
cd pathfinder-代码
npm ci
npm run local
```

打开 [本机 Pathfinder](http://127.0.0.1:5173/)。本机模式直接使用本地 Supabase 服务，不读取前端环境文件。首次启动会应用仓库迁移。注册使用测试邮箱即可。本机默认启动 [Mailpit](http://127.0.0.1:54324/)，重置邮件仅投递到本机测试收件箱。可用另一个浏览器配置文件模拟教师和学生同时在线。

- `npm run local` 提供开发服务器。修改 Edge Function 后需要重启。
- `npm run local:preview` 将页面打包到独立的 `.local-preview` 再提供预览。它和开发模式默认使用相同端口，两者选其一运行。
- 按 Ctrl+C 停止页面与 Deno。需要停止数据库时，在前端目录执行 `npx supabase stop --workdir ..`。已有本机项目请核对项目名称和端口，避免误停其他服务。
- 可用 `PATHFINDER_PORT` 和 `PATHFINDER_EDGE_PORT` 覆盖默认端口 5173 和 54881。更改前端端口时，邮件和 GitHub 回调还要在本机 `supabase/config.toml` 的 `additional_redirect_urls` 加入实际地址并重启本机 Supabase。使用单独测试项目时，为启动和测试进程设置相同的 `PATHFINDER_STACK`，指向包含 `supabase/config.toml` 的项目目录。

已有本机数据库更新代码后，先在前端目录运行 `npx supabase migration up --local --workdir ..`，再重启本机服务。更新不会清空旧计划。复习和打卡按 UTC 日期计，作业截止时间按用户的本地时区输入和显示。

### 本机模型

注册、班级、资料和私信可以在没有模型时运行。使用 AI 功能时，启动 Ollama 并准备模型。

```bash
ollama pull qwen3:4b
npm run local
```

默认调用本机 11434 端口的 Ollama `/api/chat`。也可使用支持 Chat Completions 和 JSON Schema 的本机服务。

```bash
PATHFINDER_MODEL_URL=http://127.0.0.1:8080/v1 PATHFINDER_MODEL=my-local-model npm run local
```

指定模型地址后，默认使用 OpenAI 兼容协议。若使用自定义 Ollama 端口，另设 `PATHFINDER_MODEL_PROTOCOL=ollama`。本地启动器仅接受回环地址。模型输出经过结构校验，内容和开放题的判断仍可能出错。

讲义按换行分段，提交给 AI 的文本为 20 至 12,000 个字符，最多 200 段。PDF 文件留在浏览器内。教师发布作业时会将题目、选项、解析和所用讲义保存到班级，学生交卷后可查看原文。请只使用可以分享的内容。服务端会核对引文能否在原文中找到，教师仍需检查题意与正确答案。

### 测试

在前端目录运行 `npm run check` 执行 ESLint、TypeScript、Vitest、Deno 检查与测试，以及生产构建。启动本机开发或预览服务后，在另一个终端运行以下命令。

```bash
cd pathfinder-代码
npx playwright install chromium
npm run test:backend
npm run test:e2e
```

有本机模型时，可再运行 `npm run test:model` 和 `npm run test:e2e:all`。后者包含普通浏览器测试。集成测试会创建随机的本机临时用户，并在用例结束时清理。验证范围和失败处理见[验收记录](docs/verification.md)。

### 连接已有 Supabase 项目

开发模式可使用已配置的项目。先在前端目录执行 `cp .env.example .env.local`，填写公开 URL 与公开密钥，按实际 Provider 配置决定是否显示 GitHub 登录。执行 `npm run dev` 启动，或执行 `npm run build` 生成 `dist`。

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
VITE_GITHUB_LOGIN=false
VITE_PASSWORD_RECOVERY=false
```

`VITE_` 变量会进入浏览器。服务端密钥、GitHub Client Secret 和 AI API Key 不能放进前端环境文件。

## 后端与 AI 配置

更新已有项目时，先按时间顺序应用[复习](supabase/migrations/20261215000000_add_spaced_mistake_reviews.sql)、[班级作业](supabase/migrations/20261215010000_class_assignments.sql)和[起点测验](supabase/migrations/20261215020000_add_placement_retests.sql)迁移，再部署 `ai` Edge Function 和前端。保留 `supabase/functions/_shared` 目录中的共享题库。已跳过测验的旧计划继续沿用原来的难度调整逻辑。

以下命令用于已获授权的目标项目。在仓库根目录使用 Supabase CLI，先确认目标环境和待应用的迁移。

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase secrets set \
  AI_API_KEY=YOUR_AI_API_KEY \
  AI_BASE_URL=https://api.openai.com/v1 \
  AI_MODEL=gpt-4o-mini \
  ALLOWED_ORIGINS=https://pathfinder-ai-learning.pages.dev
supabase functions deploy ai
```

`AI_BASE_URL` 可以替换为其他兼容 OpenAI Chat Completions API 的服务。只有服务支持严格 JSON Schema 时才设置 `AI_JSON_SCHEMA_MODE=enabled`。

管理员权限由可信管理员按已核实的用户 ID 授予。

```sql
update public.profiles
set role = 'admin'
where id = 'REPLACE_WITH_VERIFIED_USER_UUID';
```

## 登录配置

邮箱注册和新密码至少 8 位，已有密码登录只检查非空。已登录的邮箱用户可在设置中输入当前密码并修改密码。独立本机环境默认允许直接注册，以便运行自动化测试。生产环境需启用邮箱确认和更改密码时验证当前密码，配置步骤见下文。

忘记密码时可通过邮件重置。生产构建默认隐藏该入口。配置目标项目的 [SMTP](https://supabase.com/docs/guides/auth/auth-smtp)、回跳白名单并验证投递后，设置 `VITE_PASSWORD_RECOVERY=true` 重新构建。重置链接需要在发起请求的浏览器打开。未启用时提供联系管理员的指引。本地启动器检测到 Mailpit 后自动显示找回密码入口，设置 `PATHFINDER_LOCAL_RECOVERY=false` 可以关闭。

GitHub 使用 PKCE。若尚未配置 GitHub Provider，明确设置 `VITE_GITHUB_LOGIN=false`。本机启动器默认隐藏该入口，启用需要本机 Auth Provider 另行配置并设置 `PATHFINDER_LOCAL_GITHUB=true`。

404、邮件限流、密码登录和 OAuth 错误的完整排查记录见
[`docs/authentication-troubleshooting.md`](docs/authentication-troubleshooting.md)。

### 1. Supabase URL Configuration

在 Supabase Dashboard 的 **Authentication → URL Configuration** 中设置：

```text
Site URL:
https://pathfinder-ai-learning.pages.dev/

Redirect URLs:
https://pathfinder-ai-learning.pages.dev/**
http://localhost:5173/**
http://127.0.0.1:5173/**
```

### 2. GitHub OAuth

在 GitHub **Settings → Developer settings → OAuth Apps** 创建 OAuth App：

```text
Homepage URL:
https://pathfinder-ai-learning.pages.dev/

Authorization callback URL:
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

然后在 Supabase **Authentication → Providers → GitHub** 中启用 GitHub Provider，并填写 GitHub OAuth App 的 Client ID 和 Client Secret。Client Secret 只应保存在 GitHub 与 Supabase 的官方控制台。

完成 GitHub 授权后，应用会根据用户资料分流。

```text
Cloudflare Pages → GitHub 授权 → Supabase callback → 身份设置或目标页面
```

应用使用 HashRouter，并显式兑换 Supabase 回调授权码、清理认证参数，再加载用户资料。取消授权、授权码过期或缺少 PKCE 校验信息时会返回可重试的登录页。失效会话会清理当前会话；暂时的网络或资料加载失败则提供重试和返回登录入口。

### 3. 邮箱密码

先配置生产环境的自定义 SMTP 和回跳白名单。再在 Supabase **Authentication → Sign In / Providers → Email** 中启用邮箱注册和 **Confirm email**，将最小密码长度设为 8，并启用 **Require current password when changing password**。使用测试邮箱验证注册、重发以及同浏览器确认注册。[邮件配置](https://supabase.com/docs/guides/auth/auth-smtp) · [密码安全配置](https://supabase.com/docs/guides/auth/password-security)

更改认证设置后请在目标环境重复验证登录、改密和邮件回跳。详见[账户配置与排查说明](docs/authentication-troubleshooting.md)。

## Cloudflare Pages 部署

在 GitHub 仓库中设置以下 Actions Variables。可选变量 `VITE_GITHUB_LOGIN` 和 `VITE_PASSWORD_RECOVERY` 分别控制 GitHub 和密码找回入口。缺省时保留 GitHub 入口并隐藏密码找回入口。

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
CLOUDFLARE_ACCOUNT_ID
```

部署还需要以下 Actions Secret。

```text
CLOUDFLARE_API_TOKEN
```

Cloudflare Token 需要 **Account / Cloudflare Pages / Edit** 权限。推送到 `main` 后，`.github/workflows/deploy-cloudflare.yml` 会自动安装依赖、检查代码、构建并发布站点。

分支合并请求和手动触发的 [verify 工作流](.github/workflows/verify.yml) 使用本地数据库与 Chromium，运行不依赖真实模型的用例。前端发布不会自动更新 Supabase 的迁移和 Edge Function。发布本次学习功能时需要同时部署匹配的 `ai` 函数。

## 安全说明

- 前端只使用 Supabase anon/publishable key，数据权限由数据库 RLS 控制。
- AI API Key 只保存在 Supabase Edge Function Secrets。
- GitHub Client Secret 只保存在 Supabase Provider 配置中。
- Service Role Key 拥有高权限，不得写入前端、日志或仓库。
