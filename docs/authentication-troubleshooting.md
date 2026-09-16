# 登录 404、Rate Limit 与 OAuth 错误解决记录

本文总结 Pathfinder 在 Cloudflare Pages、Supabase Auth 和 React `HashRouter` 组合下遇到的登录问题，以及最终采用的修复方案。

## 最终方案

- 使用 **邮箱 + 密码** 注册和登录，保留 **GitHub OAuth**。
- 移除 Magic Link；邮箱注册必须完成确认后才能登录，防止未验证邮箱抢注。
- 密码至少 8 位；首版不提供依赖邮件的忘记密码功能。
- 生产环境启用邮箱注册前，必须在 Supabase 配置可靠的自定义 SMTP。
- 在 React Router 启动前处理 Supabase 回调错误，避免 URL hash 冲突导致 404。
- 使用 Supabase PKCE、会话持久化和自动刷新能力维护登录状态。

最终登录链路：

```text
邮箱密码：Cloudflare Pages → Supabase Auth → #/Dashboard

注册后如果没有立即收到确认邮件：
1. 先检查收件箱和垃圾邮件文件夹，并确认邮箱地址没有拼写错误。
2. 在登录页点击“重新发送确认邮件”。前端会强制等待 60 秒，Supabase 也会执行服务端邮件频率限制。
3. 只使用最新一封确认邮件；过期或重复链接可能无法完成确认。
4. 如果重发仍失败，检查 Supabase Authentication → SMTP Settings 和邮件服务商发送日志，不要通过关闭邮箱确认来绕过问题。
GitHub：Cloudflare Pages → GitHub 授权 → Supabase Auth callback → #/Dashboard
```

## 当前邮箱密码配置

前端使用 `signInWithPassword()` 和 `signUp()`，不会像 Magic Link 一样在每次认证时发送邮件。注册和登录共用以下约束：

- 邮箱统一去除首尾空格并转为小写。
- 密码至少 8 位，注册时必须再次确认。
- 错误密码统一提示“邮箱或密码不正确”，不暴露邮箱是否存在。
- 重复注册、账户关联失败等情况使用通用注册失败提示，并引导用户尝试登录或 GitHub。
- 注册完成后继续使用现有 `handle_new_user()` 触发器创建 `profiles`，再进入学生/教师身份设置。

生产 Supabase 与 `supabase/config.toml` 必须保持一致：

```toml
[auth]
minimum_password_length = 8

[auth.email]
enable_confirmations = true
```

启用邮箱确认会发送注册确认邮件，因此生产环境必须先配置可靠的自定义 SMTP，并监控发送限额。若 SMTP 未配置，应暂时关闭邮箱密码注册，而不是重新允许未验证邮箱直接登录。

## 问题一：Magic Link 登录后出现 404

### 原因

应用使用 React Router 的 `HashRouter`，正常页面路由位于 URL 的 hash 中：

```text
https://pathfinder-ai-learning.pages.dev/#/Dashboard
```

Supabase 在登录链接失效、过期或被拒绝时，也可能把错误参数放入 hash：

```text
#error=access_denied&error_code=otp_expired&error_description=...
```

`HashRouter` 会把这段认证错误误认为前端路由，因此尝试访问一个不存在的页面，最终显示 404。购买或迁移到另一台服务器无法解决这个问题，因为根因在浏览器 URL 和前端路由解析顺序。

### 修复

新增 `pathfinder-代码/src/lib/auth-redirect.js`，在 React Router 渲染前执行以下操作：

1. 检查 URL hash 和 query 中的 Supabase 认证错误。
2. 暂存 `error_code`，供登录页面显示正确提示。
3. 删除 URL 中的认证错误参数。
4. 将非法 hash 恢复为 `#/Dashboard`。
5. 使用 `history.replaceState()` 清理地址，不触发整页刷新。

入口文件在挂载 React 前调用它：

```js
import { captureAuthRedirectError } from "@/lib/auth-redirect";

captureAuthRedirectError();
```

关键点是处理顺序：**先规范化认证回调 URL，再启动 `HashRouter`**。

## 问题二：发送登录邮件时出现 Rate Limit

### 原因

这个错误来自 Supabase 默认邮件服务的发送限制，不是前端、Cloudflare Pages 或服务器故障。本项目排查时遇到的限制包括：

- 项目默认邮件额度较低，当时约为每小时 2 封。
- 同一邮箱的两次请求至少间隔 60 秒。
- 多次请求后，旧 Magic Link 可能失效，只能使用最新邮件。

因此，购买腾讯云服务器或更换前端托管平台不会增加 Supabase 的邮件额度。

### 前端缓解

`AuthGuard.jsx` 做了以下处理：

- 请求成功后启动 60 秒倒计时。
- 将截止时间保存到 `localStorage`，刷新页面也不能立即重复发送。
- 识别 HTTP `429`、`over_email_send_rate_limit`、`rate limit` 和 `too many requests`。
- 命中限流时显示明确提示，而不是统一显示“登录失败”。
- 提醒用户只使用最新收到的 Magic Link。

前端冷却可以减少误操作，但不能绕过服务端额度。若必须大量使用邮件登录，应在 Supabase 配置可靠的自定义 SMTP，并按照邮件服务商的额度和域名验证要求部署。

### 最终处理

Magic Link 已被邮箱密码认证取代，GitHub OAuth 继续保留。注册邮箱需要确认，注册后页面会提示检查邮箱；日常登录不会发送邮件，也不会再出现 Magic Link 过期问题。

## 问题三：GitHub OAuth 登录错误

### 正确的回调关系

GitHub OAuth App 的 callback 必须指向 **Supabase Auth callback**，不能直接指向 Cloudflare Pages：

```text
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

前端调用 Supabase 时，再通过 `redirectTo` 告诉 Supabase 授权完成后的最终页面：

```js
const redirectTo =
  `${window.location.origin}${window.location.pathname}#/Dashboard`;

await supabase.auth.signInWithOAuth({
  provider: "github",
  options: {
    redirectTo,
    scopes: "read:user user:email",
  },
});
```

两种地址职责不同：

| 地址 | 用途 |
| --- | --- |
| GitHub Authorization callback URL | GitHub 授权后先返回 Supabase |
| Supabase `redirectTo` | Supabase 建立会话后返回 Pathfinder |

### GitHub 设置

在 GitHub **Settings → Developer settings → OAuth Apps** 中配置：

```text
Homepage URL:
https://pathfinder-ai-learning.pages.dev/

Authorization callback URL:
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

生成 Client Secret 后，仅在 Supabase Dashboard 中使用，不要写入代码、聊天记录或前端环境变量。

### Supabase 设置

在 **Authentication → Providers → GitHub** 中：

1. 启用 GitHub Provider。
2. 填写 GitHub OAuth App 的 Client ID。
3. 填写 Client Secret 并保存。

在 **Authentication → URL Configuration** 中配置：

```text
Site URL:
https://pathfinder-ai-learning.pages.dev/

Redirect URLs:
https://pathfinder-ai-learning.pages.dev/**
http://localhost:5173/**
http://127.0.0.1:5173/**
```

如果 `redirectTo` 不在允许列表中，Supabase 可能拒绝回跳或退回错误地址。

## Supabase 客户端配置

项目使用以下认证选项：

```js
createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: "pkce",
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});
```

- `flowType: "pkce"`：使用更适合浏览器应用的授权码流程。
- `detectSessionInUrl: true`：自动读取 OAuth 回调。
- `persistSession: true`：刷新页面后保留登录状态。
- `autoRefreshToken: true`：自动刷新即将过期的访问令牌。

## 错误分类

登录页按认证方式显示安全且可操作的提示：

| 错误类型 | 判断方式 | 用户提示 |
| --- | --- | --- |
| 密码凭据错误 | `invalid_credentials` | 邮箱或密码不正确 |
| 密码过短 | 前端长度检查或 `weak_password` | 密码至少 8 位 |
| 注册邮箱无效 | `email_address_invalid` 等 | 输入有效邮箱 |
| 请求过于频繁 | `429` 或 rate limit 错误 | 稍后重试 |
| 其他注册失败 | 重复账户、无会话或服务错误 | 尝试登录、GitHub 或联系管理员 |
| OAuth 失败/取消 | `access_denied`、OAuth/provider 错误 | 重新发起 GitHub 授权 |

前端不直接展示 Supabase 原始错误，避免泄露账户状态或内部配置。

## 账户数据兼容

Supabase 的 `handle_new_user()` 数据库触发器会在新用户创建时写入 `profiles`：

- 优先读取 OAuth metadata 中的 `full_name`。
- 缺少姓名时使用邮箱前缀。
- `profiles.id` 与 `auth.users.id` 保持一致。

生产验证中，GitHub 授权成功后正确回到 Dashboard，并加载了原账户的学习计划和历史数据。

## 排查清单

如果再次出现登录问题，按以下顺序检查：

1. 确认生产网址可以正常打开，前端环境变量已配置。
2. 确认 Supabase Site URL 和 Redirect URLs 完整且使用正确协议。
3. 确认 GitHub callback 指向 Supabase，而不是 Cloudflare Pages。
4. 确认 Supabase GitHub Provider 已启用且 Client ID/Secret 匹配。
5. 检查浏览器地址中是否残留 `error_code` 或错误 hash。
6. 确认 Email Provider 已启用、Confirm email 已开启、最小密码长度为 8。
7. 确认注册成功后登录页显示确认邮件提示和“重新发送确认邮件”入口，并且重发按钮有 60 秒冷却。
8. 使用错误密码时确认页面只显示通用凭据错误。
9. 确认登录成功后 URL 为 `#/Dashboard`，并检查原有数据是否加载。

## 安全边界

- `VITE_SUPABASE_URL` 和 anon/publishable key 可以用于前端，数据权限由 RLS 保护。
- GitHub Client Secret、Supabase Service Role Key 和 SMTP 密码不得放入 `VITE_` 变量。
- OAuth Secret 只保存在 GitHub/Supabase 官方控制台。
- AI API Key 只保存在 Supabase Edge Function Secrets。
- 日志和截图中不要暴露访问令牌、授权码或私密密钥。
- 关闭注册邮箱确认意味着邮箱未经验证；不要把邮箱地址本身当作可信身份凭证。