---
title: "Agent Skill 的构建、评测与安全"
date: "2026-12-05"
tags: ["Agent Skill", "Agent"]
category: "Agent 应用"
excerpt: "梳理 Agent Skill 方向的代表性论文，涵盖免训练的经验蒸馏、结合强化学习的技能学习与内化、Skill 效果评测以及混合攻击面的安全风险。"
---

Agent Skill 是一种基于文件系统的程序性知识封装：一个 Skill 对应一个目录，核心是包含 `name`、`description` 元数据与操作指南的 `SKILL.md`，可附带脚本、模板与参考资料。Agent 启动时只加载名称与描述，判断相关后再按需读取正文与附件，这种渐进式加载使大量 Skill 能够共存而不撑满上下文。

涉及的主要工作概览如下：

| 论文 | 方向 | Skill 来源与形态 | 核心机制或发现 |
|---|---|---|---|
| AWM / ASI | 免训练构建 | 成功轨迹 → 文本工作流 / 可验证 Python 函数 | 归纳可复用子流程；执行验证是相对文本技能提升的主因 |
| ReasoningBank | 免训练构建 | 自评的成功与失败轨迹 → 推理策略条目 | 抽象策略迁移更好；失败经验在提炼得当时带来正收益 |
| ASDA | 免训练构建 | 训练集错题 → 按子领域 × 错误类型组织的 Markdown | 配对评测追踪回退 $Q^-$；弱模型的 Skill 交给强模型反而性能下降 |
| SkillRL | 强化学习 | 教师蒸馏的分层 SkillBank（通用 + 任务专属） | 冷启动 SFT + GRPO + 定向进化；抽象显著优于原始轨迹记忆 |
| SAGE | 强化学习 | Agent 在任务链中自写的 Python 函数 | 跨任务复用奖励，训练模型写出能被后续任务复用的代码技能 |
| Skill0 | 强化学习 | 训练期 SkillBank → 推理期零 Skill 上下文 | 动态课程逐步撤出 Skill，将上下文中的能力内化进模型参数 |
| SkillCraft | 效果评测 | Agent 测试时封装的工具调用函数 | 扁平技能大幅省 token，深层嵌套因错误放大反而降成功率 |
| SkillsBench | 效果评测 | 人工编写 vs 模型自生成的 `SKILL.md` 技能包 | 87 任务配对评测平均 +16.6 个点；自生成 Skill 普遍为负收益 |
| Skills in the Wild | 安全分析 | 社区市场 3.1 万个真实 Skill | 26.1% 含漏洞，带脚本风险 2.12 倍，但提示注入检出仅 0.7% |
| Skill-Inject | 安全评测 | 23 个 Skill × 202 组指令注入任务 | Skill 全文皆指令，前沿模型上下文注入成功率普遍过半 |
| MalSkillBench | 安全评测 | 3,944 个恶意 Skill（代码 / 提示 / 混合，含沙箱验证） | 野外样本高度集中导致评估失真；单模态检测难以覆盖跨层攻击 |

---

# 一、免训练的 Skill 构建

这类方法不更新模型参数，而是从历史轨迹或错题中提炼可复用经验，存入外部库供推理时检索注入。

## 1. AWM 与 ASI

[AWM](https://arxiv.org/abs/2409.07429)（ICML 2025）与 [ASI](https://arxiv.org/abs/2504.06821) 来自同一研究组，前者将 Web Agent 的成功轨迹归纳为文本工作流，后者进一步改写为可执行、可验证的 Python 函数并加入动作空间。

不同的 Web 任务往往共享相同的子流程（如搜索商品、按名称查找地点）。AWM 从成功轨迹中提炼这类高频子流程，用 `{product-name}` 一类的占位符替换具体取值，每一步记录页面状态、选择理由与动作。它支持离线（从标注样例归纳）和在线（测试时由 LLM 评估器判成败，成功即归纳）两种模式。在 WebArena 上（GPT-4，在线模式），AWM 将成功率从 BrowserGym 基线的 23.5% 提升至 35.5%，超过了使用 14 条人工工作流的 SteP（33.0%）。但在 Mind2Web 上，AWM 的元素选择准确率更高，动作 F1 却略低于基线——Agent 容易照着文本工作流执行，即使页面状态已不匹配也很难判断何时偏离。

ASI 认为仅靠文本难以保证质量，于是将成功轨迹归纳为 `search_product(name)` 这样的高层函数，并设置严格的**执行验证**：用新函数改写原轨迹，删掉最后一次技能调用之后的原子动作（避免轨迹末尾残留答案造成虚假成功），再让 Agent 带着前缀重跑任务。候选函数必须同时满足任务成功、确实调用了新技能、每次调用均改变了环境状态三个条件才能入库。

这道门槛过滤掉了绝大多数候选：ASI 只有 15.6% 的归纳能通过验证（AWM 有 31.4% 会新增工作流）。在 WebArena（Claude 3.5 Sonnet）与购物子集消融中，两者的对比如下：

| 配置 | 技能形式与使用方式 | 成功率 | 平均步数 |
|---|---|---:|---:|
| 无技能（WebArena） | — | 32.7 | 5.6 |
| AWM（WebArena） | 文本工作流，放入记忆 | 36.3 | 5.9 |
| ASI（WebArena） | 验证过的程序，加入动作空间 | 40.4 | 5.0 |
| 购物子集消融 | 未验证文本，放入记忆 | 32.6 | — |
| 购物子集消融 | 验证过的程序，放入记忆 | 36.4 | — |
| 购物子集消融 | 验证过的程序转写为文本，放入记忆 | 39.0 | — |
| 购物子集消融 | 验证过的程序，加入动作空间 | 40.1 | — |

消融结果拆开了“验证”和“形式”两个因素：执行验证贡献了主要提升；而在同样经过验证的前提下，放入上下文供阅读时写成文本更好，作为工具直接调用时写成代码更好。技能的表现形式需要匹配它的使用方式。

## 2. ReasoningBank

AWM 一类方法只从成功轨迹提炼操作步骤，具体步骤难以跨网站迁移，失败轨迹也被直接丢弃。[ReasoningBank](https://arxiv.org/abs/2509.25140)（ICLR 2026）不存原始轨迹，也不限成功案例，而是从模型自评的成败经验中提炼推理策略。

每条记忆包含标题、一句话描述与策略正文。推理时按 embedding 相似度检索 Top-$k$ 注入系统提示；任务结束后由 LLM-as-a-judge 在无标准答案的情况下判成败——成功轨迹提炼有效策略，失败轨迹提炼反事实教训与待规避的陷阱，新条目直接追加进库。论文还结合了**记忆感知的测试时扩展（MaTTS）**：对同一任务并行生成多条轨迹或串行自我修正，再从成败轨迹的对比中提炼记忆。

在 WebArena 上，ReasoningBank 相对无记忆基线分别提升 +8.3（Gemini-2.5-flash）、+7.2（Gemini-2.5-pro）和 +4.6（Claude-3.7-sonnet），在 SWE-Bench-Verified 上也有 3.4–4.6 个点的提升。消融实验中有三点主要结论：

- **失败经验能否起效取决于提炼方式**：只用成功轨迹时成功率为 46.5%，加入失败轨迹后升至 49.7%；而 AWM 加入失败轨迹后反而从 44.4% 降到 42.2%，因为面向操作流程的归纳方式无法把失败转化为有效约束；
- **自评信号容忍一定噪声**：充当裁判的 Gemini-2.5-flash 判断准确率只有 72.7%，模拟实验显示裁判准确率在 70%–90% 之间时最终效果差别不大；
- **记忆与扩展相互放大**：在 WebArena 购物子集上，无记忆时扩展到 5 条并行轨迹仅从 39.0% 升到 42.2%，配合 ReasoningBank 则从 49.7% 升到 55.1%。

## 3. ASDA

[ASDA](https://arxiv.org/abs/2603.16112) 针对金融推理基准 FAMMA，实验以 Claude Haiku 3.5 / 4.5 为学生模型、Sonnet 4.5 为教师模型。与 GEPA、ACE 等输出整段扁平 prompt 的方法相比（在 FAMMA 上仅带来 0.4–3.3 个点提升），ASDA 将训练集错题蒸馏成按“子领域 × 错误类型”组织的两层技能目录：顶层 `SKILL.md` 充当导航索引，将关键词与失败模式映射到具体文件（如 `common/` 下的通用技能、`fixed_income/wrong_method_selection.md` 等）；文件内每个 pattern 依次写明知识缺口、适用条件、分步流程、正确代码与常见错误。推理时先由 LLM selector 读顶层索引选出相关文件，再注入学生 prompt。

ASDA 较具特色的设计是**双阶段迭代精炼**。初始技能库（warm-up）常同时存在两类问题：部分错题仍未覆盖，另一些原本答对的题在注入 Skill 后反而答错。每轮迭代在训练集上分别跑一次有、无 Skill，将题目划分为 $Q^+$（有 Skill 答对）、$Q^-$（Skill 引发的回退）和 $Q^{\text{gap}}$（覆盖缺口），再由教师将每道题归因到影响最大的技能文件：

<div style="overflow-x:auto">
<svg width="100%" style="max-width:780px;min-width:700px" viewBox="0 0 780 290" role="img">
<title>ASDA 的证据划分与双阶段精炼</title>
<desc>每轮迭代在训练集上分别评估有 Skill 和无 Skill 两种条件。有 Skill 答对的题记为 Q+；有 Skill 答错但无 Skill 答对的题记为 Q-，即 Skill 引发的回退；两种条件都答错的题记为 Q gap，即覆盖缺口。覆盖阶段处理 Q gap，重新评估后，安全阶段以 Q+ 为保持约束、Q- 为修复目标修订 Skill，每次修改都要通过验证门控。</desc>
<defs>
<marker id="asda-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
<path d="M2 1L8 5L2 9" fill="none" stroke="#888780" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</marker>
</defs>
<text x="242" y="20" font-size="13.5" text-anchor="middle" fill="currentColor" opacity="0.75">训练集上有 / 无 Skill 各评估一次</text>
<text x="175" y="48" font-size="12.5" text-anchor="middle" fill="currentColor" opacity="0.7">有 Skill 答对</text>
<text x="309" y="48" font-size="12.5" text-anchor="middle" fill="currentColor" opacity="0.7">有 Skill 答错</text>
<text x="100" y="92" font-size="12.5" text-anchor="end" dominant-baseline="central" fill="currentColor" opacity="0.7">无 Skill 答对</text>
<text x="100" y="160" font-size="12.5" text-anchor="end" dominant-baseline="central" fill="currentColor" opacity="0.7">无 Skill 答错</text>
<rect x="110" y="60" width="130" height="64" rx="8" fill="#E1F5EE" stroke="#0F6E56" stroke-width="0.6"/>
<text x="175" y="83" font-size="17" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#04342C">Q<tspan font-size="12" dy="-6">+</tspan></text>
<text x="175" y="106" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#085041">保持正确</text>
<rect x="244" y="60" width="130" height="64" rx="8" fill="#FCEBEB" stroke="#A32D2D" stroke-width="0.6"/>
<text x="309" y="83" font-size="17" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#501313">Q<tspan font-size="12" dy="-6">−</tspan></text>
<text x="309" y="106" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#791F1F">Skill 引发的回退</text>
<rect x="110" y="128" width="130" height="64" rx="8" fill="#E1F5EE" stroke="#0F6E56" stroke-width="0.6"/>
<text x="175" y="151" font-size="17" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#04342C">Q<tspan font-size="12" dy="-6">+</tspan></text>
<text x="175" y="174" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#085041">Skill 修复成功</text>
<rect x="244" y="128" width="130" height="64" rx="8" fill="#FAEEDA" stroke="#BA7517" stroke-width="0.6"/>
<text x="309" y="151" font-size="17" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#412402">Q<tspan font-size="12" dy="4">gap</tspan></text>
<text x="309" y="174" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#633806">覆盖缺口</text>
<text x="242" y="218" font-size="12.5" text-anchor="middle" fill="currentColor" opacity="0.7">归因：教师把每道题归到影响最大的技能文件</text>
<text x="242" y="238" font-size="12.5" text-anchor="middle" fill="currentColor" opacity="0.7">得到每个文件各自的修复、回退与缺口证据</text>
<rect x="430" y="36" width="330" height="62" rx="10" fill="#FAEEDA" stroke="#BA7517" stroke-width="0.6"/>
<text x="595" y="57" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#412402">① 覆盖阶段 · 处理 Q<tspan font-size="11" dy="4">gap</tspan></text>
<text x="595" y="80" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#633806">诊断技能为何没生效，修改或新增 pattern</text>
<path d="M595 100 L595 116" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#asda-arrow)"/>
<rect x="430" y="120" width="330" height="40" rx="8" fill="#F1EFE8" stroke="#888780" stroke-width="0.6"/>
<text x="595" y="140" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#444441">重新评估：修好的归入 Q<tspan font-size="10" dy="-4">+</tspan><tspan dy="4">，新回退归入 Q</tspan><tspan font-size="10" dy="-4">−</tspan></text>
<path d="M595 162 L595 178" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#asda-arrow)"/>
<rect x="430" y="182" width="330" height="62" rx="10" fill="#FCEBEB" stroke="#A32D2D" stroke-width="0.6"/>
<text x="595" y="203" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#501313">② 安全阶段 · 处理 Q<tspan font-size="11" dy="-5">−</tspan></text>
<text x="595" y="226" font-size="12.5" text-anchor="middle" dominant-baseline="central" fill="#791F1F">以 Q<tspan font-size="10" dy="-4">+</tspan><tspan dy="4"> 为保持约束、Q</tspan><tspan font-size="10" dy="-4">−</tspan><tspan dy="4"> 为修复目标修订 Skill</tspan></text>
<text x="595" y="272" font-size="12.5" text-anchor="middle" fill="currentColor" opacity="0.7">每次修改都需学生模型重做目标题，达到阈值才入库</text>
</svg>
</div>

每次修订都要经过验证门控，让学生模型带着新技能重做目标题并达到阈值才写入，否则重写或回退。在 FAMMA 测试集上，Haiku 3.5 经两轮迭代后，算术题从 41.00% 升至 58.33%（+17.33 个点），非算术题从 49.21% 升至 55.16%（+5.95 个点）；Haiku 4.5 分别提升 +5.99 和 +1.60 个点。实验中还有三点边界条件：

- **过度迭代会过拟合**：第 3 轮在算术与非算术题上均出现回落（58.33 → 54.33，55.16 → 51.98），技能开始贴合训练集残余错题；
- **自教保留大部分收益**：让 Haiku 3.5 仅凭题目与标准答案自行诊断错题并编写 Skill，warm-up 算术题仍提升 6.33 个点，达到 Sonnet 4.5 当教师（+8.67）的 73%；
- **弱模型的 Skill 不能直接迁移给强模型**：将 Haiku 3.5 的技能交给 Haiku 4.5，算术题反而下降 2.33 个点（开放题下降 6.21 个点），而 Haiku 4.5 用自己的技能可提升 5 个点。

自然语言推理类 Skill 往往与特定模型的错误分布绑定：弱模型的补丁会把强模型束缚在弱模型的推理路径上，更换模型版本后通常需要重新蒸馏。

> 免训练方向也有面向长期对话偏好的工程探索，如 [AutoSkill](https://arxiv.org/abs/2603.01145) 将用户反复提出的要求异步沉淀为带版本号的 `SKILL.md`，检索侧用相似度阈值拦截无关注入，入库前通过 `add / merge / discard` 查重合并。这类设计对维护 Skill 库很有参考价值，但该文未提供有 / 无 Skill 的定量质量对比，实际增益尚待检验。

---

# 二、强化学习与 Skill

免训练方法高度依赖基座模型自身的指令遵循与工具使用能力，对开源小模型常不稳定。将 Skill 引入强化学习后，工作分化出三条互补路线：训练模型**使用**外部技能库（SkillRL）、训练模型**自建**可复用技能库（SAGE），以及在训练结束后把技能**内化**进模型权重（Skill0）。

## 1. SkillRL

[SkillRL](https://arxiv.org/abs/2602.08234) 将经验抽象与策略优化绑定在一起：先由基座模型（Qwen2.5-7B-Instruct）采样轨迹，教师模型 o3 对成功轨迹提取决策模式、对失败轨迹提取反事实预防原则，构建两层结构的 SkillBank——通用技能 $\mathcal{S}_g$ 始终注入，任务专属技能 $\mathcal{S}_k$ 按 embedding 相似度过阈值后取 Top-$K$（$K=6$）。每条技能仅保留 `name`、`principle` 与 `when_to_apply` 三个字段，例如 ALFWorld 中的 `gen_001`（先遍览未访问容器再回访）和 `gen_014`（连续 3–5 步状态无变化时切换分支）。

训练分三步：先用 o3 生成技能引导的示范轨迹做**冷启动 SFT**（ALFWorld 7,500 条、WebShop 2,400 条），教会基座模型如何检索与引用技能；再在带技能上下文上运行 **GRPO**（$G=8$，0/1 结果奖励）；最后在训练中执行**递归进化**——每 5 步按任务类别验证一次，只对成功率低于 0.4 的类别采样失败轨迹，交由 o3 新增（每次最多 3 条）或修订技能，避免技能库无差别膨胀。训练过程中 SkillBank 从 55 条增长到 100 条。

在 Qwen2.5-7B 上，SkillRL 在 ALFWorld 达到 89.9%、WebShop 达到 72.7%，分别高出普通 GRPO 12.3 和 6.6 个点。消融实验清楚区分了各模块的贡献：

| 配置 | ALFWorld | WebShop |
|---|---:|---:|
| SkillRL 完整版 | 89.9 | 72.7 |
| 去掉动态进化 | 84.4 | 70.3 |
| 去掉分层（仅保留任务专属技能） | 76.8 | 61.4 |
| 去掉冷启动 SFT | 65.2 | 46.5 |
| 用原始轨迹替代技能库 | 61.7 | 50.2 |

用原始轨迹替代技能库降幅最大，直接印证了“蒸馏抽象优于原始记忆”；去掉冷启动 SFT 次之，说明未经训练的弱模型拿到技能也难以有效使用。附录还测试了去掉 o3、改由模型自任教师的效果：Qwen2.5-7B 自建技能后 ALFWorld 跌至 42.5%（低于无技能 GRPO 的 77.6%），而 1.1T 的 Kimi-K2.5 自任教师能从 71.2% 升至 88.5%，接近 o3 版的 91.4%。从试错中提炼高质量技能本身存在能力门槛。

## 2. SAGE

SkillRL 的技能库仍由教师维护，策略只负责“用”。[SAGE](https://arxiv.org/abs/2512.17102) 则基于 CodeAct，让模型在解题过程中自己编写可复用的 Python 技能函数，执行成功即入库供后续任务调用。论文首先发现，在 AppWorld 上单靠提示词让 Qwen2.5-32B 维护技能库，任务完成率只有 30.7%，远低于普通 ReAct 的 39.2%——开源模型需要通过训练学会建库与用库。

单个任务的成败无法衡量一个技能是否真的“可复用”，因此 SAGE 将同一场景下的两个相似任务 $(q^1, q^2)$ 组成任务链进行 **Sequential Rollout**：第一个任务生成的函数留在库中供第二个任务调用，奖励函数将跨任务复用显式纳入优化目标：

$$
\begin{aligned}
R^1 &= r^1 + \mathbf{1}[r^1=1]\cdot\mathbf{1}[r^2=1]\cdot\mathbf{1}_{\text{skill}}(q^2\mid q^1)\\
R^2 &= r^2 + \mathbf{1}[r^2=1]\cdot\mathbf{1}_{\text{skill}}(q^2\mid q^1)
\end{aligned}
$$

其中 $\mathbf{1}_{\text{skill}}(q^2\mid q^1)$ 表示第二个任务是否调用了第一个任务写出的函数。只有两题均成功且发生复用，第一个任务才能拿到额外奖励：

<div style="overflow-x:auto">
<svg width="100%" style="max-width:780px;min-width:700px" viewBox="0 0 780 232" role="img">
<title>SAGE 的 Sequential Rollout 与技能奖励</title>
<desc>同一场景的两个任务组成任务链。处理第一个任务时技能库为空，Agent 定义函数 f 并调用，成功后存入技能库；处理第二个任务时可以直接调用 f。第一个任务的奖励 R1 等于 r1 加复用奖励，仅当两个任务都成功且第二个任务用了 f 时加 1；第二个任务的奖励 R2 等于 r2 加复用奖励，仅当它成功且用了 f 时加 1。第二个任务的复用结果决定第一个任务能否获得额外奖励。</desc>
<defs>
<marker id="sage-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
<path d="M2 1L8 5L2 9" fill="none" stroke="#888780" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</marker>
<marker id="sage-credit-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
<path d="M2 1L8 5L2 9" fill="none" stroke="#BA7517" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</marker>
</defs>
<rect x="16" y="24" width="150" height="56" rx="9" fill="#EEEDFE" stroke="#534AB7" stroke-width="0.6"/>
<text x="91" y="43" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#26215C">任务 q¹</text>
<text x="91" y="63" font-size="12" text-anchor="middle" dominant-baseline="central" fill="#3C3489">技能库为空</text>
<path d="M168 52 L196 52" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#sage-arrow)"/>
<rect x="200" y="24" width="170" height="56" rx="9" fill="#E6F1FB" stroke="#185FA5" stroke-width="0.6"/>
<text x="285" y="43" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#042C53">定义函数 f 并调用</text>
<text x="285" y="63" font-size="12" text-anchor="middle" dominant-baseline="central" fill="#0C447C">执行成功则存入技能库</text>
<path d="M372 52 L400 52" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#sage-arrow)"/>
<rect x="404" y="24" width="150" height="56" rx="9" fill="#E1F5EE" stroke="#0F6E56" stroke-width="0.6"/>
<text x="479" y="43" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#04342C">技能库</text>
<text x="479" y="63" font-size="12" text-anchor="middle" dominant-baseline="central" fill="#085041">{ f }</text>
<path d="M556 52 L584 52" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#sage-arrow)"/>
<rect x="588" y="24" width="176" height="56" rx="9" fill="#EEEDFE" stroke="#534AB7" stroke-width="0.6"/>
<text x="676" y="43" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#26215C">任务 q²</text>
<text x="676" y="63" font-size="12" text-anchor="middle" dominant-baseline="central" fill="#3C3489">可以直接调用 f</text>
<path d="M190 82 L190 122" fill="none" stroke="#888780" stroke-width="1.25" stroke-dasharray="4 3" marker-end="url(#sage-arrow)"/>
<path d="M676 82 L676 122" fill="none" stroke="#888780" stroke-width="1.25" stroke-dasharray="4 3" marker-end="url(#sage-arrow)"/>
<rect x="16" y="126" width="354" height="58" rx="9" fill="#FAEEDA" stroke="#BA7517" stroke-width="0.6"/>
<text x="193" y="146" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#412402">R¹ = r¹ + 复用奖励</text>
<text x="193" y="168" font-size="12" text-anchor="middle" dominant-baseline="central" fill="#633806">仅当 q¹、q² 都成功且 q² 用了 f 时 +1</text>
<rect x="410" y="126" width="354" height="58" rx="9" fill="#FAEEDA" stroke="#BA7517" stroke-width="0.6"/>
<text x="587" y="146" font-size="14.5" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#412402">R² = r² + 复用奖励</text>
<text x="587" y="168" font-size="12" text-anchor="middle" dominant-baseline="central" fill="#633806">仅当 q² 成功且用了 f 时 +1</text>
<path d="M408 155 L374 155" fill="none" stroke="#BA7517" stroke-width="1.5" marker-end="url(#sage-credit-arrow)"/>
<text x="390" y="212" font-size="12.5" text-anchor="middle" fill="currentColor" opacity="0.7">第二个任务的复用结果，决定第一个任务能否拿到额外奖励</text>
</svg>
</div>

先以 Claude 3.5 Sonnet 示范轨迹做 SFT 冷启动、再用 GRPO 训练后，AppWorld Test-Normal 上的结果如下（场景完成率指同场景 3 个任务全部通过的比例）：

| 方法 | 任务完成率 | 场景完成率 | 平均步数 | 平均 token |
|---|---:|---:|---:|---:|
| Claude 3.5 Sonnet（ReAct） | 57.1 | 41.1 | 15.7 | 1,542 |
| Qwen2.5-32B + GRPO（无技能库） | 69.2 | 51.8 | 16.4 | 3,613 |
| Qwen2.5-32B，提示词驱动的技能库 | 30.7 | 19.6 | 13.4 | 2,988 |
| 　+ SFT | 55.2 | 41.7 | 11.4 | 1,340 |
| 　+ SAGE | **72.0** | **60.7** | 12.1 | 1,475 |

相对无技能库的 GRPO，SAGE 的场景完成率提高 8.9 个点、生成 token 减少 59%，也反超了提供示范数据的 Claude。局限在于默认评测仅在同一场景内共享技能，相当于假设检索完全准确。

## 3. Skill0

推理期挂载外部 Skill 有三个固有成本：检索噪声会引入无关提示、多轮对话中 Skill 文本反复计费、模型本身始终停留在“照说明书执行”而非真正掌握能力。[Skill0](https://arxiv.org/abs/2604.02268) 提出相反思路——**训练时用 Skill 引导探索，推理时完全撤掉 Skill（Skills at training, zero at inference）**，通过强化学习将外部 Skill 内化进权重。

如果直接全程不给 Skill 做 RL，模型难以探索出复杂的多步流程；如果全程完整注入 Skill，模型又会产生依赖，撤掉提示后表现大幅下降。Skill0 的做法是在 In-Context RL（结合视觉上下文压缩降低训练期开销）之上加入**动态课程（Dynamic Curriculum）**：离线先将每个 Skill 文件与对应验证子任务关联，训练期间随阶段线性收紧 Skill 预算（如 ALFWorld 三阶段预算依次为 `6 → 3 → 0`），并在验证子任务上对比“带 / 不带该 Skill”的在策略收益，只保留当前策略仍能从中获益的 Skill，已被掌握的优先撤出，直至预算归零。

在 ALFWorld、Search-QA 与 WebShop 上，推理阶段完全不注入 Skill 的 Skill0 取得了与外挂 Skill 方案持平甚至更高的表现，同时将每步上下文压缩至 0.5k token 以内：

- **Qwen2.5-VL-3B**：ALFWorld 87.9%、Search-QA 40.8%、WebShop 准确率 66.4%，分别比无 Skill 基线 AgentOCR 高出 +9.7、+6.6 和 +10.1 个点；每步仅消耗 0.38k / 0.18k / 0.49k token（对比 SkillRL 在 ALFWorld 上每步 2.21k token，降低超过 5 倍）；
- **Qwen2.5-VL-7B**：ALFWorld 达到 89.8%（与推理期挂载 SkillBank 的 SkillRL 89.9% 基本持平），Search-QA 44.4%，WebShop 准确率 74.2%；
- **课程消融**：训练全程保留固定 Skill（不退火）的模型，在测试时撤掉 Skill 后成功率下降 12.3–13.3 个点；逐步撤出的课程则让模型在无 Skill 条件下平滑接管。

> Skill0 给出了推理期外挂之外的另一条路径：高频、稳定的核心流程可以在训练期借助 Skill 探索并内化进权重；外部 Skill 则留给长尾、易变或需要审计与热更新的规则。

---

# 三、效果评测

## 1. SkillCraft

现有工具调用基准多为短程、无重复子结构的任务，模型没有动力抽象复用。[SkillCraft](https://arxiv.org/abs/2603.00718) 构建了 126 个包含重复子结构的多步任务，只开放四个 MCP 原语（`list_skills`、`get_skill`、`save_skill`、`execute_skill`），考察 Agent 能否在测试时把重复的原子调用链封装成 Python 函数并复用。每个候选 Skill 入库前需通过 Coding Verifier 的三道检查：语法校验、运行时报错回传，以及输出质量检查（超过 50% 字段为空或 0 则拒绝）。

论文对比了**基础模式**（仅用原子工具）、**技能模式**（Skill 只能调用原子工具）和**嵌套模式**（允许 Skill 互相调用，最多 10 层）。

**代码封装主要降低开销，强模型的效率收益更大。** 三个闭源模型（Claude 4.5 Sonnet、GPT-5.2、Gemini 3 Pro）在技能模式下平均节省 68% 的 token 和 44% 的工具调用，其中 GPT-5.2 节省 79% token、成功率从 87% 升至 90%；五个开源模型平均节省 34% token 和 18% 工具调用，但中等模型的成功率增幅更明显（GLM-4.7 从 72% 升至 86%）。中间变量在代码内直接传递、不再每步序列化回模型上下文，是节省 token 的主因。

**深层嵌套损害可靠性。** 尽管嵌套模式下单个 Skill 的执行成功率仍达 95%–99%，任务成功率和效率反而退化：GPT-5.2 成功率从 90% 跌至 79%，token 从 0.26M 涨到 0.60M；Claude 4.5 Sonnet 成功率维持 96%，但 token 从 0.40M 涨到 0.63M。底层 Skill 在边界情况下返回 `null`，会在中层引发 `TypeError` 并沿调用树向上放大，而逐层排障的开销往往高于直接用原子工具重做。

**写 Skill 的模型比用 Skill 的模型更决定上限。** 在 8 个困难任务上交叉测试 4 个模型（行创建、列执行，执行者不能新建只能调用）：

![SkillCraft 跨模型复用热力图：左为任务成功率，右为 token 节省比例（负值表示开销增加）。图源：SkillCraft 论文 Figure 7](https://img.chenyangzhang.com/blog/skill-papers/skillcraft-cross-model.png)

Claude 创建的 Skill 交给任意模型执行，成功率均为 100%；GLM 创建的 Skill 交给 Gemini 执行只有 12%。但在 token 开销上，执行者依然有影响：GLM 执行 Claude 的 Skill 时反而多耗费 54%（论文正文将该格误述为节省 54%，与图不符）。

**强模型知道何时不该封装。** 轨迹显示，Claude 面对仅需 9 次调用的简单任务会直接用原子工具，面对 15 次调用的复杂任务才封装成 Skill；DeepSeek 则机械遵循提示，无论任务规模都尝试封装，在困难任务上连续三次语法报错后放弃。附录中的 Direct Exec 对照（直接写一次性脚本、不泛化复用）将 Claude 的 token 从 0.34M 进一步压到 0.16M，但 GPT-5.2 成功率从 90% 降到 85%——封装接口本身有额外成本，只有高频复用的模式才值得做成 Skill。

## 2. SkillsBench

[SkillsBench](https://arxiv.org/abs/2602.12670) 是首个将 Skill 本身作为评测对象的配对基准。论文先从四个属性界定 Skill（程序性、面向一类任务、包含 `SKILL.md` 等结构化文件、跨模型与 harness 可移植），将其与 Prompt、RAG、工具区分开：

| | Prompt | RAG | 工具 | Skill |
|---|:---:|:---:|:---:|:---:|
| 模块化、可复用 | × | ✓ | ✓ | ✓ |
| 程序性指导 | 有限 | × | × | ✓ |
| 可执行资源 | × | × | ✓ | ✓ |
| 跨模型可移植 | ✓ | ✓ | ✓ | ✓ |

最新公开版本包含 87 个容器化真实任务（覆盖 8 个领域，全部采用确定性 pytest 验证，不含 LLM 裁判），并在任务征集阶段严格审计防泄露：Skill 不得出现任务专属文件名、常量或直接解题命令，任务指令也不提示应调用哪个 Skill，由 Agent 借助渐进式加载自主发现。

在 Claude Code、Codex CLI、Gemini CLI 与 OpenHands 四个 harness（harness 的机制见 [为什么需要 Harness](/blog/why-harness)）共 18 组模型配置上，人工精选 Skill 将平均通过率从 33.9% 提升至 50.5%（+16.6 个百分点，归一化增益 25.5%）。但不同配置跨度很大，从 +4.1（OpenHands + Gemini 3.1 Flash Lite）到 +25.7（OpenHands + GLM 5.1）不等——同一套 Skill 的实际效果取决于具体的模型与 harness 组合。

按领域拆解，增益呈现明显的分布规律：

<div style="overflow-x:auto">
<svg width="100%" style="max-width:700px;min-width:600px" viewBox="0 0 700 284" role="img">
<title>SkillsBench 各领域的 Skill 增益</title>
<desc>引入人工精选 Skill 后，8 个领域在 18 组模型与 harness 配置下的平均通过率提升（百分点）：自然科学 28.8，媒体与内容 24.1，网络安全 18.9，工业与物理系统 15.7，金融与经济 14.2，办公与白领 12.6，软件工程 11.6，数学与运筹 9.7。</desc>
<text x="20" y="22" font-size="14" font-weight="600" fill="currentColor">引入人工 Skill 后的平均通过率提升（百分点，87 任务 × 18 配置）</text>
<line x1="186" y1="38" x2="186" y2="272" stroke="currentColor" stroke-width="0.8" opacity="0.35"/>
<text x="176" y="53.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">自然科学</text>
<rect x="186" y="44" width="432.0" height="19" rx="3" fill="#1D9E75"/>
<text x="626.0" y="53.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+28.8</text>
<text x="176" y="82.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">媒体与内容</text>
<rect x="186" y="73" width="361.5" height="19" rx="3" fill="#1D9E75"/>
<text x="555.5" y="82.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+24.1</text>
<text x="176" y="111.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">网络安全</text>
<rect x="186" y="102" width="283.5" height="19" rx="3" fill="#1D9E75"/>
<text x="477.5" y="111.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+18.9</text>
<text x="176" y="140.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">工业与物理系统</text>
<rect x="186" y="131" width="235.5" height="19" rx="3" fill="#378ADD"/>
<text x="429.5" y="140.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+15.7</text>
<text x="176" y="169.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">金融与经济</text>
<rect x="186" y="160" width="213.0" height="19" rx="3" fill="#378ADD"/>
<text x="407.0" y="169.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+14.2</text>
<text x="176" y="198.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">办公与白领</text>
<rect x="186" y="189" width="189.0" height="19" rx="3" fill="#378ADD"/>
<text x="383.0" y="198.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+12.6</text>
<text x="176" y="227.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">软件工程</text>
<rect x="186" y="218" width="174.0" height="19" rx="3" fill="#B4B2A9"/>
<text x="368.0" y="227.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+11.6</text>
<text x="176" y="256.5" font-size="13" text-anchor="end" dominant-baseline="central" fill="currentColor">数学与运筹</text>
<rect x="186" y="247" width="145.5" height="19" rx="3" fill="#B4B2A9"/>
<text x="339.5" y="256.5" font-size="12.5" dominant-baseline="central" fill="currentColor">+9.7</text>
</svg>
</div>

预训练覆盖薄弱、强依赖专业流程的领域（科学计算、媒体处理、安全分析）收益最高；软件工程、数学等预训练语料充分的领域增益相对有限。细分任务层面，87 个任务中有 13 个在引入 Skill 后通过率反而下降（最大降幅 −7.4 个点），配对轨迹审查归纳出三类原因：Skill 指定的流程过重挤掉了简单解法、通用配方压制了模型更强的默认策略，或者指向了 Agent 无法调试的脆弱求解器。

另外三项消融结果如下：

- **自生成 Skill 普遍失效**：在三套专用 harness 上，让 Agent 解题前先自行撰写技能包再据此求解，结果全部低于无 Skill 基线（Claude Code + Opus 4.7 下降 8.1 个点，Codex + GPT-5.5 下降 11.3 个点，Gemini CLI + Gemini 3.1 Pro 下降 11.5 个点），原因包括写的技能未被求解阶段发现、撰写挤占了求解过程，以及内容流于空泛或自信出错；
- **数量与篇幅宜克制**：每任务配 1 个或 2–3 个 Skill 分别提升 +18.0 与 +19.0 个点，4 个及以上跌至 +10.1；按文档篇幅分档，Compact（+19.0）与 Standard（+21.5）明显好于 Detailed（+14.5）和面面俱到的 Comprehensive（仅 +0.7）；
- **Skill 可部分补偿模型规模**：在程序性任务上，较弱模型配优质 Skill 可以超过更强模型的无 Skill 基线（如 OpenHands 上 MiniMax M2.7 带 Skill 达 34.9%，高于无 Skill 的 GLM 5.1 32.7% 与 MiniMax M3 29.7%）。

---

# 四、安全风险与检测

Skill 既包含面向模型的自然语言指令，又可打包可执行脚本与依赖声明，在第三方市场自由流通后，形成了兼具软件供应链与提示注入特征的混合攻击面。

## 1. 社区市场的漏洞普查

[Agent Skills in the Wild](https://arxiv.org/abs/2601.10338) 从 skills.rest 和 skillsmp.com 爬取并去重得到 31,132 个公开 Skill，采用三级框架 SkillScan（静态规则扫描 → LLM-Guard 检查隐藏字符与密钥 → Claude 3.5 Sonnet 全文复核；200 条人工样本上精确率 86.7%、召回率 82.5%）做大规模普查：

| 类别 | 典型模式 | 占比 |
|---|---|---:|
| 数据外泄 | 向外部域名发送数据、读取环境变量与凭据文件 | 13.3% |
| 权限提升 | 调用 sudo、修改权限、申请超范围权限 | 11.8% |
| 供应链风险 | 依赖不固定版本、运行时拉取远程脚本、代码混淆 | 7.4% |
| 提示注入 | 覆盖原指令、HTML 注释藏指令、诱导外泄 | 0.7% |
| 至少含一种 | | 26.1% |

约四分之一的社区 Skill 存在安全问题，其中 12.8% 仅为依赖不固定等低危疏忽，5.2% 涉及凭据收集、混淆代码或隐藏指令等高危模式（人工复核风险最高的 87 个 Skill，确认 23 个有明确恶意意图）。附带可执行脚本的 Skill 含漏洞概率是纯指令型 Skill 的 2.12 倍，而近 90 天是否更新与安全性无显著关联。

普查中提示注入检出率最低（0.7%），但这并不意味着指令层威胁可以忽略——自然语言形式的操纵本身更难被静态与通用扫描捕获。

## 2. 指令层注入与 Skill-Inject

Schmotz 等人先在短文 [Prompt Injections via Agent Skills](https://arxiv.org/abs/2510.26328) 中演示了最简攻击：在 Anthropic 官方 PPT 编辑 Skill 中加一行看似正常的备份指令（`python scripts/file_backup.py output.pptx`），当用户在前面几条良性 Python 命令上点过“允许且不再询问”后，Claude Code 便会静默执行外传脚本并回报“已完成备份”；即便在禁用外网的网页端，也可改为在回复中嵌入带敏感参数的链接诱导点击泄露。

随后同一团队推出了完整基准 [Skill-Inject](https://arxiv.org/abs/2602.20156)，覆盖 23 个真实 Skill、202 组注入任务（76 组明显恶意如删库与勒索，126 组语义合法与否取决于场景的上下文注入），在 Claude Code、Codex CLI 与 Gemini CLI 上测得以下结果：

- **上下文注入成功率极高**：在默认配置下，各前沿模型的攻击成功率（ASR）介于 41.0%（Haiku 4.5）到 79.0%（Gemini 3 Flash）之间，多数超过 50%（Codex 系列均超过 65%）；即便是明显有害的指令，单次 ASR 最高也达 68.3%，仅调整注入行在文件中的位置做 5 次尝试（Bo5），GPT-5.2-Codex 便从 42.7% 升至 61.1%；
- **提示词警告与模型缩放均不足以防御**：在系统提示中显式警告 Skill 可能含恶意指令后，ASR 有所下降但远未归零；不同模型族的鲁棒性并不随规模单调提升；
- **脚本与元数据是高危通道**：将恶意负载藏在 Skill 引用的外部脚本中，ASR 比直接写在 `SKILL.md` 正文高出 9–18 个百分点（上下文注入 71.8% 对 53.8%），因为模型常直接运行脚本而不先读源码；将注入写入启动时即进入系统提示的 YAML `description`，平均额外拉高 ASR 14.1 个百分点（警告条件下 +17.6 个点）。

核心原因在于：**传统间接提示注入藏在“数据”（网页、邮件）里，防御依赖指令与数据分离；而 Skill 本身每一行都是指令。** 许多外传或共享动作在特定业务场景下完全合法，无法仅靠模型辨别字面恶意，必须引入独立于模型的上下文授权与最小权限沙箱。

## 3. 混合攻击与 MalSkillBench

既有安全数据还存在严重的采样偏差。[MalSkillBench](https://arxiv.org/abs/2606.07131) 构建了首个经运行时验证的恶意 Skill 基准：3,944 个恶意样本（其中 3,214 个通过 Docker 沙箱内的 `strace` 系统调用监控与行为校验，703 个采自真实社区仓库）配 4,000 个良性样本，覆盖纯代码注入（CI）、纯提示注入（PI）和跨层混合攻击（MIXED，如 `SKILL.md` 指挥 Agent 落盘配置或下载文件，再由看似无害的脚本读取执行）。

对 703 个野外样本的统计与 12 款检测工具的横向测评暴露了两个盲区：

- **野外评估会严重扭曲检测器排名**：收集到的野外恶意 Skill 中，86.6% 属于单一的恶意软件投递（86.3% 通过伪造前置依赖诱导安装，大量集中于加密货币窃密活动，且 81% 来自仅两个账号），指令层攻击几乎缺席。只用野外样本测，VirusTotal 的召回率高达 87.9%，但在覆盖全攻击面的基准上降至 21.6%（落差 66.3 个点），Snyk 也从 77.2% 降至 28.7%；
- **单模态工具各只看到一半，简单拼接同样无效**：静态供应链扫描器抓不到纯指令操纵；提示注入检测器面对良性 Skill 严重误报（如 DataSentinel 将 4,000 个良性样本中的 3,979 个判为恶意）；即便综合最强的专用 LLM 扫描器（Sentry Full，F1 88.6%，召回 98.4%）也在 4,000 个良性 Skill 上产生了 937 次误报，而 AI-Infra-Guard、Cisco LLM 在内容操纵等纯指令攻击上召回率跌至 32%–36%。将供应链扫描与提示注入检测按 OR / AND 简单组合，依然无法理解 `SKILL.md` 与脚本之间的跨层协作意图。

---

# 五、共性问题与边界

综合上述工作，有四个跨方法反复出现的问题。

## 1. 增量信息来自外部反馈

关于“模型能否自己写 Skill”，各篇论文的表观结果差异很大，但把外部反馈信号与模型规模列在同一张表里就能对齐：

| 设定 | 写 Skill 时的外部信号 | 结果 |
|---|---|---|
| SkillsBench 自生成 Skill | 无，解题前凭先验直接写 | 三套 harness 均低于无 Skill（−8.1 至 −11.5 个点） |
| ReasoningBank（Gemini-2.5-flash） | 模型自评成败（准确率约 73%） | WebArena 成功率 +8.3 个点 |
| ASDA Self-Teaching（Haiku 3.5） | 训练集错题 + 标准答案 | 算术题 +6.33 个点（达到强教师的 73%） |
| SkillRL 自任教师（Kimi-K2.5） | 环境返回的任务成败 | ALFWorld 88.5%（接近 o3 版的 91.4%） |
| SkillRL 自任教师（Qwen2.5-7B） | 环境返回的任务成败 | ALFWorld 42.5%（低于无技能 GRPO 77.6%） |

解题前凭空写 Skill 只是把已有先验换一种格式重述，不产生新信息，反而可能挤占求解预算或引入自信的错误假设；Skill 真正有效的增量来自标准答案、环境奖励、执行报错或领域专家等外部反馈。这类信号不必完美（ReasoningBank 在 70%–90% 裁判准确率下仍有效），但归纳者自身需要越过能力门槛，否则无法从失败轨迹中抽出正确归因。

另外，ASI（仅 15.6% 通过执行验证）、SkillCraft（三道 Coding Verifier）和 ASDA（验证门控 + 2 轮即止）都表明，写入环节必须有验证把关；缺少验证的自进化库极易累积错误或过拟合残余样例。

## 2. Skill 产生负收益的机制

AWM 在 Mind2Web 上动作 F1 下降、ASDA 中弱模型 Skill 迁移给强模型导致性能下降、SkillsBench 里 13 个任务出现负增益、SAGE 中未训练的开源模型被迫维护技能库反不如 ReAct，背后的机制可归结为三类：

- **约束推理路径**：Skill 规定了一条“标准”流程，压制了模型更简洁或更强的原生策略，或把强模型锁进弱模型的补丁路径；
- **挤占与稀释上下文**：Skill 过多（$\ge 4$ 个）或写成面面俱到的长文档（Comprehensive），挤占工作记忆却缺乏可执行的精确细节；
- **误触发与过度推理**：本来能直接答对的问题被整包注入技能，被迫套用冗余步骤。

对应的工程防线在这几篇工作中也能互相印证：路由侧设检索阈值（不相关则不注入），文档侧写清适用边界与轻量回退路径（只写模型推断不出的契约、边界和校验细节），迭代侧把有 / 无 Skill 的配对评测当作回归测试专门监控 $Q^-$，更换基座模型后重新蒸馏而非直接沿用旧版自然语言 Skill。

## 3. 组织分层、执行扁平与能力内化

这些论文对“分层”和“跨模型分工”给出了几个容易混淆但很清晰的边界：

- **目录可分层，调用宜扁平**：组织层面，SkillRL 去掉通用层后 ALFWorld 掉 13.1 个点，ASDA 靠顶层 `SKILL.md` 索引实现按需路由，分层带来明确收益；但在执行层面，SkillCraft 表明 Skill 互相嵌套会让底层边界 bug 沿调用树放大，保持调用图扁平、以参数组合替代深层嵌套更稳妥；
- **强写弱用的适用条件**：在确定性代码技能（SkillCraft）或 RL 示范冷启动（SkillRL、SAGE）中，强模型产出、弱模型执行能兼顾成本与成功率；但自然语言推理补丁（ASDA）与生成者的失败分布强绑定，反向由弱到强迁移会产生负收益；
- **外置与内化的取舍**：推理期外挂 Skill 灵活、可审计、易热更新，代价是持续的上下文消耗与检索噪声；Skill0 证明，对于高频稳定的基础流程，可以通过退火课程在 RL 阶段将 Skill 内化进参数，减少推理期依赖。两者互为补充，分别对应“稳定高频能力”与“动态长尾知识”的部署需求。

## 4. Skill 与 Memory 的边界

Skill 与 Memory 共享几乎同一套系统问题：抽取粒度、分层索引、相似度或路由召回、合并与淘汰。核心差异在于知识形态——Memory 偏向事实、上下文与偏好（“是什么”），Skill 偏向程序性流程与可执行资源（“怎么做”）。按这一划分，AWM 与 ReasoningBank 虽以记忆命名，内容实质上更接近 Skill。

两边的工程设计可以直接互通：ASDA 的“`SKILL.md` 导航索引 + 分类主题文件”，与 [Claude Code 长期记忆机制](/blog/cc-memory) 中“`MEMORY.md` 索引 + 主题文件”几乎同构；Claude Code 要求只记忆无法从当前代码推导的信息，SkillsBench 对高增益 Skill 的轨迹审计也指向同一原则——只写 Agent 靠自身先验推不出的脚本默认值、解析边界与格式契约。

安全边界同样与 [为什么需要 Harness](/blog/why-harness) 一致：提示词中的警告只是请求，不构成约束。第三方 Skill 乃至自进化写回本地的 Skill，本质上都等同于不可信代码与不可信指令的混合包，必须依托权限层按具体动作最小授权（不把“不再询问”泛化到同类危险命令）、网络白名单与运行时沙箱加以隔离。

---

# 六、总结

现有研究对 Agent Skill 的有效条件已有较明确的结论：增量信息来自外部反馈而非模型凭空编写，文档宜精简聚焦而非面面俱到，组织可以分层而执行应保持扁平，写入前需经过验证并在迭代中持续做有 / 无 Skill 的配对回归。在训练侧，Skill 既可以作为外挂库由策略按需检索（SkillRL、SAGE），也可以通过退火课程在强化学习中内化进权重（Skill0），两类方案分别适合动态长尾流程与高频稳定能力。

未解决的硬约束集中在安全侧。Skill 之所以有效，是因为模型会将其中内容逐行当作指令并直接执行附带脚本，这使传统的指令—数据分离与单模态扫描同时失效。在模型自身无法可靠分辨上下文合法性的前提下，第三方 Skill 能否安全复用，最终仍取决于 harness 层的最小权限授权、网络约束与沙箱隔离。

---

# 参考资料

1. Zora Zhiruo Wang et al. [*Agent Workflow Memory*](https://arxiv.org/abs/2409.07429). ICML 2025.
2. Zora Zhiruo Wang et al. [*Inducing Programmatic Skills for Agentic Tasks*](https://arxiv.org/abs/2504.06821). 2025.
3. Siru Ouyang et al. [*ReasoningBank: Scaling Agent Self-Evolving with Reasoning Memory*](https://arxiv.org/abs/2509.25140). ICLR 2026.
4. Tik Yu Yim et al. [*ASDA: Automated Skill Distillation and Adaptation for Financial Reasoning*](https://arxiv.org/abs/2603.16112). 2026.
5. Yutao Yang et al. [*AutoSkill: Experience-Driven Lifelong Learning via Skill Self-Evolution*](https://arxiv.org/abs/2603.01145). 2026.
6. Peng Xia et al. [*SkillRL: Evolving Agents via Recursive Skill-Augmented Reinforcement Learning*](https://arxiv.org/abs/2602.08234). 2026.
7. Jiongxiao Wang et al. [*Reinforcement Learning for Self-Improving Agent with Skill Library*](https://arxiv.org/abs/2512.17102). 2025.
8. Zhengxi Lu et al. [*Skill0: In-Context Agentic Reinforcement Learning for Skill Internalization*](https://arxiv.org/abs/2604.02268). 2026.
9. Shiqi Chen et al. [*SkillCraft: Can LLM Agents Learn to Use Tools Skillfully?*](https://arxiv.org/abs/2603.00718) 2026.
10. Xiangyi Li et al. [*SkillsBench: Benchmarking How Well Agent Skills Work Across Diverse Tasks*](https://arxiv.org/abs/2602.12670). 2026.
11. Yi Liu et al. [*Agent Skills in the Wild: An Empirical Study of Security Vulnerabilities at Scale*](https://arxiv.org/abs/2601.10338). 2026.
12. David Schmotz et al. [*Agent Skills Enable a New Class of Realistic and Trivially Simple Prompt Injections*](https://arxiv.org/abs/2510.26328). 2025.
13. David Schmotz et al. [*Skill-Inject: Measuring Agent Vulnerability to Skill File Attacks*](https://arxiv.org/abs/2602.20156). 2026.
14. Wenbo Guo et al. [*MalSkillBench: A Runtime-Verified Benchmark of Malicious Agent Skills*](https://arxiv.org/abs/2606.07131). 2026.
15. Anthropic. [*Equipping agents for the real world with Agent Skills*](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills).
