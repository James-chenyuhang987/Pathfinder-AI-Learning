# Pathfinder 本机验收记录

验收对象为本机工作区的生产模式构建，连接本机 Supabase、Deno 服务、Mailpit 和 Ollama。测试账号使用随机的 `@example.test` 地址。

[更新日志](../CHANGELOG.md) · [产品计划与设计参考](product-plan.md) · [启动与部署](../README.md) · [登录排查](authentication-troubleshooting.md)

## 2026-12-15 五项学习功能验收

本轮 **152 项通过**，其中 Vitest 98 项、Deno 12 项、Playwright 42 项。Chromium 的 42 项包含 9 项真实模型场景，未跳过任何用例。相同用例的重复执行只计一次。

| 场景 | 实测结果 |
| --- | --- |
| [今日复习](../pathfinder-代码/e2e/today-review.spec.js) | 归档计划仍可复习，缺少答案的旧题会跳过。口径按 UTC 日期。验证了先答后看、分组、保存失败重试、双窗口并发和 1、3、7、14、30 天间隔。常规复习不请求模型。 |
| [逐题提示与变式](../pathfinder-代码/e2e/practice.spec.js) | 以 27 + 18 验证两次提示都读取当时的步骤，未直接给出 45。订正三角形错题后可以完成同一知识点的变式。原题重复、选项重复或引文不匹配时会拒绝不合格的题组。 |
| [作业与讲评](../pathfinder-代码/e2e/assignments.spec.js) | 教师按知识点预览，切换到两页 PDF 出题并发布。学生无个人计划时从首页进入，刷新和提交失败后能保留选择。学生答对 2/3，教师看到 1/1 人交卷，第 2 题排在讲评首位。 |
| [起点测验与复测](../pathfinder-代码/e2e/placement.spec.js) | 可跳过，切换主题会移除原结果。答对 3/6 后第一课以无进位加法开场。进位加法从待练习变为练习中，复测 2/2 后通过，刷新保留两次作答。另有[固定题库与难度分界测试](../pathfinder-代码/tests/placement.test.js)。 |
| [讲义与 PDF](../pathfinder-代码/e2e/practice.spec.js) | 验证中英文讲义、暂时断网后的重试、多页文本提取、空白和损坏文件处理。引用逐字匹配，点击跳回原段高亮，返回按钮将焦点交还对应题目。 |

- 本机 Node.js 26.9.0 和独立目录中的 Node.js 22.24.0 均通过 `npm run check`。独立目录使用 npm 10.9.11 从锁文件安装。浏览器访问 `npm run local:preview` 生成的生产模式构建，使用本机 Supabase、Mailpit 和 Ollama 的 `qwen3:4b`。
- [后端验收脚本](../pathfinder-代码/scripts/check-backend.mjs)另计。`npm run test:backend` 和 `npm run test:model` 均通过，覆盖班外访问、退班、交卷前的答案隔离、截止时间、重复提交、复测数据归属、课程批改及重复请求。Supabase 本机数据库检查未发现公共架构错误。
- 以上结果仅覆盖本机环境。发布前需按 [README](../README.md#后端与-ai-配置) 完成迁移并更新 Edge Function 和前端。模型生成的内容仍需核对，扫描件没有文字识别功能。

## 2026-12-15 回归复测

本轮共 **124 项通过**，包括 84 项 Vitest、9 项 Deno 和 31 项 Chromium 测试。浏览器测试包含 4 项本机模型场景，未跳过任何用例。Node.js 22.24.0 和 26.9.0 均通过 `npm run check`，相同用例只计一次。

| 复测范围 | 结果 |
| --- | --- |
| [私信](../pathfinder-代码/e2e/messages.spec.js) | 首条私信和未读数自动出现。阻断实时连接后能补收，切换会话保留草稿。加载 1,001 条历史消息后仍可发送并在刷新后看到新消息。 |
| [学习进度](../pathfinder-代码/e2e/progress.spec.js) | 101 节课、501 条错题均完整计入。验证旧成绩回退、无评分状态、资料加载失败后重试，以及 360 像素宽度下分组查看 13 个知识点。 |
| [成绩与难度](../supabase/functions/ai/lesson_test.ts) | 复习课不拉低进阶平均分。综合成绩低于 60% 时提示巩固，连续两课达到 90% 才加速。另测了教师端综合平均分和 UTC 日期边界。 |
| [后端及模型](../pathfinder-代码/scripts/check-backend.mjs) | `npm run test:backend` 和 `npm run test:model` 另计，均通过。覆盖真实注册、退出重登、班级与私信权限、模型回复、出题、批改和重复提交。 |

本次只验证本地构建。生产 OAuth、邮件投递和托管模型仍需按照文末的发布前核对项验证。

## 2026-12-14 首次验收

当日验收后复查，测试账户和恢复邮件都已清理。下表、浏览器明细和页面截图保留当日结果。

| 检查 | 结果 | 核验范围 |
| --- | --- | --- |
| `npm ci` | 通过 | Node.js 22.24.0、npm 10.9.11，在独立目录从锁文件安装 |
| `npm run lint`、`npm run typecheck` | 通过 | ESLint、TypeScript，含应用入口、认证及路由 |
| `npm test` | 81 项通过 | 9 个测试文件，包含认证、真实 SDK 与模拟 HTTP、草稿、计划、账户隔离和本地服务地址校验 |
| `npm run test:edge` | 8 项通过 | Deno 类型检查、普通课及轻量复习、答案映射、数值核对和模型回复校验 |
| `npm run build`、`npm run local:preview` | 通过 | Vite 打包、按需加载、浏览器访问本机预览。入口脚本、图标、插画均返回 HTTP 200 |
| `npm run test:backend` | 通过 | 真实注册、资料触发器、退出重登、计划保存、入退班可见性、私信权限、资料与奖励目录 |
| `npm run test:model` | 通过 | 已登录用户经本机 Deno 调用 Qwen 生成课程、批改、核对错题，重复提交返回已完成结果 |
| `npm run test:e2e:all` | 23 项通过，0 项跳过 | Chromium 桌面及手机宽度，含 4 项使用真实模型的用例 |
| `npm run test:e2e` | 19 项通过 | 独立 Node.js 22 安装复测。此组包含在上面的 23 项中 |
| 工作流与文件 | 通过 | 两个工作流的 YAML 解析和 `git diff --check`，未在远程 GitHub Actions 运行 |

前端、启动器、Deno 和浏览器合计 **112 项**自动化用例。后端与模型验收脚本另计。在 Node.js 22.24.0 下开启 GitHub 并关闭邮件找回，在 Node.js 26.9.0 下关闭 GitHub 并开启邮件找回，两组配置均通过 `npm run check`。登录测试分别覆盖已启用和已禁用的入口，也验证从找回密码返回时保留邮箱、清空密码。构建提示 Browserslist 数据可更新，Node.js 26 下测试环境提示本机存储接口为实验特性，均未阻止执行。

## 浏览器验收明细

| 入口 | 结果 | 已验证行为 |
| --- | --- | --- |
| [账户](../pathfinder-代码/e2e/auth.spec.js) | 8 项 | 中英文、显示密码、拒绝授权后的地址清理、注册与重复注册、身份设置返回、错误密码、改密、刷新、退出与跨标签同步、教师和管理员页面权限 |
| [找回密码](../pathfinder-代码/e2e/recovery.spec.js) | 3 项 | 本机 Mailpit 收信、PKCE 兑换、密码二次确认、刷新恢复、新旧密码验证、过期与限流、另一标签完成后同步 |
| [班级](../pathfinder-代码/e2e/classroom.spec.js) | 1 项 | 真实教师建班、学生后续入班、错误换班保留原归属、取消及确认退班、教师查看成员与反馈 |
| [学习](../pathfinder-代码/e2e/learning.spec.js) | 2 项 | 真实模型生成、审核、课程与批改。草稿刷新还原、错题复习、回到原课。360 像素手机宽度下模拟断网，重试成功后才归档旧计划 |
| [交流](../pathfinder-代码/e2e/community.spec.js) | 3 项 | 导师初始化失败手动重试、真实问答与刷新、发送失败保留输入、发帖审核、点赞、回复与公开资料 |
| [私信](../pathfinder-代码/e2e/messages.spec.js) | 2 项 | 两个真实会话相互收发、刷新可见、延迟失败后不覆盖另一收件人的草稿、失效链接返回 |
| [进度与奖励](../pathfinder-代码/e2e/progress.spec.js) | 4 项 | 超过 100 条的历史记录、知识图谱、个人资料、兑换头像框、切换账户隔离、复习失败后重试及批量错题顺序 |

## 页面证据

![登录页面](screenshots/login.webp)

[中文手机注册](screenshots/mobile-registration.webp) · [学习首页](screenshots/active-dashboard.webp) · [手机新计划](screenshots/mobile-active-plan.webp) · [教师工作台](screenshots/teacher-class.webp) · [手机讨论与 AI 回复](screenshots/mobile-discussion.webp)

![批改反馈](screenshots/feedback.webp)

批改测试故意将 15 道加法题全部回答为 0，用于检验错题是否真实产生。曾复现模型给出不同数值的参考答案、却将所有题目标为正确的问题。现在对可以直接比较的十进制数值独立核对，并用同一判定生成分数、报告和错题。模型对题意、参考答案及开放题的理解仍可能出错。

## 复现

首次运行需要 Docker、Node.js、npm 以及已启动的 Ollama。参考[本地运行说明](../README.md#本地运行)配置模型。

```bash
cd pathfinder-代码
npm ci
npx playwright install chromium
npm run check
npm run local:preview
```

使用另一个终端，在同一前端目录运行后端与浏览器验收。

```bash
npm run test:backend
npm run test:model
npm run test:e2e:all
```

本机默认使用 Supabase CLI 3.6.0、Deno 2.9.9 与 `qwen3:4b`。若只验证不依赖模型的部分，运行 `npm run test:backend` 和 `npm run test:e2e`。本次本机 Mailpit 已启用。若采用未启用 Mailpit 的已有环境，涉及真实收信的两项测试会明确跳过。

## 验收边界及发布前核对

1. 真实登录、数据库、服务端代码和本机模型均已运行。测试使用本地数据夹具构造部分历史、成绩和管理员身份，使用浏览器网络拦截模拟断网、限流和失败。手机测试使用 Chromium 的 360 和 375 像素视口，未在 iOS Safari 或实体手机上执行。
2. GitHub PKCE 通过真实 SDK 配合模拟授权响应验证，另测了取消和失效回跳。仍需在实际 GitHub OAuth App 与 Supabase Provider 中验证授权、返回地址和域名白名单。
3. 邮件找回在本机使用 [Mailpit](https://mailpit.axllent.org/docs/api-v1/)。生产入口默认关闭。配置 [SMTP](https://supabase.com/docs/guides/auth/auth-smtp) 与回跳地址后设 `VITE_PASSWORD_RECOVERY=true` 并重新构建。注册确认按原项目默认关闭，邮箱归属未经验证。
4. 在目标 Supabase 项目单独启用[当前密码校验](https://supabase.com/docs/guides/auth/password-security)。仅更新前端不会改变托管项目的 Auth 配置。还需部署匹配的 `supabase/functions/ai`，确认模型、密钥及访问来源配置。
5. 本次未向生产数据库写入数据，未发送外部邮件，未发布 Cloudflare Pages 或托管 Edge Function。线上 OpenAI 兼容提供方的具体响应和额度仍需独立验证。
