---
title: "如何进行 Mixed RL"
date: "2026-12-08"
tags: ["Mixed RL", "多任务强化学习", "梯度手术"]
category: "后训练优化"
excerpt: "从混合梯度拆解出发，分析多任务混合强化学习中的尺度失配与方向冲突，讨论尺度归一化、数据配比、在线采样、动态权重与梯度手术五类方法，并结合分域监控指标给出排查和调优顺序。"
---

相比已较成熟的单领域 RL，**Mixed RL 在单次训练中将多领域任务直接混入同一个 batch 联合优化**，效率更高的同时，容易引发**任务冲突与跷跷板效应**：部分任务持续提升，另一些任务则停滞甚至退化。

本文主要关注 Mixed RL 中的三类问题：

- **尺度失配**：奖励量纲、回复长度或零梯度组比例相差过大，导致某类任务主导参数更新；
- **方向冲突**：不同任务在共享参数上的梯度内积为负，沿一个任务的梯度下降方向更新可能损害另一个任务的表现；
- **长尾效应**：同步训练中，少数长轨迹可能拖慢整批 rollout；改用异步训练后，若按完成顺序组批，短任务的占比又可能偏高。

---

# 一、混合梯度拆解

以单个 prompt 的一组 rollout（如 GRPO 中每题采样 $G$ 条回答）为抽样单位。固定当前策略 $\pi_\theta$、用于采样的旧策略 $\pi_{\text{old}}$ 与过滤器（如过滤全对或全错的零优势组）。假设本步共采样 $B$ 个 prompt 组，任务索引 $K_b \sim p$（采样分布），$H_b \in \{0,1\}$ 指示第 $b$ 组是否通过过滤，任务 $k$ 的通过率为 $a_k = \mathbb{P}(H=1\mid K=k)$。记通过过滤的第 $b$ 组经优势归一化与 token 聚合后的梯度为 $\tilde{g}_b$，其外乘的固定任务损失权重为 $z_k$。以采样的 $B$ 组为分母，本步估计梯度及期望为：

$$
\hat{g} = \frac{1}{B}\sum_{b=1}^{B} H_b\, z_{K_b}\, \tilde{g}_b, \qquad
\mathbb{E}[\hat{g}] = \sum_{k=1}^{K} \underbrace{p_k}_{\text{配比与采样}} \cdot \underbrace{a_k}_{\text{过滤接受率}} \cdot \underbrace{z_k}_{\text{任务权重}} \cdot \underbrace{\mathbb{E}\!\left[\tilde{g}_k \mid H=1\right]}_{\text{尺度与方向合成}}
$$

两个任务按 $1:1$ 采样，经过零优势过滤后，参与更新的 prompt 组数未必相等；即便组数相等，梯度的幅值与方向仍可能相差很大。Mixed RL 中的常见方法大致可分为以下五类：

<div style="overflow-x:auto">
<svg width="100%" style="max-width:780px;min-width:640px" viewBox="0 0 780 306" role="img" aria-labelledby="mrl-loop-title mrl-loop-desc">
<title id="mrl-loop-title">Mixed RL 训练闭环与五类干预位置</title>
<desc id="mrl-loop-desc">从多域数据池出发，经在线采样与零优势过滤、优势与长度归一化、任务加权到梯度合成。利用回报增益、过滤率与梯度余弦调整采样及权重，必要时通过梯度投影缓解方向冲突。</desc>
<defs>
<marker id="mrl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
<path d="M2 1L8 5L2 9" fill="none" stroke="#888780" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</marker>
<marker id="mrl-loop-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
<path d="M2 1L8 5L2 9" fill="none" stroke="#BA7517" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</marker>
</defs>
<rect x="14" y="26" width="134" height="86" rx="10" fill="#F1EFE8" stroke="#5F5E5A" stroke-width="0.7"/>
<text x="81" y="49" font-size="13.5" font-weight="600" text-anchor="middle" fill="#2C2C2A">数据配比</text>
<text x="81" y="70" font-size="12" text-anchor="middle" fill="#5F5E5A">先验比例 p<tspan baseline-shift="sub" font-size="9">k</tspan><tspan baseline-shift="super" font-size="9">0</tspan></text>
<text x="81" y="92" font-size="11.5" text-anchor="middle" fill="#5F5E5A">决定可选题目范围</text>
<path d="M150 69 H168" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#mrl-arrow)"/>
<rect x="172" y="26" width="138" height="86" rx="10" fill="#E6F1FB" stroke="#185FA5" stroke-width="0.7"/>
<text x="241" y="49" font-size="13.5" font-weight="600" text-anchor="middle" fill="#042C53">在线采样</text>
<text x="241" y="70" font-size="12" text-anchor="middle" fill="#0C447C">占比 p<tspan baseline-shift="sub" font-size="9">k</tspan> 与接受率 a<tspan baseline-shift="sub" font-size="9">k</tspan></text>
<text x="241" y="92" font-size="11.5" text-anchor="middle" fill="#0C447C">按目标比例采样 (RPS)</text>
<path d="M312 69 H330" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#mrl-arrow)"/>
<rect x="334" y="26" width="140" height="86" rx="10" fill="#E1F5EE" stroke="#0F6E56" stroke-width="1"/>
<text x="404" y="49" font-size="13.5" font-weight="600" text-anchor="middle" fill="#04342C">尺度归一化</text>
<text x="404" y="70" font-size="12" text-anchor="middle" fill="#085041" aria-label="校准 E[g̃ₖ | H=1]">校准 E[g<tspan dx="-6.5" dy="-5">~</tspan><tspan dy="5" baseline-shift="sub" font-size="9">k</tspan> | H=1]</text>
<text x="404" y="92" font-size="11.5" text-anchor="middle" fill="#085041">任务级优势 · 长度聚合</text>
<path d="M476 69 H494" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#mrl-arrow)"/>
<rect x="498" y="26" width="128" height="86" rx="10" fill="#FAEEDA" stroke="#BA7517" stroke-width="0.7"/>
<text x="562" y="49" font-size="13.5" font-weight="600" text-anchor="middle" fill="#412402">动态权重</text>
<text x="562" y="70" font-size="12" text-anchor="middle" fill="#633806">调整各域目标占比</text>
<text x="562" y="92" font-size="11.5" text-anchor="middle" fill="#633806">兼顾均分与最差域</text>
<path d="M628 69 H646" fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#mrl-arrow)"/>
<rect x="650" y="26" width="116" height="86" rx="10" fill="#EEEDFE" stroke="#534AB7" stroke-width="0.7"/>
<text x="708" y="49" font-size="13.5" font-weight="600" text-anchor="middle" fill="#26215C">梯度合成</text>
<text x="708" y="70" font-size="12" text-anchor="middle" fill="#3C3489">缓解方向冲突</text>
<text x="708" y="92" font-size="11.5" text-anchor="middle" fill="#3C3489">PCGrad · MGS</text>
<path d="M708 114 V168 H241 V118" fill="none" stroke="#BA7517" stroke-width="1.4" stroke-dasharray="5 4" marker-end="url(#mrl-loop-arrow)"/>
<path d="M562 168 V118" fill="none" stroke="#BA7517" stroke-width="1.4" stroke-dasharray="5 4" marker-end="url(#mrl-loop-arrow)"/>
<rect x="248" y="154" width="424" height="28" rx="6" fill="#FAEEDA" stroke="#BA7517" stroke-width="0.6"/>
<text x="460" y="168" font-size="11.5" text-anchor="middle" dominant-baseline="central" fill="#412402">在线观测回流：回报增益 · 零优势过滤率 · 域间梯度余弦</text>
<rect x="14" y="206" width="368" height="84" rx="9" fill="#E1F5EE" stroke="#0F6E56" stroke-width="0.6"/>
<text x="32" y="230" font-size="13" font-weight="600" fill="#04342C">优先处理尺度失配（归一化与配额校正）</text>
<text x="32" y="252" font-size="11.5" fill="#085041">无额外反向传播，先消除量纲、方差与长度带来的尺度扭曲，</text>
<text x="32" y="272" font-size="11.5" fill="#085041">再检查过滤后的组数占比 q<tspan baseline-shift="sub" font-size="9">k</tspan> ∝ p<tspan baseline-shift="sub" font-size="9">k</tspan> a<tspan baseline-shift="sub" font-size="9">k</tspan> 是否符合预期</text>
<rect x="398" y="206" width="368" height="84" rx="9" fill="#EEEDFE" stroke="#534AB7" stroke-width="0.6"/>
<text x="416" y="230" font-size="13" font-weight="600" fill="#26215C">按需处理方向冲突与范式切换</text>
<text x="416" y="252" font-size="11.5" fill="#3C3489">确认持续的负内积与分域退化后，再尝试全局或模块级投影，</text>
<text x="416" y="272" font-size="11.5" fill="#3C3489">或在范式层改用 Cascade、参数合并或 MOPD 解耦</text>
</svg>
</div>

实际调优时，**先检查尺度归一化，再调采样比例**。若长推理任务仅凭回复长度就占据了绝大多数损失项，单靠调低采样比例可能只在短期内有效。随着回复变长，失衡仍可能重现。

---

# 二、优势归一化与损失聚合

即使各域都采用二值奖励和组内优势归一化，**均匀采样也不意味着各域梯度均衡**。在 Qwen-7B 的四域等概率混合训练中，Code 的**梯度范数平方**最高可达 MATH 的 **15 倍**，训练回报增益反而最低。

混合二值 RLVR、连续 RM 与多轮 Agent 时，还要处理奖励量纲与轨迹长度的差异：**先对齐单条回复的优势尺度，再确定各 token 在损失中的聚合权重。**

## 1. 任务级优势归一化

标准 GRPO 在每个 prompt 组内做标准化，即 $\hat{A}_i = (r_i - \mu_{\text{group}}) / \sigma_{\text{group}}$。这样能消除奖励量纲的影响，但在二值奖励下，**题目越接近全对或全错，少数答错或答对的回复就会获得越大的优势绝对值**。例如，一道数学题的 10 条回复中只有 1 条答对，按答对得 1 分、答错得 0 分计算，组内均值为 $0.1$，总体标准差为 $\sqrt{0.1\times 0.9}=0.3$。那条正确回复的优势为 $(1-0.1)/0.3=+3$。

**Dr. GRPO** 去掉了分母，只减去组内均值。同一条正确回复的优势为 $1-0.1=+0.9$，不再受单题标准差的影响。

**但在 Mixed RL 中，直接去掉分母会暴露不同任务间的奖励量纲差异。** 例如，只把对话任务的 RM 评分从 $[-5,5]$ 等比例换算到 $[-10,10]$，回复的质量与排序均未改变，对话任务的优势却会翻倍，而数学任务的优势不变。

折中的做法是**在组内去基线，在任务内统一尺度**。同一任务下的所有题目共享一个 batch 级分母。这样，单道难题不再单独决定放大倍数；如果整个任务的评分翻倍，分子和分母也会同时翻倍，优势保持不变。

- **序列级（QwenLong-L1.5）**：保留组内去基线，以当前 batch 内同一任务所有回复的**原始奖励 $r_i$ 的标准差**作为分母，每条回复在统计中等权。

  $$
  \hat A_i = \frac{r_i - \mu_{\text{group}}}{\sigma_{\text{task}}(r)}
  $$

  仍以上面的数学题为例，假设本批所有数学回复中有一半答对，任务内奖励标准差为 $0.5$，该正确回复的优势为 $0.9/0.5=+1.8$。此时分母由整批数学题共同决定；如果本批只有这一道数学题，结果就与标准 GRPO 相同。

- **Token 级（AgentRL）**：汇总当前 batch 内同一任务所有有效动作 token 的**优势 $\hat A_{i,t}$**，计算其均值与标准差，再进行标准化，每个有效动作 token 在统计中等权。

  $$
  \tilde A_{i,t} = \frac{\hat A_{i,t} - \mu_{\text{task}}(\hat A)}{\sigma_{\text{task}}(\hat A)}
  $$

  在多轮 Agent 任务中，长轨迹包含更多有效动作 token，因此对均值和标准差的影响也更大。

## 2. 损失聚合方式

假设过滤后 Math 和 Chat 各有两条回复。Math 两条回复的有效动作长度分别为 **2,000 和 18,000 token**（平均 10K），Chat 的两条回复则各有 **200 token**。

设过滤后本批共有 $N$ 条轨迹，其中任务 $k$ 有 $N_k$ 条，平均有效动作长度为 $\bar{L}_k$，记 $T_k=N_k\bar{L}_k$，$\ell_{i,t}$ 为逐 token 的 GRPO clip 损失。将各任务的损失分别写成域内均值后，几种常见聚合方式的区别如下：

| 聚合策略 | 损失形式 | 任务 $k$ 的损失系数 |
|---|---|---|
| 原始 GRPO（`seq-mean-token-mean`） | $\frac{1}{N}\sum_i\frac{1}{\lvert o_i\rvert}\sum_t\ell_{i,t}$ | $N_k/N$，域内每条回复等权 |
| DAPO（全局 `token-mean`） | $\frac{1}{\sum_k T_k}\sum_i\sum_t\ell_{i,t}$ | $T_k/\sum_j T_j$，随回复长度变化 |
| Dr. GRPO（固定分母） | $\frac{1}{N L_{\max}}\sum_i\sum_t\ell_{i,t}$ | $T_k/(N L_{\max})$，各域系数之比仍为 token 数之比 |
| **Per-Task Token-Mean** | $\sum_k w_k\frac{1}{T_k}\sum_{i\in\mathcal{B}_k}\sum_t\ell_{i,t}$ | $w_k$，域内按 token 平均，域间按任务加权 |

原始 GRPO 逐条除以回复长度 $\lvert o_i\rvert$。上例中每条回复都分到 $25\%$ 的损失权重，因此在 Math 内，2K 回复中每个 token 的系数是 18K 回复的 **9 倍**。这就引入了**“短对强推、长错轻罚”的回复级长度偏置**：在优势和裁剪状态相同的条件下，正优势回复越短，单个 token 的正向激励越强；负优势回复越长，单个 token 分到的惩罚越轻。

改用全局 `token-mean` 后，每个有效 token 等权，但 Math 占到全部有效 token 的 $20000/(20000+400)\approx 98\%$，两个域的损失系数之比从 $1:1$ 变成了 $50:1$。Dr. GRPO 虽然改变了整体分母，但这四条回复的系数之比与全局 `token-mean` 相同。

<div style="overflow-x:auto">
<svg width="100%" style="max-width:780px;min-width:660px" viewBox="0 0 780 306" role="img" aria-labelledby="mrl-loss-title mrl-loss-desc">
<title id="mrl-loss-title">同一批四条回复在不同聚合方式下的损失系数占比</title>
<desc id="mrl-loss-desc">按 Math 2000、Math 18000、Chat 200、Chat 200 个有效 token 的顺序，原始 GRPO 四条回复各占 25%；全局 token-mean 约占 9.8%、88.2%、1%、1%；两个任务等权的 Per-Task Token-Mean 分别占 5%、45%、25%、25%。色块宽度不表示梯度范数。</desc>
<defs>
<clipPath id="mrl-loss-bars">
<rect x="33" y="77" width="714" height="32" rx="6"/>
<rect x="33" y="153" width="714" height="32" rx="6"/>
<rect x="33" y="229" width="714" height="32" rx="6"/>
</clipPath>
</defs>
<rect x="14" y="8" width="752" height="290" rx="12" fill="currentColor" fill-opacity="0.025" stroke="currentColor" stroke-opacity="0.22" stroke-width="0.8"/>
<g font-size="13" fill="currentColor">
<rect x="33" y="24" width="14" height="14" rx="3" fill="#CECBF6"/>
<text x="55" y="36">Math · 2,000 token</text>
<rect x="218" y="24" width="14" height="14" rx="3" fill="#534AB7"/>
<text x="240" y="36">Math · 18,000 token</text>
<rect x="412" y="24" width="14" height="14" rx="3" fill="#9FE1CB"/>
<text x="434" y="36">Chat A · 200 token</text>
<rect x="596" y="24" width="14" height="14" rx="3" fill="#0F6E56"/>
<text x="618" y="36">Chat B · 200 token</text>
</g>
<g fill="currentColor" font-size="14" font-weight="600">
<text x="33" y="67">原始 GRPO · 每条回复等权</text>
<text x="33" y="143">全局 Token-Mean · 全批有效 token 等权</text>
<text x="33" y="219">Per-Task Token-Mean · 域内 token 等权，域间各占一半</text>
<g text-anchor="end" font-size="13">
<text x="747" y="67">Math 50%　Chat 50%</text>
<text x="747" y="143">Math ≈ 98%　Chat ≈ 2%（各 ≈ 1%）</text>
<text x="747" y="219">Math 50%　Chat 50%</text>
</g>
</g>
<g clip-path="url(#mrl-loss-bars)">
<g fill="#CECBF6">
<rect x="33" y="77" width="178.5" height="32"/>
<rect x="33" y="153" width="70" height="32"/>
<rect x="33" y="229" width="35.7" height="32"/>
</g>
<g fill="#534AB7">
<rect x="211.5" y="77" width="178.5" height="32"/>
<rect x="103" y="153" width="630" height="32"/>
<rect x="68.7" y="229" width="321.3" height="32"/>
</g>
<g fill="#9FE1CB">
<rect x="390" y="77" width="178.5" height="32"/>
<rect x="733" y="153" width="7" height="32"/>
<rect x="390" y="229" width="178.5" height="32"/>
</g>
<g fill="#0F6E56">
<rect x="568.5" y="77" width="178.5" height="32"/>
<rect x="740" y="153" width="7" height="32"/>
<rect x="568.5" y="229" width="178.5" height="32"/>
</g>
</g>
<g font-size="13.5" font-weight="600" text-anchor="middle" fill="#FFFFFF">
<text x="122.25" y="98" fill="#26215C">25%</text><text x="300.75" y="98">25%</text>
<text x="479.25" y="98" fill="#04342C">25%</text><text x="657.75" y="98">25%</text>
<text x="68" y="174" fill="#26215C">9.8%</text><text x="418" y="174">88.2%</text>
<text x="50.85" y="250" fill="#26215C">5%</text><text x="229.35" y="250">45%</text>
<text x="479.25" y="250" fill="#04342C">25%</text><text x="657.75" y="250">25%</text>
</g>
<text x="390" y="285" font-size="12.5" text-anchor="middle" fill="currentColor">色块宽度表示一条回复的所有有效 token 的损失系数之和，不代表梯度范数。</text>
</svg>
</div>

对比第一行和第三行：Math 都占 $50\%$，但 **Per-Task Token-Mean** 在 Math 内按 token 数将这部分权重以 $1:9$ 分给两条回复，即 $5\%$ 和 $45\%$。这样，长短两条推理中每个 token 的系数相同，Math 的总权重也不会随生成长度漂移。**损失系数相同并不意味着梯度范数相等**，后者还取决于优势、裁剪与各 token 梯度方向的相互抵消。

实现时，可以结合前述任务级优势归一化，在各任务内对有效动作 token 做 `token-mean` 聚合，再对本批实际出现的任务按 $w_k$ 加权求和（按本批出现任务的权重和归一），无需额外的反向传播。不过，若短对话域仅剩少量有效 token 却仍分到一半的损失权重，单个 token 的权重会相应增大；若该域样本全部被过滤，调高 $w_k$ 也无法生效。

---

# 三、数据配比与任务加权

## 1. 采样配比 vs 事后加权

配置里的“数据比例”常混指三种不同的占比：

1. **数据池存量占比**：磁盘上各域题目条数之比，决定可选的题目范围；
2. **每步 rollout 采样占比 $p_k$**：过滤前分配给各任务的 prompt 组比例，与各域回复长度、验证耗时共同决定解码与验证开销；
3. **过滤后的有效组数占比 $q_k = \frac{p_k a_k}{\sum_j p_j a_j}$**：在通过过滤的 prompt 组中，任务 $k$ 所占的比例。

例如，Math 和 Chat 各采一半，前者仅有 $10\%$ 的组通过过滤，后者全部通过，则过滤后 Math 仅占 $1/11$。

设任务 $k$ 在期望梯度中的**目标占比**为 $t_k$。若各组独立同分布、归一化统计量固定，且所有目标占比非零的任务均满足 $p_k a_k > 0$，取事后补偿权重 $z_k = t_k / (p_k a_k)$ 即可将期望梯度中该任务的系数 $p_k a_k z_k$ 对齐为 $t_k$。

但在有限 batch 下，**期望梯度相同并不意味着随机优化过程等价**。权重 $z_k$ 在期望中为一次项，在方差中为平方项。记单组有效梯度的二阶矩为 $S_k = \mathbb{E}[\|\tilde{g}_k\|_2^2 \mid H=1]$，则 $B$ 组平均后的梯度总方差为：

$$
\mathbb{E}\!\left[\|\hat{g} - \mathbb{E}[\hat{g}]\|_2^2\right] = \frac{1}{B}\left(\sum_{k=1}^{K} \frac{t_k^2 S_k}{p_k a_k} - \|\mathbb{E}[\hat{g}]\|_2^2\right)
$$

事后加权有两个局限：

- **方差膨胀**：$p_k a_k$ 越低，所需的事后权重 $z_k$ 越大，该任务对总方差的贡献按 $1/(p_k a_k)$ 放大。如前例，在单组二阶矩相近时，对通过率仅为 Chat $1/10$ 的 Math 施加 10 倍补偿权重，其方差贡献也为 Chat 的 **10 倍**，导致随机梯度波动加剧、参数更新不稳定；
- **有效样本缺失**：任务 $k$ 在整批 $B$ 组中未抽到任何有效样本的概率为 $(1 - p_k a_k)^B$。一旦本步没有有效样本，无论 $z_k$ 取多大，该任务的梯度贡献均为 0；当某域过难或过易以致 $a_k = 0$ 时，任何有限损失权重都无法补救。

## 2. 按目标比例采样

在 **MT-GRPO**（ICML 2026）的三任务混合实验中，仅启用动态权重、按 $p_k=t_k$ 采样时，最难任务的平均目标占比为 **0.80**，经 DAPO 式动态过滤后，实际占比却只有 **0.45**。

MT-GRPO 的 **Ratio-Preserving Sampler（RPS）** 固定的是**过滤后需要收集的有效组数**，而非过滤前的采样组数：

1. **确定有效配额**：按目标占比 $t_k$，为各任务分配本批需要收集的有效组数；
2. **首轮过采样**：维护各域近期的估计接受率 $\hat a_k$，以 $1/\hat a_k$ 作为过采样倍数（并设上限防止极低通过率域耗尽算力），按目标占比与过采样倍数的乘积进行首轮采样；
3. **按缺额补采**：首轮过滤后，统计尚未达标任务的配额缺额，按缺额与过采样倍数的乘积继续补采，直至补满配额或触发重试上限。

接受率低时，还需要区分**全对与全错**。前者可以减少采样或提高题目难度，后者则应检查题目难度、探索温度与验证器。若某域长期 $a_k\approx 0$，持续补采很难解决问题。

## 3. 动态任务权重

若各域的目标占比 $t_k$ 始终不变，已收敛的简单任务仍会占用采样预算，而困难任务或受梯度冲突影响的任务可能长期停滞。

在多任务监督学习中，常根据各任务 loss 的相对下降速率判断学习进度，给进展较慢的任务更高的权重。

这一做法难以直接迁移到 GRPO 中。在 $\theta=\theta_{\text{old}}$ 处，略去 KL 项且组内各回答等权时，各回答的重要性比均为 1，而 $\sum_j\hat A_j=0$，此时 **GRPO 代理目标（surrogate）的标量值为 0，但因各回答的 $\nabla_\theta\log\pi_\theta$ 方向不同，梯度仍可非零**。因此，跨步比较各批次更新前的代理目标值无法反映学习进度。

另一种做法是直接以参数更新前后的真实回报之差衡量单步收益。但若每步更新后都重新采样，不仅会增加 rollout 开销，不同批次间的题目难度差异也可能掩盖单步更新带来的回报变化。

为此，MT-GRPO 的 **IWU**（Improvement-Aware Weight Update）复用本步既有样本，直接计算参数更新前后**代理目标** $J_{\mathrm{GRPO},k}$ 的变化量 $I_k^{(t)}$，再叠加任务 $k$ 当前的**真实回报** $J_k(\theta_t)$ 构造综合评分：

$$
I_k^{(t)}=J_{\mathrm{GRPO},k}(\theta_{t+1})-J_{\mathrm{GRPO},k}(\theta_t),\qquad
s_k=I_k^{(t)}+\lambda J_k(\theta_t)
$$

- **$I_k^{(t)}$（单步局部收益）**：一阶上对应任务 $k$ 的梯度与本步实际参数更新方向的内积。$I_k^{(t)}$ 较大表明混合更新顺应任务 $k$；接近零或为负则说明任务 $k$ 进展有限，甚至受到其他任务的反向拖累。由于前后复用同一批样本，无需额外采样，也消除了批次难度差异带来的噪声。
- **$\lambda J_k(\theta_t)$（当前回报基线）**：若仅依据 $I_k^{(t)}$ 调权，已接近性能上限的高分任务会因增量收窄而得分偏低，反而被错误加权；反过来，若仅看当前回报 $J_k(\theta_t)$，则难以在某一尚处中高分段的任务开始退化时及时干预。

IWU 以各任务当前的目标占比为权重，计算评分 $s_k$ 的加权均值。**若某个任务的评分低于均值，就调高其采样权重；高于均值则调低。**

当前回报的权重 $\lambda$ 越大，调权策略越倾向于保护最差域。此外，由于当前回报直接参与跨任务评分，各域的回报需要具有可比性，不能直接将数学题的正确率与开放式对话的原始 RM 分数相比较。

若仅需纠正各域过滤率不同导致的配额偏移，单独使用 RPS 即可；若还需兼顾最差域的表现，则可进一步引入 IWU。

在实现上，MT-GRPO 按组等权聚合时已通过 RPS 将目标权重落实到组数上，不应再对每组损失重复乘以相同权重。若采用第二节的 Per-Task Token-Mean，则由 $w_k$ 控制域间权重，RPS 主要保证各域有足够的有效样本。

---

# 四、梯度投影

## 1. 梯度内积与任务冲突

设模型有 $N$ 个共享参数，任务 $i$ 的损失梯度为 $g_i=\nabla_\theta L_i(\theta)\in\mathbb{R}^N$，其中第 $k$ 个分量为 $g_{i,k}=\partial L_i/\partial\theta_k$。

两个任务等权混合时，**梯度之和** $g_i+g_j$ 决定了梯度下降的更新方向。二者的**全局内积** $\langle g_i,g_j\rangle=\sum_{k=1}^{N}g_{i,k}\,g_{j,k}$ 则衡量沿一个任务的负梯度更新对另一个任务损失的影响。

在同一个共享参数上，两个任务的梯度分量同号，说明各自的更新都会增大或都会减小该参数，乘积为正；异号则说明一个增大、一个减小，乘积为负。**全局内积累加的是各分量的乘积，而非简单统计方向一致的参数个数**。少数参数上的强冲突就可能抵消其余参数上的协同。

沿任务 $j$ 的负梯度更新时，第 $k$ 个参数的改变量为 $\Delta\theta_k=-\eta g_{j,k}$。若只更新这一个参数，任务 $i$ 的损失变化量约为 $g_{i,k}\Delta\theta_k$。

对每个共享参数做同样的估算，再将结果相加，就能得到所有参数同时更新时的损失变化量 $\Delta L_i\approx\sum_{k=1}^{N}g_{i,k}\Delta\theta_k=-\eta\langle g_i,g_j\rangle$。因此，在一阶近似下，**内积为正时，任务 $i$ 的损失下降；为负时上升；为零时不变**。

多个任务混合更新时，将上式中的 $g_j$ 替换为合成梯度 $g_{\mathrm{mix}}=\sum_j w_j g_j$，即得 $\Delta L_i\approx-\eta\langle g_i,g_{\mathrm{mix}}\rangle$。因此，两个任务的梯度内积为负，只说明二者存在冲突。**在一阶近似下，某个任务的损失能否下降，取决于该任务的梯度与合成梯度的内积是否为正**。

<details>
<summary>点击展开：多任务混合更新下的损失变化推导</summary>

按正权重 $w_j$ 聚合各任务梯度，令 $\theta^+=\theta-\eta\sum_j w_j g_j$。对任务 $i$ 的损失做一阶展开，利用内积的线性性可得：

$$
\begin{aligned}
L_i(\theta^+)-L_i(\theta)
&=-\eta\left\langle g_i,\sum_j w_j g_j\right\rangle+O(\eta^2)\\
&=-\eta\left(
\underbrace{w_i\|g_i\|_2^2}_{\text{任务自身}}
+\underbrace{\sum_{j\ne i}w_j\langle g_i,g_j\rangle}_{\text{其他任务的影响}}
\right)+O(\eta^2)
\end{aligned}
$$

在一阶近似下，任务 $i$ 自身和协同任务的更新会降低任务 $i$ 的损失，冲突任务的更新则会使其损失上升。**只要加权后的总降幅大于总增幅，混合更新后任务 $i$ 的损失就会下降。**

</details>

## 2. 全局梯度投影

**PCGrad**（Yu et al., NeurIPS 2020）在梯度合并前，分别移除各任务梯度中与其他任务冲突的分量。

对任务 $i$，初始化梯度副本 $g_i^{\mathrm{PC}}=g_i$，按随机顺序遍历其他任务 $j$，计算当前副本与任务 $j$ 原始梯度的全局内积 $s_{ij}=\langle g_i^{\mathrm{PC}},g_j\rangle$。

若 $s_{ij}\ge 0$，则保留当前梯度；若 $s_{ij}<0$，则减去其在 $g_j$ 方向上的投影 $\alpha g_j$。修正后的梯度与 $g_j$ 正交，即：

$$
\langle g_i^{\mathrm{PC}}-\alpha g_j,g_j\rangle
=s_{ij}-\alpha\|g_j\|_2^2=0
$$

由此得投影系数 $\alpha=s_{ij}/\|g_j\|_2^2$，对应的梯度修正为：

$$
g_i^{\mathrm{PC}}\leftarrow g_i^{\mathrm{PC}}-
\frac{\langle g_i^{\mathrm{PC}},g_j\rangle}{\|g_j\|_2^2}\,g_j
$$

每次投影仅修改 $g_i^{\mathrm{PC}}$，参照梯度始终为其他任务的原始梯度。PCGrad 最后将各任务的修正梯度相加，用于更新共享参数。

<div style="max-width:780px;margin-inline:auto">
<div style="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:6px 16px;margin-bottom:10px;font-size:13px;line-height:1.4">
<span style="display:inline-flex;align-items:center;gap:6px"><svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true"><path d="M1 6H23M18.5 2.5L23 6 18.5 9.5" fill="none" stroke="#378ADD" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>任务 1（g₁）</span>
<span style="display:inline-flex;align-items:center;gap:6px"><svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true"><path d="M1 6H23M18.5 2.5L23 6 18.5 9.5" fill="none" stroke="#8878D8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>任务 2（g₂）</span>
<span style="display:inline-flex;align-items:center;gap:6px"><svg width="30" height="12" viewBox="0 0 30 12" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1 6H25" stroke-dasharray="6.5 4"/><path d="M22.5 2.5L27 6 22.5 9.5"/></g></svg>投影后梯度</span>
<span style="display:inline-flex;align-items:center;gap:6px"><svg width="28" height="12" viewBox="0 0 28 12" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"><path d="M1 6H25" stroke-dasharray="2 3"/><path d="M11.5 2.8L16.5 6 11.5 9.2"/></g></svg>去除的冲突分量</span>
<span style="display:inline-flex;align-items:center;gap:6px"><svg width="26" height="12" viewBox="0 0 26 12" aria-hidden="true"><path d="M1 6H23M18.5 2.5L23 6 18.5 9.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>合成梯度</span>
</div>
<div style="display:flex;flex-wrap:wrap;gap:16px 12px;justify-content:center">
<svg style="flex:1 1 300px;min-width:0;max-width:384px" viewBox="0 20 384 292" role="img" aria-labelledby="mrl-sum-title mrl-sum-desc">
<title id="mrl-sum-title">直接相加时，两个梯度的水平分量相互抵消</title>
<desc id="mrl-sum-desc">蓝色实线箭头为任务 1 梯度 (1, 0)，紫色实线箭头为任务 2 梯度 (−1, 1)，夹角为 135°。合成梯度 (0, 1) 竖直向上，与任务 1 的梯度正交，任务 1 的损失在一阶近似下不变。</desc>
<g stroke="currentColor" fill="none">
<path d="M26 68V258M80 68V258M134 68V258M242 68V258M296 68V258M350 68V258M18 84H366M18 138H366M18 192H366" opacity="0.08"/>
<path d="M18 246H366M188 258V64" opacity="0.26"/>
<text x="176" y="264" text-anchor="middle" font-size="12.5" fill="currentColor" stroke="none" opacity="0.6">0</text>
</g>
<path d="M188 246H240A52 52 0 0 0 151.2 209.2Z" fill="#EF9F27" fill-opacity="0.15"/>
<path d="M240 246A52 52 0 0 0 151.2 209.2" fill="none" stroke="#C97F18" stroke-width="1.5"/>
<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
<path d="M80 138H188L296 246" stroke-width="1.2" stroke-dasharray="2 4" opacity="0.38"/>
<path d="M188 232H202V246" stroke-width="1.3" opacity="0.6"/>
<g stroke-width="2.4">
<path d="M188 246H296M286.5 241.4L296 246 286.5 250.6" stroke="#378ADD"/>
<path d="M188 246L80 138M83.5 148L80 138 90 141.5" stroke="#8878D8"/>
</g>
<path d="M188 246V138M183.4 147.5L188 138 192.6 147.5" stroke-width="3"/>
</g>
<g text-anchor="middle" font-size="14" fill="currentColor" paint-order="stroke" stroke="hsl(var(--background))" stroke-width="4" stroke-linejoin="round">
<text x="192" y="44" font-size="15.5" font-weight="600">梯度直接相加</text>
<text x="156" y="185" font-size="13.5" font-weight="600" fill="#C97F18">135°</text>
<text x="296" y="270">g₁ (1, 0)</text>
<text x="80" y="120">g₂ (−1, 1)</text>
<text x="199" y="138" text-anchor="start" font-weight="600">合成梯度 (0, 1)</text>
<text x="192" y="300" font-size="13.5" opacity="0.88">任务 1 的损失在一阶近似下不变</text>
</g>
</svg>
<svg style="flex:1 1 300px;min-width:0;max-width:384px" viewBox="0 20 384 292" role="img" aria-labelledby="mrl-pcgrad-title mrl-pcgrad-desc">
<title id="mrl-pcgrad-title">PCGrad 分别投影后再相加</title>
<desc id="mrl-pcgrad-desc">蓝色和紫色实线箭头分别为任务 1 与任务 2 的原始梯度，同色点线箭头表示去除的冲突分量，同色虚线箭头表示投影修正后的梯度。任务 1 修正为 (0.5, 0.5)，与原始梯度 g₂ 正交；任务 2 修正为 (0, 1)，与原始梯度 g₁ 正交。合成梯度 (0.5, 1.5) 与两个原始梯度的夹角均为锐角。</desc>
<g stroke="currentColor" fill="none">
<path d="M26 68V258M80 68V258M134 68V258M242 68V258M296 68V258M350 68V258M18 84H366M18 138H366M18 192H366" opacity="0.08"/>
<path d="M18 246H366M188 258V64" opacity="0.26"/>
<text x="176" y="264" text-anchor="middle" font-size="12.5" fill="currentColor" stroke="none" opacity="0.6">0</text>
</g>
<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
<g stroke-width="1.5" opacity="0.75">
<path d="M295 245L243 193" stroke="#378ADD" stroke-dasharray="2 3"/>
<path d="M273.6 218.6L266.5 216.5 268.6 223.6" stroke="#378ADD"/>
<path d="M81 138H187" stroke="#8878D8" stroke-dasharray="2 3"/>
<path d="M131 134.4L137.5 138 131 141.6" stroke="#8878D8"/>
</g>
<path d="M173 138V153H188M231.4 202.6L242 213.2 252.6 202.6" stroke-width="1.3" opacity="0.6"/>
<path d="M188 138L242 84V192" stroke-width="1.2" stroke-dasharray="2 4" opacity="0.38"/>
<g stroke-width="2.4">
<path d="M188 246H296M286.5 241.4L296 246 286.5 250.6" stroke="#378ADD"/>
<path d="M188 246L80 138M83.5 148L80 138 90 141.5" stroke="#8878D8"/>
</g>
<g stroke-width="2.6">
<path d="M188 246L239.5 194.5" stroke="#378ADD" stroke-dasharray="7 4"/>
<path d="M232 195.5L242 192 238.5 202" stroke="#378ADD"/>
<path d="M188 246V141" stroke="#8878D8" stroke-dasharray="7 4"/>
<path d="M183.4 147.5L188 138 192.6 147.5" stroke="#8878D8"/>
</g>
<path d="M188 246L242 84M234.3 92L242 84 243.4 95" stroke-width="3"/>
</g>
<g text-anchor="middle" font-size="14" fill="currentColor" paint-order="stroke" stroke="hsl(var(--background))" stroke-width="4" stroke-linejoin="round">
<text x="192" y="44" font-size="15.5" font-weight="600">PCGrad 投影后相加</text>
<text x="296" y="270">g₁</text>
<text x="80" y="120">g₂</text>
<text x="252" y="187" text-anchor="start">g₁<tspan dy="-5.5" font-size="10.5">PC</tspan><tspan dy="5.5"> (0.5, 0.5)</tspan></text>
<text x="180" y="120" text-anchor="end">g₂<tspan dy="-5.5" font-size="10.5">PC</tspan><tspan dy="5.5"> (0, 1)</tspan></text>
<text x="253" y="84" text-anchor="start" font-weight="600">合成梯度 (0.5, 1.5)</text>
<text x="192" y="300" font-size="13.5" opacity="0.88">两个任务的损失在一阶近似下均下降</text>
</g>
</svg>
</div>
</div>

直接相加时，合成梯度 $(0,1)$ 与 $g_1$ 正交。投影后的合成梯度 $(0.5,1.5)$ 与 $g_1$、$g_2$ 的内积分别为 $0.5$ 和 $1$。在一阶近似下，沿该合成梯度的负方向更新，两个任务的损失都会下降。

> 若 $g_2=-g_1$，两个梯度投影后均为零。在一阶近似下，不存在能使两个任务的损失同时下降的更新方向。对于三个及以上任务，后一次投影可能重新引入与先前任务的冲突，因此结果与遍历顺序有关。

## 3. 模块级梯度投影

**PCGrad 依据全局内积判断冲突，每次投影对所有共享参数使用同一系数。不同模块的正负内积可能相互抵消，掩盖局部冲突。**

将共享参数按 Transformer 各层的 Attention、MLP、LayerNorm 等划分为互不重叠的模块，记模块集合为 $\Phi$，任务 $i$ 在模块 $\phi$ 上的梯度为 $g_i[\phi]$。全局内积可分解为各模块内积之和：

$$
\langle g_i,g_j\rangle
=\sum_{\phi\in\Phi}\underbrace{\sum_{k\in\phi}g_{i,k}\,g_{j,k}}_{\text{模块 }\phi\text{ 的内积}}
=\sum_{\phi\in\Phi}\langle g_i[\phi],g_j[\phi]\rangle
$$

假设 Attention 和 MLP 各有一个参数，LayerNorm 有两个参数。按模块顺序排列，两个任务的梯度分别为 $g_1=(1,-1,1,0)$、$g_2=(2,-5,-1,1)$，则：

$$
\langle g_1,g_2\rangle
=\underbrace{1\times 2}_{\text{Attention}:~+2}
+\underbrace{(-1)\times(-5)}_{\text{MLP}:~+5}
+\underbrace{1\times(-1)+0\times 1}_{\text{LayerNorm}:~-1}
=6
$$

**LayerNorm 上的内积为 $-1$，但全局内积为 $+6$，PCGrad 不触发投影。**反之，若少数模块的负内积使全局内积为负，投影也会修改原本协同的模块。

为识别局部冲突，同时保留原本协同的梯度，**MGS**（Cai et al., 2026）对各模块分别应用 PCGrad，**在梯度内积为负的模块内执行投影**。投影公式不变，但分子中的梯度内积与分母中的参照梯度模长平方均在该模块内计算。

<div style="overflow-x:auto">
<svg width="100%" style="max-width:740px;min-width:620px" viewBox="0 0 740 214" role="img" aria-labelledby="mrl-conflict-title mrl-conflict-desc">
<title id="mrl-conflict-title">全局 PCGrad 与模块级 MGS 如何处理同一组梯度</title>
<desc id="mrl-conflict-desc">示例中，两个任务在 Attention、MLP、LayerNorm 上的梯度内积分别为正 2、正 5、负 1。全局内积为正 6，PCGrad 不投影；MGS 分别检查每个模块，只在 LayerNorm 上投影。</desc>
<defs>
<marker id="mrl-conflict-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
<path d="M2 1L8 5L2 9" fill="none" stroke="#888780" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
</marker>
</defs>
<g fill="currentColor" dominant-baseline="central" font-size="14.5" font-weight="600">
<text x="16" y="24">全局 PCGrad</text>
<text x="16" y="100">跨任务梯度内积</text>
<text x="16" y="172">模块级 MGS</text>
<g font-size="12.5" font-weight="400" opacity="0.75">
<text x="16" y="43">先求和，再判断</text>
<text x="16" y="119">示例数值</text>
<text x="16" y="191">各模块独立判断</text>
</g>
</g>
<rect x="150" y="12" width="574" height="42" rx="8" fill="#E6F1FB" stroke="#185FA5" stroke-width="0.8"/>
<text x="437" y="33" font-size="14" font-weight="600" text-anchor="middle" dominant-baseline="central" fill="#042C53">全局内积 = 2 + 5 − 1 = +6　→　不投影，保留所有模块的原梯度</text>
<path d="M242 85V77Q242 73 246 73H628Q632 73 632 77V85" fill="none" stroke="#888780" stroke-width="1.5"/>
<g fill="none" stroke="#888780" stroke-width="1.5" marker-end="url(#mrl-conflict-arrow)">
<path d="M437 85V58"/>
<path d="M242 133V156"/>
<path d="M437 133V156"/>
<path d="M632 133V156"/>
</g>
<g stroke-width="0.8" fill="#E1F5EE" stroke="#0F6E56">
<rect x="150" y="88" width="184" height="42" rx="8"/>
<rect x="345" y="88" width="184" height="42" rx="8"/>
<rect x="540" y="88" width="184" height="42" rx="8" fill="#FAEEDA" stroke="#BA7517"/>
<path d="M272 99V119M467 99V119" stroke-opacity="0.35"/>
<path d="M662 99V119" stroke="#BA7517" stroke-opacity="0.45"/>
<rect x="150" y="160" width="184" height="42" rx="8"/>
<rect x="345" y="160" width="184" height="42" rx="8"/>
<rect x="540" y="160" width="184" height="42" rx="8" fill="#FAEEDA" stroke="#BA7517"/>
</g>
<g text-anchor="middle" dominant-baseline="central" font-size="14" fill="#085041">
<text x="211" y="109">Attention</text>
<text x="303" y="109" font-size="14.5" font-weight="600">+2</text>
<text x="406" y="109">MLP</text>
<text x="498" y="109" font-size="14.5" font-weight="600">+5</text>
<text x="601" y="109" fill="#633806">LayerNorm</text>
<text x="693" y="109" font-size="14.5" font-weight="600" fill="#633806">−1</text>
<text x="242" y="181">保留原梯度</text>
<text x="437" y="181">保留原梯度</text>
<text x="632" y="181" font-weight="600" fill="#633806">仅在此模块投影</text>
</g>
</svg>
</div>

> 逐模块判断可避免模块间的正负内积相互抵消，但同一模块内各参数的正负贡献仍可能抵消。

细粒度任务较多时，可将其归并为推理 RLVR、通用对话 RM、Agent 等少数几个超域，**先在各超域内按原有权重聚合梯度，再在超域间执行梯度投影**。若同一超域内的两个任务长期存在梯度冲突，则应考虑将其拆开，以免聚合后掩盖冲突。

---

# 五、训推协同调度

同步训练中，**少数长回复就可能拖慢整批 rollout**，尤其是这些请求排在调度队列末尾时。StreamRL 根据预估的回复长度，将长尾请求分配给专门的推理实例。各实例再按预估长度从长到短调度，让耗时较长的请求尽早开始生成。系统还会根据生成与训练两个阶段的耗时差，动态调整推理端的算力配置。

多轮 Agent 的长尾还可能来自工具调用。若大部分时间都在等待环境反馈，增加推理卡的收益就很有限。AgentRL 将 rollout 和训练放在不同的资源组上异步执行。某条轨迹等待工具返回期间，调度器可以通过协程切换，让 GPU 继续处理其他就绪的请求。

异步生成后，若按完成顺序组批，短任务可能先填满 batch。Maco-RL 将各任务完成的轨迹放入共享缓冲区，丢弃策略版本滞后超过阈值的轨迹，再按各任务的固定配额组批。为了让慢任务更快凑齐配额，系统会提高它们的 rollout 并发度，但不改变它们在训练 batch 中的占比。

---

# 六、总结

实际训练中，建议先检查各任务的优势尺度是否相近、损失聚合方式是否引入了长度偏置，再核对过滤后的有效组数是否满足各任务的配额。在引入动态调权或梯度投影之前，先用相同的训练预算比较不同的任务权重，观察调整配比能在多大程度上改善各任务的表现。

仅看平均训练回报，很容易忽略个别任务的退化。训练时可以按任务分别记录以下指标：

- **采样与过滤**：采样占比、过滤接受率、过滤后的有效组数及其占比。对于二值奖励，分别统计全对率和全错率；
- **回复长度与探索**：平均回复长度、截断率、有效 token 占比、策略熵与组内回复多样性；
- **优势与梯度**：优势均值和标准差、clip 触发率、梯度范数。任务间的梯度余弦相似度可以定期抽查，必要时再细分到各层或模块；
- **任务表现**：训练回报、验证集与分布外（OOD）基准上的准确率或胜率。采用 IWU 时，还可以跟踪各任务的单步收益。

例如，某个任务的采样占比始终没变，验证集表现却逐渐下滑。若该任务过滤后的有效组数占比也在下降，可以先看被过滤掉的样本中，全对和全错的组各占多少。全对率上升，往往说明当前题目已偏简单；全错率上升，则需检查题目是否过难、验证器是否可靠，以及模型是否反复生成相同的错误答案。若题目难度合适，只是各任务的接受率不同，可以用 RPS 补足配额。

若该任务的有效组数占比也没变，回复长度也保持稳定，但其他任务的回复越来越长，那么在全局 `token-mean` 下，该任务的有效 token 占比和损失权重仍会下降。此时改用 **Per-Task Token-Mean**，可将任务权重与回复长度分开控制。

**不同任务的指标此消彼长，并不一定是梯度冲突造成的。** 若排除了上述因素，调整配比后仍有任务持续退化，再看任务间的梯度余弦相似度是否长期为负。全局梯度持续冲突时，可以尝试 **PCGrad**；若全局内积为正，冲突却集中在少数模块，则更适合尝试 **MGS**。

---

# 参考资料

1. Runzhe Wu et al. [*Imbalanced Gradients in RL Post-Training of Multi-Task LLMs*](https://arxiv.org/abs/2510.19178). EACL 2026 Findings.
2. Zichen Liu et al. [*Understanding R1-Zero-Like Training: A Critical Perspective*](https://arxiv.org/abs/2503.20783)（Dr. GRPO）. COLM 2025.
3. Weizhou Shen et al. [*QwenLong-L1.5: Post-Training Recipe for Long-Context Reasoning and Memory Management*](https://arxiv.org/abs/2512.12967). 2025.
4. Hanchen Zhang et al. [*AgentRL: Scaling Agentic Reinforcement Learning with a Multi-Turn, Multi-Task Framework*](https://arxiv.org/abs/2510.04206). 2025.
5. Qiying Yu et al. [*DAPO: An Open-Source LLM Reinforcement Learning System at Scale*](https://arxiv.org/abs/2503.14476). NeurIPS 2025.
6. Shyam Sundhar Ramesh et al. [*Multi-Task GRPO: Reliable LLM Reasoning Across Tasks*](https://arxiv.org/abs/2602.05547)（MT-GRPO）. ICML 2026.
7. Tianhe Yu et al. [*Gradient Surgery for Multi-Task Learning*](https://arxiv.org/abs/2001.06782)（PCGrad）. NeurIPS 2020.
8. Min Cai et al. [*Advancing General-Purpose Reasoning Models with Modular Gradient Surgery*](https://arxiv.org/abs/2602.02301)（MGS）. 2026.
9. Yinmin Zhong et al. [*StreamRL: Scalable, Heterogeneous, and Elastic RL for LLMs with Disaggregated Stream Generation*](https://arxiv.org/abs/2504.15930). 2025.
10. Jiacheng Zhang et al. [*Maco-RL: Scaling Agent Capabilities with Mixed-Task Reinforcement Learning*](https://arxiv.org/abs/2611.34703). 2026.
