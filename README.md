# 🧭 Pathfinder: 适应性教育激励 AI Agent 系统

本项目为我与团队共同努力的结果，感谢所有团队成员

> **核心愿景**：打破传统学习系统的静态模板限制，利用大语言模型（LLM）与数学建模，让“死的”固定内容“活起来”，实现极致个性化与自适应激励。

## 🧠 核心概念界定 (Conceptual Framework)

本项目不仅是一个教学工具，更是一个具备完整认知闭环的智能体系统：

* **极致个性化 (Extreme Personalization)**：超越预设模板，根据用户实时的**思想深度**、能力水平及兴趣偏好，动态生成定制化内容、难度及呈现形式（如 AI 思维导图、细化 Chatbot）。
* **自适应激励 (Adaptive Incentive)**：结合**行为经济学辅助理论**与数学建模（优化模型、反馈控制），动态调整激励策略（即时反馈、成就解锁、计划重构），提升学习动机。
* **思想深度监测**：通过**提示词工程 (Prompt Engineering)** 引导 LLM 分析用户输入的逻辑严谨性、跨知识点关联等指标，量化评估认知加工水平，而非仅停留在知识回忆。

## ⚙️ 智能体架构：感知-规划-行动-反馈

Pathfinder 严格遵循 AI Agent 的工业级架构设计：

### 👁️ 感知 (Perception) - 实时状态监测
* **逻辑量化**：利用 LLM 实时监测用户的学习状态。
* **深度评估**：通过多维指标（问题细化程度、逻辑严谨性）对用户进行“画像”，实现对思想深度的实时感知。

### 🗺️ 规划 (Planning) - 动态路径生成
* **路径演化**：基于感知到的能力数据，AI 动态生成最优学习路径。
* **长短计划协同**：初期基准计划随用户实时反馈进行分钟级的重构与调整。

### 🛠️ 行动 (Action) - 个性化输出
* **内容激活**：将静态教材转化为实时响应的动态交互流。
* **自适应激励输出**：输出不仅包含知识，还包含基于行为经济学设计的阶段性评估与成就激励。

### 🔄 反馈 (Feedback) - 数学建模优化
* **模型驱动**：引入数学优化模型对学习过程进行定量分析。
* **算法示例**：采用记忆/信息量负相关模型优化复习间隔：
  $$f(p)=\frac{k}{p^n}$$
  通过反馈控制循环，不断修正 Agent 的后续行动策略。

## ✨ 技术特色

1.  **ReAct 行为逻辑**：Agent 遵循“观察-思考-行动”的循环，确保推理过程透明可追踪。
2.  **物理隔离架构 (The Front-End Trinity)**：
    * **HTML**：定义系统骨架。
    * **CSS**：负责极致的科技感动效（全息投影、粒子连线、逻辑雪花屏）。
    * **JavaScript**：驱动核心 Agentic Loop 与 API 异步通讯。
3.  **提示词工程栈**：内置针对教育场景优化的元提示词框架，降低 AI 幻觉，提升输出的逻辑稳定性。

## 🚀 实践目标
本项目后续将通过**系统设计、原型开发与用户实证测试**三位一体的流程进行验证，旨在探索 AI 在教育公平化与个性化领域的极致可能性。

## 🌐 Cloudflare Pages 部署

网页应用位于 `pathfinder-代码/`，部署工作流位于
`.github/workflows/deploy-cloudflare.yml`。仓库 Actions Variables 需要配置
`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY` 和
`CLOUDFLARE_ACCOUNT_ID`，Actions Secret 需要配置
`CLOUDFLARE_API_TOKEN`。之后推送到 `main` 会自动部署到：

```text
https://pathfinder-ai-learning.pages.dev/
```

认证、数据库、实时对话与 AI 调用由 Supabase 提供。数据库迁移和 Edge Function
位于 `supabase/`；AI 密钥只保存在 Edge Function secrets 中，不会进入网页 bundle。
完整配置步骤见 `pathfinder-代码/README.md`。

<img width="1418" height="810" alt="截屏2026-05-11 17 47 29" src="https://github.com/user-attachments/assets/f940c7b5-4405-42ae-92a7-5e8537b2b322" />
<img width="1424" height="792" alt="截屏2026-05-11 17 46 59" src="https://github.com/user-attachments/assets/48477e62-6048-44bd-9c1f-3c13fded56a0" />

---
*本项目由 Pathfinder 研发团队开发，致力于通过 AI 技术路线实现教育范式的微创新。*
