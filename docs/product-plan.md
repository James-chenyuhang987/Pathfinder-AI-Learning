# Pathfinder 产品计划与验收

目标是让学生从注册走到完成一节课、查看反馈和复习，让教师能建班、邀请学生并跟踪进度。保留现有 React、Supabase 与 Cloudflare Pages 部署结构，新增功能在同一套账户和数据上工作。

## 参考与取舍

- [Moodle Dashboard](https://docs.moodle.org/en/Dashboard) 把课程概览与时间线放在首页。Pathfinder 首屏优先显示今天要做的事，下一步随进度变化，提供计划和复习入口。
- [Google Classroom 加入班级](https://support.google.com/edu/classroom/answer/15605102?hl=en-GB) 将账号选择和班级码分开。首次设置允许跳过，之后可以在设置页加入班级并核对归属。
- [web.dev 登录表单实践](https://web.dev/articles/sign-in-form-best-practices) 指导标签、自动填充、键盘提交和密码显示。登录和注册使用独立校验，失败后保留可纠正的输入。
- [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) 与 [用户资料](https://supabase.com/docs/guides/auth/managing-user-data) 指导同浏览器回跳、授权码兑换和用户资料关联。数据库以用户 ID 为准。
- [Supabase 密码恢复](https://supabase.com/docs/guides/auth/passwords)和[当前密码校验](https://supabase.com/docs/guides/auth/password-security)区分已登录改密与忘记密码。使用 [Mailpit](https://mailpit.axllent.org/docs/api-v1/) 在本机验证邮件与回调，避免向真实用户投递。
- [Supabase 本地开发](https://supabase.com/docs/guides/local-development/cli/getting-started) 和 [数据库测试](https://supabase.com/docs/guides/database/testing) 指导隔离验证。线上账户、密钥和正式数据不进入测试。

## 实施顺序

1. 复查仓库、依赖和迁移。在隔离环境运行后端，记录起点和已知缺口。
2. 完成登录、注册、会话恢复、退出和角色分流。让首次设置可返回、可退出，补齐班级和账户管理。
3. 打通计划、每日练习、提交、反馈、错题、复习和教师查看。检查论坛、私信、奖励、个人资料和权限。
4. 优化中英文、移动端、无数据、请求中和失败状态。保留可恢复的学习进度。
5. 执行静态检查、自动测试、数据库及真实浏览器验收。记录真实服务与替代服务边界，并交付可复现的启动和验证说明。

## 验收依据

| 用户场景 | 通过条件 |
| --- | --- |
| 首次访问与回访 | 中英文可用，表单支持键盘，注册、登录、改密、找回、刷新、退出、重试可操作，OAuth 成功或失败均不遗留认证参数 |
| 身份与班级 | 教师进入教师工作台，学生进入学习首页。首次设置可返回，跳过班级后仍能加入，错误班级码可纠正 |
| 学习与复习 | 能创建计划、打开课程、提交答案、查看反馈、追踪进度并复习错题。刷新后进度一致 |
| 协作与账户 | 教师看到本班学生进度。资料修改、论坛、私信与奖励使用当前身份，切换账户后不混用数据 |
| 今日复习 | 新错题次日进入队列。独立作答后可核对答案，自评「再练」次日复习，连续答对的间隔可延长至 30 天 |
| AI 辅导 | 提示采用题目和当前解题步骤。首条是引导问题，下一条提供具体线索。学生能在错题订正后完成变式题 |
| 班级作业 | 教师核对预览并设截止时间。学生只能提交一次，提交后可查看解析。讲评排序仅统计当前成员已提交的答案 |
| 起点测验 | 支持跳过。在百以内加法主题下，测验影响第一课，按知识点展示历史和最近一次复测结果 |
| 讲义出题 | 支持粘贴或导入文本型 PDF。引用经原文核对，点击后高亮并可返回对应题目 |
| 发布质量 | 测试、检查、生产构建有可复查的结果。桌面与手机宽度均可完成主流程，文档说明本地运行和部署要求 |
