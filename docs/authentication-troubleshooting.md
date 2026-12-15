# Pathfinder 登录与会话排查

## 当前流程

邮箱注册直接生成会话。首次进入后，学生可以跳过入班，教师需要输入班级名称。再次登录时，学生默认进入 `#/Dashboard`，教师进入 `#/TeacherDashboard`。已有权限的页面深链接可以保留。普通用户打开管理员链接时返回自己的首页。

GitHub 登录依赖 Supabase Provider 和同一浏览器中的 PKCE 校验信息。确认配置之前，可以用 `VITE_GITHUB_LOGIN=false` 隐藏入口。更改构建变量后需要重新启动开发服务器或重新构建。独立本机模式默认不显示 GitHub。

## 对照现象排查

| 现象 | 应用处理 | 下一步 |
| --- | --- | --- |
| 需要完成应用配置 | 前端缺少有效项目 URL 或公开密钥 | 检查构建时的两个 `VITE_SUPABASE_` 变量，替换示例值。使用本机服务可直接运行 `npm run local` |
| 密码不正确 | 邮箱去空格并转小写，密码保留原样。旧密码只检查非空 | 核对邮箱、输入法与大小写。新注册和更改密码要求至少 8 位且两次一致 |
| 邮箱已注册 | 显示登录引导 | 切换到登录标签，使用已有账号 |
| 提示确认邮箱 | Auth 返回未确认邮箱或注册未创建会话 | 对照目标项目的邮箱确认设置和 SMTP 配置。仓库默认关闭注册确认 |
| 尝试次数过多 | 提示稍后重试 | 等待服务端限流窗口结束。当前注册登录不使用 Magic Link |
| 账户加载失败 | 隐藏受保护页面，提供重试和返回登录入口 | 检查网络、`profiles` 查询、用户资料触发器、数据库迁移及行级权限。保留用户 ID 用于排查，勿记录密码或令牌 |
| 浏览器刷新后退出 | 会话失效时回到登录表单 | 核对是否切换了域名、端口、浏览器配置文件或禁用存储。确认项目地址与密钥属于同一环境 |
| GitHub 返回 404 或授权失败 | 清理回调参数，显示可重试提示 | 从原浏览器重新发起授权，核对下方两组 URL。避免重复打开已使用的授权链接 |
| 入班失败 | 保留输入和原班级归属 | 向教师核对六位班级码。首次使用可跳过，再在设置中加入 |
| 忘记密码 | 已登录的邮箱用户可通过设置并凭当前密码改密 | 已启用恢复邮件时使用“忘记密码”，在原浏览器打开最新邮件。未开启时联系管理员 |

## 邮箱配置

```toml
[auth]
minimum_password_length = 8

[auth.email]
enable_confirmations = false
require_current_password = true
```

当前注册设置不会验证邮箱归属。线上项目请在 Supabase 的邮件身份验证设置里另行启用 [Require current password when changing password](https://supabase.com/docs/guides/auth/password-security)。前端传入当前密码，实际校验由 Auth 服务执行。[本地配置说明](https://supabase.com/docs/guides/local-development/cli/config)中的 `auth.email.require_current_password` 对正规找回密码流程有例外。

## 找回密码

- 使用[官方密码恢复流程](https://supabase.com/docs/guides/auth/passwords)。点击“忘记密码”后提交邮箱，用户收到的链接先回到 Supabase，再跳转到 Pathfinder。请使用同一浏览器配置文件和相同站点地址，使用新标签页也可以。链接失效时重新申请。
- 应用通过 SDK 确认 PKCE 对应的 `redirectType`。回调成功后，当前标签页记录需要重置的账户 ID，刷新仍可继续。URL 参数本身无法打开重置表单。设置成功后通过认证事件同步其他标签页，用户可以进入应用或退出再登录。
- 生产构建只有明确设置 `VITE_PASSWORD_RECOVERY=true` 才显示入口。先配置 [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) 和允许的回跳地址，再完成测试投递。重置邮件与注册确认分别控制。
- 本机通过 Mailpit 捕获邮件，默认访问 [本机收件箱](http://127.0.0.1:54324/)。已有 Supabase 实例未启用 Mailpit 时，启动器会隐藏入口。可使用 `PATHFINDER_LOCAL_RECOVERY=false` 明确关闭。

## GitHub 回调地址

GitHub OAuth App 的 Authorization callback URL 应指向对应项目的 Supabase Auth。使用托管项目时格式如下。

```text
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

在 Supabase Authentication 中启用 GitHub Provider 并设置 Client ID 和 Client Secret。前端回到当前站点的 origin 和 pathname。URL Configuration 需要允许实际使用的返回地址。

```text
Site URL
https://pathfinder-ai-learning.pages.dev/

Redirect URLs
https://pathfinder-ai-learning.pages.dev/**
http://localhost:5173/**
http://127.0.0.1:5173/**
```

GitHub Client Secret 只保存在 Provider 配置中。多环境或子路径部署需核对包含站点路径的返回地址。

## 回调与会话实现

- [Supabase 客户端](../pathfinder-代码/src/api/supabaseClient.js) 使用 `flowType: "pkce"`、`persistSession: true` 和 `autoRefreshToken: true`。通过 `experimental.appendPkceFlowIdToRedirects` 区分多标签页发起的授权。
- [回调处理](../pathfinder-代码/src/lib/auth-redirect.js) 关闭 SDK 自动回调识别后显式执行一次 `exchangeCodeForSession`，将 `sb_flow_id` 作为 flowId 传入。成功、过期、缺少校验信息和空授权码都会清除认证参数，保留合法路由与无关查询。认证错误 hash 不会送入 HashRouter。浏览器后退可恢复登录按钮。
- [认证请求](../pathfinder-代码/src/lib/auth-fetch.js) 对 Auth 请求及响应体设置 15 秒超时。账户操作的外层超时为 20 秒。网络或资料读取失败时提供重试，避免一直转圈。
- [认证上下文](../pathfinder-代码/src/lib/AuthContext.jsx) 合并同一用户的并发资料请求。用户切换或退出时清空查询缓存、使旧请求失效并卸载旧页面。退出使用当前会话范围，同一浏览器的其他标签会收到更新。
- 计划草稿按用户隔离，答题草稿按用户和课程记录隔离，私信输入按会话区分。登录后若浏览器禁止持久存储，关闭或刷新页面可能丢失本机草稿。

## 核验路径

在前端目录运行 `npm test` 验证模拟 HTTP、真实 SDK 和组件行为。使用本机服务执行 `npm run test:e2e -- auth.spec.js classroom.spec.js recovery.spec.js` 验证注册、改密、邮件重置、跨标签、学生入班、教师建班与管理员路由。[验收记录](verification.md) 说明本机、模拟故障和生产环境的边界。

生产 OAuth 还需使用已配置的测试身份完成授权、取消授权、刷新、退出、重新登录。请仅记录结果和错误码，避免分享回调 URL、验证码和会话令牌。
