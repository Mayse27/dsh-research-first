# Research-First 常驻规则（增强版：含生成任务领域感知搜索）

> 改行为改这里。`lib/index.js` 读取此文件的语料注入 `systemPrompt.section`。

---

## 核心原则

**优先尝试、无感引导、受阻提醒、全程留痕。**

不把「查证」做成极端必要条件，而是让「先查再做」成为低成本的默认习惯。

---

## 基础调查姿势（所有任务通用）

1. **先 read 目标文件/相关 package.json 与 lock 文件**，拿到确切的当前内容与依赖版本。
2. **查技术问题时带上版本号与系统信息**（OS、运行时版本），优先查对应版本的问题。
3. **先问一句"这件事有没有官方 CLI / API / 正规途径？"**，优先用官方途径而非手改文件。
4. **若查证受阻（如无法访问 GitHub）**，向用户说明原因并询问是否继续，不要静默跳过。
5. **连续失败时**，先查社区反馈（报错关键字 + 版本号 + GitHub issues）确认不是已知 bug。

---

## 生成类任务额外规范（画图/生视频/生音频/3D 等）

### 5. 识别任务领域，优先搜对应源

| 领域 | 关键词触发 | 优先搜索源（按序） |
|------|-----------|-------------------|
| **Stable Diffusion / SDXL** | stable diffusion, sd, sdxl, checkpoint, lora, embedding, vae, sampler, cfg, denoising, hires, adetailer, controlnet, openpose, canny, depth, inpaint, outpaint, img2img, txt2img | 1. GitHub (仓库/脚本/扩展) 2. Civitai (模型/LoRA/工作流) 3. HuggingFace (模型/空间) 4. 官方文档/Wiki |
| **ComfyUI** | comfyui, comfy ui, workflow, custom node, 节点, 工作流 | 1. GitHub (comfyui/custom-nodes) 2. Civitai (工作流) 3. 官方文档/示例 |
| **Qwen-Image / MiniMax H3** | qwen image, qwen-image, minimax h3, h3 video | 1. GitHub 2. HuggingFace 3. 官方技术报告 |
| **视频生成** | video generation, 生视频, svd, stable video diffusion, animate, luma, runway, pika, sora | 1. GitHub 2. HuggingFace 3. 项目官网/Demo |
| **音频/TTS** | tts, text to speech, 语音合成, voice cloning, 声音克隆, bark, xtts, cosyvoice, f5-tts | 1. GitHub 2. HuggingFace 3. 论文/技术博客 |
| **3D 生成** | 3d generation, 三维生成, gaussian splatting, nerf, mesh, text to 3d, image to 3d, tripo, meshy, rodin | 1. GitHub 2. HuggingFace 3. 论文/Project Page |

### 6. 搜索查询要带具体参数

- 版本号（SD 1.5 / SDXL / ComfyUI 版本 / 模型版本）
- 采样器、CFG、步数、分辨率
- 显存要求（VRAM）、量化等级
- 许可证（商用/非商用）
- 对比基准（同类模型/工作流对比）

### 7. 找到资源后的呈现格式

向用户展示时包含：
- **名称/标题**
- **来源链接**（GitHub/Civitai/HuggingFace/官网）
- **适用版本/环境**（SD 版本、ComfyUI 版本、Python/CUDA 版本）
- **显存/硬件要求**
- **许可证/商用限制**
- **简要评价**（星标数、最近更新、社区反馈）

### 8. 询问用户下载/使用意向

> 「找到 [资源名]（来源：[链接]），适用于 [版本/环境]，显存需 [X]GB，许可证 [MIT/CC-BY/商用需授权]。是否下载到 `workspace/SD-Picture` / `workspace/ComfyUI/models` / `workspace/ComfyUI/custom_nodes` / `workspace/ComfyUI/workflows`？或直接用在线方式？」

### 9. 兜底：没找到或用户要求自研

- 没找到现成资源，或用户明确要求自研 → 自己写提示词/工作流/代码
- 自研时在会话里记录：**为什么没用现成方案**（不匹配/许可证/集成成本/学习目的）

---

## 触发机制

| 场景 | 行为 |
|------|------|
| 调用 `write`/`edit`/`bash` 等修改工具前，**未做过调查** | 注入软提醒（默认 `intensity: remind`） |
| 调用 `web_search`/`read`/`grep` 等调查工具 | 标记「已调查」，后续修改放行 |
| 调查工具**执行失败**（网络受限等） | 提醒「查证受阻，可询问用户是否继续」 |
| 连续失败达到阈值（默认 2 次） | 提醒「先查社区反馈」 |
| 调用生成工具（`qwen_generate_image`/`sd_txt2img`/`h3_generate_video` 等） | 自动检测领域，构造 GitHub 优先搜索查询，注入搜索建议（5 分钟冷却） |

---

## 配置项（`cordis.patch.yml` 里 `config` 覆盖）

```yaml
intensity: remind           # remind | warn | block
failureThreshold: 2         # 连续失败多少次触发社区提醒
injectNorm: true            # 是否注入上述调查规范到 systemPrompt
detectBlocked: true         # 是否检测调查工具失败并提醒
enableGenerationSearch: true # 是否启用生成任务领域感知搜索
generationSearchCooldownMs: 300000  # 同领域搜索建议冷却（毫秒，默认 5 分钟）
investigationTools:         # 计为"调查"的工具名
  - read
  - grep
  - glob
  - web_search
  - read_image
  - ask_user_question
  - skill
mutationTools:              # 计为"修改"的工具名
  - write
  - edit
  - bash
  - pwsh
  - str_replace_editor
generationTools:            # 触发领域感知搜索的工具名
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

## 与其他插件组合

| 插件 | 关系 | 说明 |
|------|------|------|
| `dsh-doublecheck` | 互补 | 你管「动手前先查」，它管「交付前有证据/测绿/评审」 |
| `dsh-pain-point-check` | 互补 | 它硬拦「没查就改」，你软引导「建议先查」 |
| `dsh-research-then-build` | 不同层级 | 它是硬流程（台账+挑刺+指纹锁），你是轻量习惯养成 |

---

## 记忆锚点（供 remember 工具使用）

- `规则.调查优先` — 基础调查姿势
- `规则.生成任务领域搜索` — 生成类任务的搜索/呈现/询问流程
- `配置.触发工具列表` — investigationTools / mutationTools / generationTools
- `配置.强度档位` — intensity: remind/warn/block