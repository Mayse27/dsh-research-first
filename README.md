# dsh-research-first (增强版)

**A research-first assistant plugin** for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH).

Gently nudges the agent to do a cheap, deterministic investigation before editing code — **with domain-aware search for generation tasks** (Stable Diffusion, ComfyUI, Qwen-Image, Video, Audio, 3D).

[简体中文](README.zh.md)

---

## What's New in 0.1.1 (Enhanced)

| Feature | Description |
|---------|-------------|
| **Domain-aware generation search** | Detects SD/ComfyUI/Qwen-Image/Video/Audio/3D tasks, auto-builds GitHub-first search queries |
| **Resource presentation & download confirmation** | Presents found models/LoRAs/workflows with metadata (version, VRAM, license), asks user where to download |
| **Cooldown deduplication** | Same-domain search suggestions respect a 5-min cooldown (configurable) |
| **Extended systemPrompt norm** | Generation-task specific research norms injected into system prompt |
| **Configurable tool lists** | `investigationTools`, `mutationTools`, `generationTools` all customizable |

---

## Why

Three real failure modes of LLM coding, which compound each other:

| Failure | Symptom |
|---------|---------|
| **Guessing before acting** | Writes code from memory instead of checking requirements / API / docs |
| **Trial-and-error loops** | Repeated failures without looking up known community workarounds |
| **Stale knowledge** | Acts on outdated versions / endpoints that have since changed |

**The core insight**: one cheap lookup prevents one expensive rework.

**For generation tasks**: one search on GitHub/Civitai/HuggingFace finds existing models, LoRAs, workflows, or custom nodes — saving hours of prompt engineering or reinventing workflows.

---

## Design Philosophy

> Make "verify first" a **preferred attempt + frictionless nudge + blocked-notice + full trace**, not a hard prerequisite.

**Why not hard-block?** Investigation can be genuinely impossible (air-gapped environments, network restrictions, no official docs). If "can't verify" halts development, the cure is worse than the disease. So the default is a **soft nudge** — remind without blocking, leaving the choice to the agent and the user.

| Behavior | Description |
|----------|-------------|
| **Soft nudge** (default `remind`) | Editing without investigating → not blocked, but a reminder is injected (model-visible + logged) |
| **Blocked-research detection** | Investigation tools (`web_search`, etc.) failing → reminder: "research blocked, ask the user whether to continue" |
| **Research-norm injection** | Adds "golden research habits" to systemPrompt: search with versions, prefer official tools, explain when blocked |
| **Failure reminder** | After repeated failures, remind to check community feedback (GitHub issues) first |
| **Generation search suggestion** | Calling generation tools → auto-detect domain, suggest GitHub-first searches, present findings for user confirmation |
| **Full trace** | Every reminder is a plugin-sourced message in the session log — replayable, auditable |

Set `intensity: warn` (hold for approval) or `intensity: block` (deny) when you want hard enforcement.

---

## Comparison with Similar Plugins

| Plugin | Focus | Difference from This One |
|--------|-------|--------------------------|
| [`dsh-doublecheck`](https://github.com/PerryLink/dsh-doublecheck) | Engineering-discipline gates (grill requirements, red/green tests, adversarial review) | Defaults to **hard** enforcement; this plugin defaults to **soft** |
| [`dsh-pain-point-check`](https://github.com/ICCuse/dsh-pain-point-check) | Veto-based stop after failed experiments | It **denies** non-investigative tools; this plugin **reminds** without blocking |
| **dsh-research-first** | Lightweight research-first assistant + **generation domain-aware search** | Frictionless, non-blocking, hands decisions back to the user when blocked; **knows where to search for SD/ComfyUI/video/audio/3D** |

They compose — use doublecheck for strict discipline, or this plugin for a lightweight, unobtrusive default.

---

## Install

### Option 1: Official (recommended, needs pnpm)

```sh
dsh plugin --profile web add github:outnever/dsh-research-first
```

Restart:

```sh
dsh web
```

### Option 2: Manual (no pnpm)

```sh
# 1. symlink into the profile's node_modules
ln -sfn /absolute/path/to/dsh-research-first ~/.dsh/profiles/web/node_modules/dsh-research-first

# 2. add to ~/.dsh/profiles/web/cordis.patch.yml:
# - insert:
#     - id: research-first
#       name: 'dsh-research-first'
#       config: { intensity: remind }

# 3. restart dsh web
```

Verify:

```sh
dsh --profile web --dump-config | grep -A2 research-first
# expect: id: research-first / name: dsh-research-first / intensity: remind
```

---

## Configuration

| Field | Default | Meaning |
|-------|---------|---------|
| `intensity` | `remind` | `remind` (nudge) / `warn` (approval) / `block` (deny) |
| `failureThreshold` | `2` | Consecutive failures before the community-check reminder |
| `injectNorm` | `true` | Whether to inject the research norm into systemPrompt |
| `detectBlocked` | `true` | Whether to detect failing investigation tools and remind |
| `enableGenerationSearch` | `true` | Whether to enable generation-task domain-aware search |
| `generationSearchCooldownMs` | `300000` | Cooldown for same-domain search suggestions (ms) |
| `investigationTools` | `read, grep, glob, web_search, read_image, ask_user_question, skill` | Tool names counted as "investigation" |
| `mutationTools` | `write, edit, bash, pwsh, str_replace_editor` | Tool names counted as "editing" |
| `generationTools` | `qwen_generate_image, qwen_image_batch, sd_txt2img, sd_img2img, sd_inpaint, h3_generate_video, h3_film_create, mcp__clawchat__capability` | Tool names that trigger domain-aware search |

---

## How It Works

Built on DSH's official extension points only — no private machinery:

- `tools/pre-execute` (waterfall): mark investigation / decide allow · remind · deny / intercept generation tools for search suggestion
- `tools/post-execute` (waterfall): inject `additionalContexts` reminders, detect blocked research, count failures
- `agent/pre-step` (waterfall): reset the investigation flag on `step===1`
- `systemPrompt.section`: inject the research norm (including generation-task norms)

**Key implementation detail**: reminders are hand-written `UserMessage` shapes (`{ id, role:'user', content, source:{kind:'plugin',...} }`) with `id` from Node's built-in `crypto.randomUUID()`, keeping **zero dsh package imports** — so the plugin loads via symlink without pnpm resolving dependencies.

---

## Generation Task Domain-Aware Search (New in 0.1.1)

When the agent calls a generation tool (e.g., `qwen_generate_image`, `sd_txt2img`, `h3_generate_video`), the plugin:

1. **Detects the domain** from tool args (prompt, model name, LoRA, etc.) → SD / ComfyUI / Qwen-Image / Video / Audio / 3D
2. **Builds GitHub-first search queries** with extracted topics (prompt keywords, model names)
3. **Injects a soft suggestion** (model-visible + logged) listing the searches to run
4. **On search results**: agent presents findings to user — name, source, version compatibility, VRAM requirements, license
5. **Asks user**: download to `workspace/SD-Picture`, `workspace/ComfyUI/models`, `workspace/ComfyUI/custom_nodes`, `workspace/ComfyUI/workflows`, or use online
6. **Only if not found or user insists**: agent writes custom prompts/workflows/code

**Example flow**:

```
User: "画一只猫，SDXL 风格"
    ↓
Agent calls qwen_generate_image
    ↓
Plugin detects: stable-diffusion domain (keyword "SDXL")
    ↓
Plugin injects suggestion:
  "检测到 Stable Diffusion 生成任务。建议先搜索：
   - site:github.com stable diffusion SDXL cat
   - site:civitai.com SDXL cat
   - site:huggingface.co SDXL cat"
    ↓
Agent runs web_search, finds: "SDXL Cat LoRA (Civitai, 500MB, VRAM 8GB, CC-BY-NC)"
    ↓
Agent presents to user: "找到 SDXL Cat LoRA，来源 Civitai，显存 8GB，非商用。下载到 workspace/SD-Picture/LoRA？"
    ↓
User confirms → download → use
```

---

## Testing

```sh
node test/smoke.mjs
# 19 mock unit tests: soft nudge, blocked-research, failure reminder, block/warn modes, norm injection, turn reset, generation domain detection, search query building, cooldown, state isolation
```

Runs with no dependencies — `lib/index.js` only imports `node:crypto`.

---

## Known Limitations

- The `remind` reminder is a soft hint in the session — not enforced; the model may ignore it. Use `block` to enforce.
- "Search with versions / prefer official tools" is soft-guided via systemPrompt — rules can't hard-guarantee it (it's ultimately the model's willingness).
- Domain detection relies on keyword matching in tool args — may miss edge cases; configurable `generationTools` list helps.
- Search queries are built from prompt/model extraction — complex args may need manual refinement.

---

## Contributing

Issues and PRs welcome. When changing:

1. Keep zero dsh package imports (prerequisite for symlink loading without pnpm);
2. Update `test/smoke.mjs` and keep `node test/smoke.mjs` green;
3. Update the README's behavior description.

---

## License

[MIT](LICENSE)