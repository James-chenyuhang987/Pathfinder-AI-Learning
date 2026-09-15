# Pathfinder AI Learning

Pathfinder 是一个面向学生与教师的自适应 AI 学习平台。系统根据学习目标和每日反馈生成学习计划，并通过练习、AI 评估、错题复习和苏格拉底式对话持续调整学习路径。

生产环境：<https://pathfinder-ai-learning.pages.dev/>

## 主要功能

- **个性化学习计划**：根据基础、目标、时间和冲突日期生成长期计划。
- **每日学习与评估**：生成每日内容和题目，保存答案、评分与学习进度。
- **AI 学习助手**：提供苏格拉底式对话、计划生成、答案评估和自适应建议。
- **错题本与知识图谱**：记录薄弱知识点、复习状态和重复错误。
- **学习社区**：支持提问、评论、点赞和 AI 内容审核。
- **新手引导与 EXP 奖励**：首次登录提供教程；完成学习和发布优质帖子可获得 EXP，并兑换专属头像框。学习和论坛奖励分别按用户每日最多发放一次。
- **多角色协作**：学生完成学习任务，教师通过班级码查看学生进度，管理员管理平台数据。
- **账户与界面**：提供个人主页、响应式界面以及英文/简体中文切换。

## 系统架构

本项目**不需要单独购买或维护传统后端服务器**。

| 部分 | 技术与职责 |
| --- | --- |
| 前端 | React 18、Vite、Tailwind CSS、React Router；静态文件部署到 Cloudflare Pages |
| 后端 | Supabase Auth、PostgreSQL、Realtime、Row Level Security 和 Edge Functions |
| AI 服务 | `supabase/functions/ai` 在服务端调用 OpenAI 兼容接口，AI 密钥不会进入浏览器 |
| 自动部署 | GitHub Actions 在 `main` 分支更新后执行 Lint、Build 并部署到 Cloudflare Pages |

主要目录：

```text
pathfinder-代码/                 React/Vite 前端
supabase/migrations/             数据库表、函数、权限和 RLS 策略
supabase/functions/ai/           AI Edge Function
supabase/config.toml             Supabase Auth 与 Edge Function 配置
.github/workflows/               Cloudflare Pages 自动部署
```

Supabase 数据库存储用户资料、学习计划、打卡记录、错题、班级、论坛、EXP 流水、头像框所有权、AI 对话和请求记录。所有业务表均启用 RLS，普通用户只能访问自己有权限的数据；每日任务生成和学习评分均由 Edge Function 完成，EXP 发放和头像框兑换由数据库事务处理，浏览器不能自行创建奖励任务、修改成绩或修改余额。

## 本地运行

需要 Node.js 22 和 npm。

```bash
cd pathfinder-代码
cp .env.example .env.local
npm install
npm run dev
```

在 `.env.local` 中配置：

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

`VITE_` 变量会进入浏览器构建产物，只能保存公开的 Supabase URL 和 anon/publishable key。不要将 `SUPABASE_SERVICE_ROLE_KEY`、GitHub Client Secret 或 AI API Key 写入前端环境变量或提交到仓库。

常用命令：

```bash
npm run lint
npm run typecheck
npm run build
npm run preview
```

## 后端与 AI 配置

安装 Supabase CLI 后，将本地配置连接到自己的 Supabase 项目：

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

管理员权限应通过可信 SQL 或 service-role 操作授予：

```sql
update public.profiles
set role = 'admin'
where email = 'admin@example.com';
```

## 登录配置

应用使用 Supabase Auth 的 PKCE 流程并持久化登录会话：

- **邮箱 + 密码**：支持直接注册和登录，密码至少 8 位。
- **GitHub OAuth**：保留第三方登录，不发送登录邮件。
- **Magic Link**：已下线，避免默认邮件服务的限流和链接过期问题。

注册需要完成邮箱确认后才能登录，以防止未验证邮箱抢注和同邮箱 OAuth 账户关联导致的账户接管。请在 Supabase 中配置可靠的自定义 SMTP；首版暂不提供邮件找回密码，忘记密码时需要使用 GitHub 登录或联系管理员。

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

登录流程为：

```text
Cloudflare Pages → GitHub 授权 → Supabase callback → #/Dashboard
```

应用使用 HashRouter，并在进入 React Router 前处理 Supabase 回调错误，避免认证回调与前端路由冲突。

### 3. 邮箱密码

在 Supabase **Authentication → Sign In / Providers → Email** 中启用邮箱注册，开启 **Confirm email**，并将最小密码长度设为 8。生产环境必须配置可靠的自定义 SMTP，仓库中的 `supabase/config.toml` 必须保持相同配置。

注册完成后，用户必须确认邮箱才能登录。首版不提供忘记密码功能；不要使用 Supabase 默认邮件额度承担生产邮件。

## Cloudflare Pages 部署

在 GitHub 仓库中配置以下 Actions Variables：

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
CLOUDFLARE_ACCOUNT_ID
```

再添加 Actions Secret：

```text
CLOUDFLARE_API_TOKEN
```

Cloudflare Token 需要 **Account / Cloudflare Pages / Edit** 权限。另需创建 Supabase Access Token，并将其作为 Actions Secret `SUPABASE_ACCESS_TOKEN` 保存。推送到 `main` 后，`.github/workflows/deploy-cloudflare.yml` 会先安装依赖、检查代码并构建，再部署 `ai` Edge Function，最后发布站点；Edge Function 部署失败时不会发布前端，避免前后端 action 版本不一致。

## 安全说明

- 前端只使用 Supabase anon/publishable key，数据权限由数据库 RLS 控制。
- AI API Key 只保存在 Supabase Edge Function Secrets。
- GitHub Client Secret 只保存在 Supabase Provider 配置中。
- Service Role Key 拥有高权限，不得写入前端、日志或仓库。
