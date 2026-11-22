/**
 * dsh-research-first — 开发前「调查优先」助手插件（增强版）
 *
 * 定位：不把"查证"做成极端的必要条件，
 * 而是"优先尝试、无感引导、受阻提醒、全程留痕"。
 *
 * 核心行为：
 *   1. 软引导（默认 intensity=remind）：未调查就想修改，不拦截，而是
 *      注入一条提醒（模型可见 + 写入会话日志），引导它先查证。
 *   2. 查证受阻检测：调查类工具（web_search 等）失败时，注入提醒——
 *      "查证受阻，存在便捷途径但遇到问题，可询问用户是否继续"。
 *   3. 调查规范注入：往 systemPrompt 加一段"黄金调查姿势"（带版本查、
 *      先找官方途径、查证受阻时说明并询问用户）。
 *   4. 踩雷检测：连续失败后，提醒先查社区反馈（GitHub issues）。
 *   5. 【新增】生成类任务的领域感知搜索：识别画图/生视频/生音频等任务，
 *      自动构造 GitHub 优先的搜索查询，呈现结果供用户确认下载/使用。
 *
 * 需要"硬拦"时，把 intensity 配成 warn（挂审批）或 block（拒绝）即可。
 *
 * 挂载的官方扩展点：
 *   - tools/pre-execute  (waterfall)：标记调查 / 决定放行、提醒、拒绝 / 拦截生成工具强制先搜
 *   - tools/post-execute (waterfall)：注入提醒、检测查证受阻、统计失败
 *   - agent/pre-step     (waterfall)：每个新 turn 重置调查标记
 *   - systemPrompt.section：注入调查规范（含生成任务领域感知语料）
 */

import { randomUUID } from 'node:crypto'

/** 稳定的 Cordis 插件名。 */
const name = 'research-first'

/** 依赖：tools 驱动 pre/post-execute；systemPrompt 用于注入调查规范。 */
const inject = ['tools', 'systemPrompt']

/** 默认"调查类"工具名。 */
const DEFAULT_INVESTIGATION_TOOLS = [
  'read',
  'grep',
  'glob',
  'web_search',
  'read_image',
  'ask_user_question',
  'skill',
]

/** 默认"修改类"工具名。 */
const DEFAULT_MUTATION_TOOLS = [
  'write',
  'edit',
  'bash',
  'pwsh',
  'str_replace_editor',
]

/** 生成类工具名（触发领域感知搜索）。 */
const GENERATION_TOOLS = [
  'qwen_generate_image',
  'qwen_image_batch',
  'sd_txt2img',
  'sd_img2img',
  'sd_inpaint',
  'h3_generate_video',
  'h3_film_create',
  'mcp__clawchat__capability', // generate_image, generate_video, speak
]

/** 领域关键词 → 搜索查询模板（GitHub 优先）。 */
const DOMAIN_SEARCH_TEMPLATES = {
  // 画图/生图
  'stable-diffusion': {
    keywords: ['stable diffusion', 'sd', 'stable-diffusion', 'sdxl', 'sd 1.5', 'checkpoint', 'lora', 'embedding', 'vae', 'sampler', 'cfg', 'denoising', 'hires', 'adetailer', 'controlnet', 'openpose', 'canny', 'depth', 'inpaint', 'outpaint', 'img2img', 'txt2img'],
    searchQueries: [
      'site:github.com stable diffusion {topic}',
      'site:github.com comfyui {topic}',
      'site:civitai.com {topic}',
      'site:huggingface.co {topic}',
      '{topic} stable diffusion tutorial',
      '{topic} comfyui workflow',
    ],
    downloadHint: '找到模型/LoRA/工作流/脚本后，询问用户是否下载到 workspace/SD-Picture 或 workspace/ComfyUI/models',
  },
  'comfyui': {
    keywords: ['comfyui', 'comfy ui', 'workflow', 'custom node', 'comfyui-', '节点', '工作流'],
    searchQueries: [
      'site:github.com comfyui {topic}',
      'site:github.com comfyui-custom-nodes {topic}',
      'site:civitai.com comfyui {topic}',
      '{topic} comfyui tutorial',
    ],
    downloadHint: '找到自定义节点/工作流后，询问用户是否下载到 workspace/ComfyUI/custom_nodes 或 workspace/ComfyUI/workflows',
  },
  'qwen-image': {
    keywords: ['qwen image', 'qwen-image', 'qwen 图像', 'qwen 生图', 'miniMax h3', 'h3 video'],
    searchQueries: [
      'site:github.com qwen-image {topic}',
      'site:huggingface.co qwen-image {topic}',
      '{topic} qwen image generation',
    ],
    downloadHint: '找到模型/LoRA/预设后，询问用户是否下载到 workspace/QwenImage',
  },
  'video-generation': {
    keywords: ['video generation', '生视频', '视频生成', 'svd', 'stable video diffusion', 'animate', 'luma', 'runway', 'pika', 'sora'],
    searchQueries: [
      'site:github.com {topic} video generation',
      'site:huggingface.co {topic} video',
      '{topic} video generation tutorial',
    ],
    downloadHint: '找到模型/工作流后，询问用户下载路径',
  },
  'audio-generation': {
    keywords: ['tts', 'text to speech', '语音合成', 'voice cloning', '声音克隆', 'bark', 'xtts', 'cosyvoice', 'f5-tts'],
    searchQueries: [
      'site:github.com {topic} tts',
      'site:huggingface.co {topic} tts',
      '{topic} voice cloning tutorial',
    ],
    downloadHint: '找到模型/检查点后，询问用户下载路径',
  },
  '3d-generation': {
    keywords: ['3d generation', '三维生成', 'gaussian splatting', 'nerf', 'mesh', 'text to 3d', 'image to 3d', 'tripo', 'meshy', 'rodin'],
    searchQueries: [
      'site:github.com {topic} 3d generation',
      'site:huggingface.co {topic} 3d',
      '{topic} 3d generation tutorial',
    ],
    downloadHint: '找到模型/代码后，询问用户下载路径',
  },
}

/** 软提醒：未调查就想修改。 */
const INVESTIGATE_HINT =
  '开发前优先调查：这个修改可能涉及版本差异、官方推荐途径或已知问题。建议先用 read 看目标文件当前内容、用 web_search 带版本号查证官方文档或社区反馈，再动手。'

/** 查证受阻的提醒（含"可询问用户是否继续"）。 */
const CHECK_BLOCKED =
  '调查工具执行失败（可能网络受限，如无法访问 GitHub）。若存在官方文档/CLI 等便捷途径但当前无法访问，请向用户说明受阻原因，并询问是否在未查证的情况下继续。'

/** 连续失败后的提醒：先查社区。 */
const CHECK_COMMUNITY =
  '最近连续失败。请先查社区反馈（web_search 搜索报错关键字 + 版本号 + GitHub issues）确认不是已知 bug，再继续。'

/** 生成任务触发搜索的提醒。 */
const GENERATION_SEARCH_HINT = (domain, queries) =>
  `检测到${domain}生成任务。建议先搜索相关资源：\n${queries.map(q => `  - ${q}`).join('\n')}\n\n搜索到合适的模型/LoRA/工作流/教程后，呈现给用户确认是否下载使用。`

/** 注入 systemPrompt 的调查规范（含生成任务领域感知）。 */
const RESEARCH_NORM = [
  '动手修改前，优先做一次低成本调查：',
  '1. 先 read 目标文件/相关 package.json 与 lock 文件，拿到确切的当前内容与依赖版本。',
  '2. 查技术问题时带上版本号与系统信息（OS、运行时版本），优先查对应版本的问题。',
  '3. 先问一句"这件事有没有官方 CLI / API / 正规途径？"，优先用官方途径而非手改文件。',
  '4. 若查证受阻（如无法访问 GitHub），向用户说明原因并询问是否继续，不要静默跳过。',
  '',
  '【生成类任务（画图/生视频/生音频/3D等）额外规范】：',
  '5. 识别任务领域（SD/ComfyUI/Qwen-Image/视频/音频/3D等），优先搜 GitHub 仓库、Civitai、HuggingFace。',
  '6. 搜索查询带版本号、带具体参数（采样器、CFG、分辨率、显存要求等）。',
  '7. 找到模型/LoRA/工作流/自定义节点/教程后，先呈现给用户：名称、来源、适用版本、显存需求、许可证。',
  '8. 询问用户是否下载，下载到哪里（workspace/SD-Picture、workspace/ComfyUI/models 等），或直接用在线方式。',
  '9. 没找到现成资源，或用户明确要求自研，才自己写提示词/工作流/代码。',
].join('\n')

/** 构造一条 plugin-sourced 的提醒消息（会进会话日志，可追溯）。
 *  手写 UserMessage 结构（等价 createUserMessage 产物），零 dsh 包 import，
 *  使插件能通过 symlink 直接加载，无需 pnpm 解析依赖。 */
function notice(summary, text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: 'plugin',
      plugin: 'dsh-research-first',
      form: 'notice',
      summary,
    },
  }
}

/** 每个 agent 一份的运行时状态。 */
const states = new WeakMap()

function stateOf(agent) {
  let state = states.get(agent)
  if (state === undefined) {
    state = {
      investigated: false,
      failures: 0,
      pendingReason: null,
      lastGenerationSearch: null, // { domain, timestamp, queries }
    }
    states.set(agent, state)
  }
  return state
}

/** 每个 exec 一份的待注入提醒（pre 存、post 取，并行安全）。 */
const pendingReminders = new WeakMap()

/** 判断任务属于哪个生成领域。 */
function detectGenerationDomain(toolName, toolArgs) {
  const text = JSON.stringify(toolArgs).toLowerCase()
  
  // 按关键词匹配领域
  for (const [domain, config] of Object.entries(DOMAIN_SEARCH_TEMPLATES)) {
    for (const kw of config.keywords) {
      if (text.includes(kw.toLowerCase())) {
        return domain
      }
    }
  }
  
  // 根据工具名推断
  if (toolName.startsWith('sd_') || toolName.includes('stable')) return 'stable-diffusion'
  if (toolName.includes('comfy')) return 'comfyui'
  if (toolName.includes('qwen') || toolName.includes('h3')) return 'qwen-image'
  if (toolName.includes('video') || toolName.includes('film')) return 'video-generation'
  if (toolName.includes('speak') || toolName.includes('tts') || toolName.includes('audio')) return 'audio-generation'
  
  return null
}

/** 构造领域搜索查询。 */
function buildSearchQueries(domain, toolArgs) {
  const config = DOMAIN_SEARCH_TEMPLATES[domain]
  if (!config) return []
  
  // 从 toolArgs 提取关键参数作为 {topic}
  const topicParts = []
  const argsStr = JSON.stringify(toolArgs)
  
  // 提示词、模型名、LoRA 等
  const promptMatch = argsStr.match(/"prompt"\s*:\s*"([^"]+)"/i)
  if (promptMatch) topicParts.push(promptMatch[1].slice(0, 100))
  
  const modelMatch = argsStr.match(/"(?:model|checkpoint|lora)"\s*:\s*"([^"]+)"/i)
  if (modelMatch) topicParts.push(modelMatch[1])
  
  const topic = topicParts.join(' ') || 'best practices'
  
  return config.searchQueries.map(q => q.replace('{topic}', topic))
}

function apply(ctx, config = {}) {
  // 默认软引导，不再默认硬拦。
  const intensity = config.intensity ?? 'remind'
  const investigationTools = new Set(
    config.investigationTools ?? DEFAULT_INVESTIGATION_TOOLS,
  )
  const mutationTools = new Set(config.mutationTools ?? DEFAULT_MUTATION_TOOLS)
  const generationTools = new Set(config.generationTools ?? GENERATION_TOOLS)
  const failureThreshold =
    Number.isInteger(config.failureThreshold) && config.failureThreshold >= 1
      ? config.failureThreshold
      : 2
  const injectNorm = config.injectNorm ?? true
  const detectBlocked = config.detectBlocked ?? true
  const enableGenerationSearch = config.enableGenerationSearch ?? true
  const generationSearchCooldownMs = config.generationSearchCooldownMs ?? 300000 // 5 分钟冷却

  // —— 注入调查规范（软引导，养成"带版本查 / 先找官方途径"的习惯）。
  if (injectNorm) {
    ctx.systemPrompt.section({
      name: 'research-first',
      order: 106,
      text: RESEARCH_NORM,
    })
  }

  // —— 每个新 turn 的第一个 step，重置"已调查"标记。
  ctx.on('agent/pre-step', async ({ agent, step }, next) => {
    if (agent !== undefined && step === 1) {
      stateOf(agent).investigated = false
    }
    return next()
  })

  // —— 工具执行前：标记调查 / 决定放行、提醒或拒绝 / 拦截生成工具强制先搜。
  ctx.on('tools/pre-execute', async (exec, next) => {
    const agent = exec.agent
    if (agent === undefined) return next()

    const state = stateOf(agent)

    // 调查类工具：标记已调查，放行。
    if (investigationTools.has(exec.name)) {
      state.investigated = true
      return next()
    }

    // 【新增】生成类工具：检查是否需要先搜索
    if (enableGenerationSearch && generationTools.has(exec.name)) {
      const domain = detectGenerationDomain(exec.name, exec.args)
      if (domain) {
        const now = Date.now()
        const lastSearch = state.lastGenerationSearch
        // 冷却期内同领域不重复提醒
        if (!lastSearch || lastSearch.domain !== domain || now - lastSearch.timestamp > generationSearchCooldownMs) {
          const queries = buildSearchQueries(domain, exec.args)
          if (queries.length > 0) {
            state.lastGenerationSearch = { domain, timestamp: now, queries }
            // 注入搜索建议（软提醒），不拦截工具执行
            const hint = GENERATION_SEARCH_HINT(domain, queries)
            const configDomain = DOMAIN_SEARCH_TEMPLATES[domain]
            const fullHint = hint + '\n\n' + (configDomain?.downloadHint || '')
            pendingReminders.set(exec, notice('generation-search-suggest', fullHint))
          }
        }
      }
    }

    // 非修改类工具：放行。
    if (!mutationTools.has(exec.name)) return next()

    // 已调查：放行。
    if (state.investigated) return next()

    // 未调查就修改。
    const reason = state.pendingReason ?? INVESTIGATE_HINT
    state.pendingReason = null

    if (intensity === 'block') {
      return { kind: 'deny', reason }
    }
    if (intensity === 'warn') {
      return { kind: 'ask', reason }
    }
    // remind（默认）：放行，但挂一条提醒，待 post-execute 注入。
    pendingReminders.set(exec, notice('research-before-edit', reason))
    return next()
  })

  // —— 工具执行后：注入提醒、检测查证受阻、统计失败。
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const agent = exec.agent
    if (agent === undefined) return next()

    const state = stateOf(agent)
    const contexts = []

    // 1) 注入 pre-execute 挂起的软提醒。
    const reminder = pendingReminders.get(exec)
    if (reminder !== undefined) {
      pendingReminders.delete(exec)
      contexts.push(reminder)
    }

    // 2) 查证受阻：调查类工具失败。
    if (detectBlocked && investigationTools.has(exec.name) && result.isError) {
      contexts.push(notice('research-blocked', CHECK_BLOCKED))
    }

    // 3) 踩雷统计。
    if (result.isError) {
      state.failures += 1
      if (state.failures >= failureThreshold) {
        state.failures = 0
        state.investigated = false
        state.pendingReason = CHECK_COMMUNITY
      }
    } else {
      state.failures = 0
    }

    if (contexts.length > 0) {
      return { kind: 'accept', additionalContexts: contexts }
    }
    return next()
  })
}

export { name, inject, apply }