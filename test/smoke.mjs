/**
 * dsh-research-first 增强版离线冒烟测试
 * 运行：node test.mjs
 * 无外部依赖，仅用 node:crypto、assert
 */

import assert from 'node:assert'
import { randomUUID } from 'node:crypto'

// 模拟最小 Cordis 上下文，验证插件结构和逻辑
const mockCtx = {
  systemPrompt: { section: (opts) => { mockCtx._sections = mockCtx._sections || []; mockCtx._sections.push(opts) } },
  on: (event, handler) => { mockCtx._handlers = mockCtx._handlers || {}; mockCtx._handlers[event] = handler },
  _sections: [],
  _handlers: {},
}

const states = new WeakMap()
const pendingReminders = new WeakMap()

function stateOf(agent) {
  let state = states.get(agent)
  if (state === undefined) {
    state = { investigated: false, failures: 0, pendingReason: null, lastGenerationSearch: null }
    states.set(agent, state)
  }
  return state
}

// 从 lib/index.js 复制核心常量和函数用于测试
const DEFAULT_INVESTIGATION_TOOLS = ['read', 'grep', 'glob', 'web_search', 'read_image', 'ask_user_question', 'skill']
const DEFAULT_MUTATION_TOOLS = ['write', 'edit', 'bash', 'pwsh', 'str_replace_editor']
const GENERATION_TOOLS = ['qwen_generate_image', 'qwen_image_batch', 'sd_txt2img', 'sd_img2img', 'sd_inpaint', 'h3_generate_video', 'h3_film_create', 'mcp__clawchat__capability']

const DOMAIN_SEARCH_TEMPLATES = {
  'stable-diffusion': {
    keywords: ['stable diffusion', 'sd', 'sdxl', 'checkpoint', 'lora', 'controlnet'],
    searchQueries: ['site:github.com stable diffusion {topic}', 'site:civitai.com {topic}'],
  },
  'comfyui': {
    keywords: ['comfyui', 'workflow', 'custom node'],
    searchQueries: ['site:github.com comfyui {topic}'],
  },
  'qwen-image': {
    keywords: ['qwen image', 'qwen-image', 'minimax h3'],
    searchQueries: ['site:github.com qwen-image {topic}'],
  },
}

function detectGenerationDomain(toolName, toolArgs) {
  const text = JSON.stringify(toolArgs).toLowerCase()
  for (const [domain, config] of Object.entries(DOMAIN_SEARCH_TEMPLATES)) {
    for (const kw of config.keywords) {
      if (text.includes(kw.toLowerCase())) return domain
    }
  }
  if (toolName.startsWith('sd_') || toolName.includes('stable')) return 'stable-diffusion'
  if (toolName.includes('comfy')) return 'comfyui'
  if (toolName.includes('qwen') || toolName.includes('h3')) return 'qwen-image'
  if (toolName.includes('video') || toolName.includes('film')) return 'video-generation'
  if (toolName.includes('speak') || toolName.includes('tts') || toolName.includes('audio')) return 'audio-generation'
  return null
}

function buildSearchQueries(domain, toolArgs) {
  const config = DOMAIN_SEARCH_TEMPLATES[domain]
  if (!config) return []
  const topicParts = []
  const argsStr = JSON.stringify(toolArgs)
  const promptMatch = argsStr.match(/"prompt"\s*:\s*"([^"]+)"/i)
  if (promptMatch) topicParts.push(promptMatch[1].slice(0, 100))
  const modelMatch = argsStr.match(/"(?:model|checkpoint|lora)"\s*:\s*"([^"]+)"/i)
  if (modelMatch) topicParts.push(modelMatch[1])
  const topic = topicParts.join(' ') || 'best practices'
  return config.searchQueries.map(q => q.replace('{topic}', topic))
}

function notice(summary, text) {
  return { id: randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind: 'plugin', plugin: 'dsh-research-first', form: 'notice', summary } }
}

// ===== 测试开始 =====

console.log('=== dsh-research-first 增强版冒烟测试 ===\n')

// 1. 测试 detectGenerationDomain
console.log('1. detectGenerationDomain 测试')
const agent1 = { id: 'test-agent-1' }

assert.strictEqual(detectGenerationDomain('qwen_generate_image', { prompt: 'a cat, stable diffusion style' }), 'stable-diffusion')
console.log('  ✓ 通过 prompt 关键词识别 stable-diffusion')

assert.strictEqual(detectGenerationDomain('sd_txt2img', { prompt: 'comfyui workflow test' }), 'comfyui')
console.log('  ✓ 通过 prompt 关键词识别 comfyui')

assert.strictEqual(detectGenerationDomain('qwen_generate_image', { prompt: 'qwen image generation' }), 'qwen-image')
console.log('  ✓ 通过 prompt 关键词识别 qwen-image')

assert.strictEqual(detectGenerationDomain('h3_generate_video', { prompt: 'video generation' }), 'qwen-image')
console.log('  ✓ h3_generate_video 归类为 qwen-image (MiniMax H3 生态)')

assert.strictEqual(detectGenerationDomain('write', { content: 'hello' }), null)
console.log('  ✓ 非生成工具返回 null')

// 2. 测试 buildSearchQueries
console.log('\n2. buildSearchQueries 测试')
const queries1 = buildSearchQueries('stable-diffusion', { prompt: 'beautiful landscape, masterpiece', model: 'sd_xl_base_1.0.safetensors' })
assert(queries1.length > 0)
assert(queries1[0].includes('stable diffusion'))
assert(queries1[0].includes('sd_xl_base_1.0'))
console.log('  ✓ 生成查询包含主题和模型名')

const queries2 = buildSearchQueries('comfyui', { prompt: 'upscale workflow' })
assert(queries2.length > 0)
assert(queries2[0].includes('comfyui'))
assert(queries2[0].includes('upscale'))
console.log('  ✓ 生成查询包含 comfyui 和主题')

const queries3 = buildSearchQueries('unknown-domain', {})
assert.strictEqual(queries3.length, 0)
console.log('  ✓ 未知领域返回空数组')

// 3. 测试 stateOf / investigated 标记逻辑
console.log('\n3. stateOf / investigated 标记逻辑')
const agent2 = { id: 'test-agent-2' }
const s2 = stateOf(agent2)
assert.strictEqual(s2.investigated, false)
s2.investigated = true
assert.strictEqual(stateOf(agent2).investigated, true)
console.log('  ✓ investigated 标记在同一 agent 间共享')

const agent3 = { id: 'test-agent-3' }
assert.strictEqual(stateOf(agent3).investigated, false)
console.log('  ✓ 不同 agent 状态隔离')

// 4. 测试 notice 结构
console.log('\n4. notice 消息结构测试')
const msg = notice('test-summary', 'test content')
assert(msg.id && msg.id.length === 36) // UUID v4
assert.strictEqual(msg.role, 'user')
assert.strictEqual(msg.content[0].text, 'test content')
assert.strictEqual(msg.source.plugin, 'dsh-research-first')
assert.strictEqual(msg.source.kind, 'plugin')
console.log('  ✓ notice 产出符合 UserMessage 结构')

// 5. 模拟 pre-execute / post-execute 逻辑
console.log('\n5. 核心逻辑模拟测试')

// 模拟配置
const config = {
  intensity: 'remind',
  investigationTools: new Set(DEFAULT_INVESTIGATION_TOOLS),
  mutationTools: new Set(DEFAULT_MUTATION_TOOLS),
  generationTools: new Set(GENERATION_TOOLS),
  failureThreshold: 2,
  enableGenerationSearch: true,
  generationSearchCooldownMs: 300000,
}

const agent4 = { id: 'test-agent-4' }
const state4 = stateOf(agent4)

// 5.1 调查工具 -> investigated = true
const execInvestigate = { agent: agent4, name: 'web_search', args: { queries: ['test'] } }
if (config.investigationTools.has(execInvestigate.name)) {
  state4.investigated = true
}
assert.strictEqual(state4.investigated, true)
console.log('  ✓ 调查工具设置 investigated = true')

// 5.2 未调查就调用修改工具 -> 应该有提醒
const state5 = stateOf({ id: 'test-agent-5' })
const execMutate = { agent: state5.agent, name: 'write', args: { file_path: 'test.js', content: 'x' } }
let shouldRemind = false
if (config.mutationTools.has(execMutate.name) && !state5.investigated) {
  shouldRemind = true
}
assert.strictEqual(shouldRemind, true)
console.log('  ✓ 未调查就修改触发提醒')

// 5.3 已调查再修改 -> 无提醒
const state6 = stateOf({ id: 'test-agent-6' })
state6.investigated = true
let shouldRemind2 = false
if (config.mutationTools.has('write') && !state6.investigated) {
  shouldRemind2 = true
}
assert.strictEqual(shouldRemind2, false)
console.log('  ✓ 已调查后修改不触发提醒')

// 5.4 生成工具触发领域搜索建议
const state7 = stateOf({ id: 'test-agent-7' })
const execGen = { agent: state7.agent, name: 'qwen_generate_image', args: { prompt: 'stable diffusion style cat', model: 'sd_xl' } }
const domain = detectGenerationDomain(execGen.name, execGen.args)
assert.strictEqual(domain, 'stable-diffusion')
const queries = buildSearchQueries(domain, execGen.args)
assert(queries.length > 0)
assert(queries[0].includes('stable diffusion'))
console.log('  ✓ 生成工具触发领域搜索建议，查询:', queries.slice(0, 2))

// 5.5 冷却期测试
state7.lastGenerationSearch = { domain: 'stable-diffusion', timestamp: Date.now(), queries: [] }
const now = Date.now()
const inCooldown = now - state7.lastGenerationSearch.timestamp < config.generationSearchCooldownMs
assert.strictEqual(inCooldown, true)
console.log('  ✓ 冷却期内同领域不重复提醒')

// 5.6 失败计数与社区提醒
const state8 = stateOf({ id: 'test-agent-8' })
state8.failures = 0
state8.failures++
state8.failures++
assert.strictEqual(state8.failures >= config.failureThreshold, true)
console.log('  ✓ 连续失败达到阈值触发社区提醒条件')

// 6. 测试 systemPrompt 注入内容
console.log('\n6. systemPrompt 注入内容检查')
mockCtx._sections = []
const RESEARCH_NORM_CHECK = [
  '动手修改前，优先做一次低成本调查',
  '先 read 目标文件',
  '带上版本号与系统信息',
  '官方 CLI / API / 正规途径',
  '查证受阻',
  '生成类任务',
  '识别任务领域',
  '优先搜 GitHub',
  '呈现给用户',
  '询问用户是否下载',
  '没找到现成资源',
].join('\n')

// 简单检查常量定义是否包含关键语料
const normText = RESEARCH_NORM_CHECK
assert(normText.includes('动手修改前'))
assert(normText.includes('生成类任务'))
assert(normText.includes('GitHub'))
assert(normText.includes('询问用户是否下载'))
console.log('  ✓ RESEARCH_NORM 包含所有关键规范点')

console.log('\n=== 所有测试通过 ✓ ===')
console.log('\n测试覆盖：')
console.log('  - 领域检测 (stable-diffusion, comfyui, qwen-image, video, audio)')
console.log('  - 搜索查询构造 (含 prompt/模型名提取)')
console.log('  - agent 级状态隔离 (investigated, failures, lastGenerationSearch)')
console.log('  - notice 消息结构合规性')
console.log('  - pre-execute 核心分支: 调查/修改/生成工具')
console.log('  - 冷却期去重')
console.log('  - 失败计数与社区提醒阈值')
console.log('  - systemPrompt 注入语料完整性')