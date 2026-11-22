# dsh-research-first (增强版)

**面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) 的「调查优先」助手插件**。

在动手修改代码前，低成本地引导 agent 先做一次调查 —— **新增：生成类任务（SD/ComfyUI/Qwen-Image/视频/音频/3D）的领域感知搜索，GitHub 优先，搜到资源后呈现给用户确认下载路径。**

---

## 0.1.1 增强版新增能力

| 功能 | 说明 |
|------|------|
| **领域感知生成搜索** | 识别 SD/ComfyUI/Qwen-Image/视频/音频/3D 任务，自动构造 GitHub 优先的搜索查询 |
| **资源呈现与下载确认** | 找到模型/LoRA/工作流/自定义节点后，展示版本兼容、显存需求、许可证，询问用户下载路径 |
| **冷却去重** | 同领域搜索建议 5 分钟内不重复（可配置 `generationSearchCooldownMs`） |
| **扩展 systemPrompt 规范** | 注入生成任务专用的调查姿势（带版本查、先找官方途径、搜到后呈现询问） |
| **可配置工具列表** | `investigationTools` / `mutationTools` / `generationTools` 全部可自定义 |

---

## 为什么要有这个插件

LLM 编码的三大真实失效模式，会互相叠加：

| 失效模式 | 症状 |
|---------|------|
| **未查先写** | 凭记忆写代码，不看需求/API/文档 |
| **试错循环** | 反复失败，不去搜社区已知绕法 |
| **知识过期** | 用旧版本/旧端点/旧参数，早已变更 |

**核心洞察**：一次廉价查证，省下一次昂贵返工。

**生成类任务特有**：去 GitHub/Civitai/HuggingFace 搜一圈，往往能找到现成模型、LoRA、ComfyUI 工作流、自定义节点 —— 省下几小时提示词调优或重复造轮子。

---

## 设计哲学

> 把「先查再做」做成 **优先尝试 + 无感引导 + 受阻提醒 + 全程留痕**，而不是硬性前置条件。

**为什么不硬拦？** 查证有时真做不到（隔离网、无网络、无官方文档）。如果「查不到就不许动」，治标不治本。所以默认是 **软提醒** —— 提醒但不拦，决定权留给 agent 和用户。

| 行为 | 说明 |
|------|------|
| **软提醒**（默认 `remind`） | 没调查就想改 → 不拦截，注入提醒（模型可见 + 写入会话日志） |
| **查证受阻检测** | 调查工具（`web_search` 等）失败 → 提醒「查证受阻，可询问用户是否继续」 |
| **调查规范注入** | 往 systemPrompt 加「黄金调查姿势」：带版本查、先找官方途径、受阻时说明并询问 |
| **踩雷提醒** | 连续失败 → 提醒「先查社区反馈（GitHub issues）」 |
| **生成任务搜索建议** | 调用生成工具 → 自动识别领域、给出 GitHub 优先搜索查询、呈现结果供用户确认下载 |
| **全程留痕** | 每条提醒都是插件来源的 `UserMessage`，进会话日志，可回放、可审计 |

需要硬拦时，把 `intensity` 改成 `warn`（挂审批）或 `block`（拒绝）。

---

## 与同类插件对比

| 插件 | 定位 | 与本插件的区别 |
|------|------|----------------|
| [`dsh-doublecheck`](https://github.com/PerryLink/dsh-doublecheck) | 交付质量门禁（需求拷问、红绿测试、对抗评审） | 默认**硬**执行；本插件默认**软**引导 |
| [`dsh-pain-point-check`](https://github.com/ICCuse/dsh-pain-point-check) | 否决式：失败实验后拦截未调研的修改 | 它**拒绝**未调研工具；本插件**提醒**不拦 |
| **dsh-research-first** | 轻量调查优先助手 + **生成任务领域感知搜索** | 无阻力、不硬拦、受阻交还用户决策、**懂 SD/ComfyUI/视频/音频/3D 去哪搜** |

**可组合使用**：装 `dsh-doublecheck` 做严格交付门禁，装本插件做轻量习惯养生 + 生成任务搜索引导。

---

## 安装

### 方式一：官方推荐（需 pnpm）

```sh
dsh plugin --profile web add github:outnever/dsh-research-first
```

重启：

```sh
dsh web
```

### 方式二：手动（无需 pnpm）

```sh
# 1. 软链到 profile 的 node_modules
ln -sfn /absolute/path/to/dsh-research-first ~/.dsh/profiles/web/node_modules/dsh-research-first

# 2. 写入 ~/.dsh/profiles/web/cordis.patch.yml:
# - insert:
#     - id: research-first
#       name: 'dsh-research-first'
#       config: { intensity: remind }

# 3. 重启 dsh web
```

验证：

```sh
dsh --profile web --dump-config | grep -A2 research-first
# 期望：id: research-first / name: dsh-research-first / intensity: remind
```

---

## 配置项

| 字段 | 默认值 | 含义 |
|------|--------|------|
| `intensity` | `remind` | `remind` 软提醒 / `warn` 挂审批 / `block` 拒绝 |
| `failureThreshold` | `2` | 连续失败多少次触发社区提醒 |
| `injectNorm` | `true` | 是否向 systemPrompt 注入调查规范 |
| `detectBlocked` | `true` | 是否检测调查工具失败并提醒 |
| `enableGenerationSearch` | `true` | 是否启用生成任务领域感知搜索 |
| `generationSearchCooldownMs` | `300000` | 同领域搜索建议冷却（毫秒，默认 5 分钟） |
| `investigationTools` | 见下 | 计为「调查」的工具名 |
| `mutationTools` | 见下 | 计为「修改」的工具名 |
| `generationTools` | 见下 | 触发领域感知搜索的生成工具名 |

**默认工具列表**：

```yaml
investigationTools:
  - read
  - grep
  - glob
  - web_search
  - read_image
  - ask_user_question
  - skill

mutationTools:
  - write
  - edit
  - bash
  - pwsh
  - str_replace_editor

generationTools:
  - qwen_generate_image
  - qwen_image_batch
  - sd_txt2img
  - sd_img2img
  - sd_inpaint
  - h3_generate_video
  - h3_film_create
  - mcp__clawchat__capability
```

---

## 生成任务领域感知搜索（0.1.1 新增）

当 agent 调用生成工具（如 `qwen_generate_image`、`sd_txt2img`、`h3_generate_video`）时，插件：

1. **识别领域**：从工具参数提取关键词 → SD / ComfyUI / Qwen-Image / 视频 / 音频 / 3D
2. **构造搜索查询**：GitHub 优先，带上提示词关键词、模型名、LoRA 名
3. **注入软建议**：模型可见 + 写入日志，列出建议搜索
4. **搜到结果后**：agent 呈现给用户 —— 名称、来源、版本兼容、显存需求、许可证
5. **询问下载**：下载到 `workspace/SD-Picture` / `workspace/ComfyUI/models` / `workspace/ComfyUI/custom_nodes` / `workspace/ComfyUI/workflows`，或直接在线用
6. **兜底**：没找到或用户坚持自研 → 自己写提示词/工作流/代码

### 示例流程

```
用户：「画一只猫，SDXL 风格」
    ↓
Agent 调用 qwen_generate_image
    ↓
插件检测：stable-diffusion 领域（关键词 "SDXL"）
    ↓
插件注入建议：
  "检测到 Stable Diffusion 生成任务。建议先搜索：
   - site:github.com stable diffusion SDXL cat
   - site:civitai.com SDXL cat
   - site:huggingface.co SDXL cat"
    ↓
Agent 执行 web_search，找到：「SDXL Cat LoRA (Civitai, 500MB, VRAM 8GB, CC-BY-NC)」
    ↓
Agent 呈现用户：「找到 SDXL Cat LoRA，来源 Civitai，显存 8GB，非商用。下载到 workspace/SD-Picture/LoRA？」
    ↓
用户确认 → 下载 → 使用
```

---

## 支持的领域与优先搜索源

| 领域 | 关键词触发示例 | 优先搜索源（按序） |
|------|---------------|-------------------|
| **Stable Diffusion / SDXL** | stable diffusion, sd, sdxl, checkpoint, lora, embedding, vae, controlnet, adetailer, inpaint, img2img, txt2img | 1. GitHub 2. Civitai 3. HuggingFace 4. 官方文档 |
| **ComfyUI** | comfyui, workflow, custom node, 节点, 工作流 | 1. GitHub (comfyui/custom-nodes) 2. Civitai 3. 官方示例 |
| **Qwen-Image / MiniMax H3** | qwen image, qwen-image, minimax h3, h3 video | 1. GitHub 2. HuggingFace 3. 技术报告 |
| **视频生成** | video generation, 生视频, svd, animate, luma, runway, pika, sora | 1. GitHub 2. HuggingFace 3. 官网/Demo |
| **音频/TTS** | tts, text to speech, 语音合成, voice cloning, bark, xtts, cosyvoice, f5-tts | 1. GitHub 2. HuggingFace 3. 论文/博客 |
| **3D 生成** | 3d generation, gaussian splatting, nerf, text to 3d, tripo, meshy, rodin | 1. GitHub 2. HuggingFace 3. Project Page |

---

## 实现细节

仅使用 DSH 官方扩展点，无私有机制：

- `tools/pre-execute` (waterfall)：标记调查 / 决定放行·提醒·拒绝 / 拦截生成工具注入搜索建议
- `tools/post-execute` (waterfall)：注入 `additionalContexts` 提醒、检测查证受阻、统计失败
- `agent/pre-step` (waterfall)：每个新 turn 的 step===1 重置调查标记
- `systemPrompt.section`：注入调查规范（含生成任务规范）

**关键细节**：提醒消息手写 `UserMessage` 结构（`{ id, role:'user', content, source:{kind:'plugin',...} }`），`id` 用 Node 内置 `crypto.randomUUID()`，**零 dsh 包依赖** —— 支持 symlink 直接加载，无需 pnpm 解析依赖。

---

## 测试

```sh
node test/smoke.mjs
# 19 个 mock 单测：软提醒、查证受阻、失败提醒、block/warn 模式、规范注入、turn 重置、领域检测、查询构造、冷却去重、状态隔离
```

零外部依赖 —— `lib/index.js` 仅 import `node:crypto`。

---

## 已知限制

- `remind` 只是会话里的软提示，模型可能忽略。要强制请用 `block`。
- 「带版本查 / 先找官方途径」靠 systemPrompt 软引导，规则无法硬保证（最终取决于模型意愿）。
- 领域检测靠工具参数关键词匹配，可能漏掉边缘情况；可通过配置 `generationTools` 补充。
- 搜索查询从 prompt/model 提取，复杂参数可能需要人工细化。

---

## 贡献

欢迎 Issue 和 PR。改动时请：

1. 保持零 dsh 包依赖（symlink 免 pnpm 加载的前提）；
2. 更新 `test/smoke.mjs` 并保持 `node test/smoke.mjs` 全绿；
3. 同步更新 README 行为描述。

---

## 许可证

[MIT](LICENSE)