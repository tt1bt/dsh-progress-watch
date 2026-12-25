// Host-half checks for 进度守望: transcript shaping, prompt assembly and the
// generate round-trip (with a fake llm so no model is called).
import assert from 'node:assert/strict'
import { __testing, apply } from '../index.js'

const { buildTranscript, buildPrompt, buildAskPrompt, ASK_MAX_TOKENS } = __testing

// 1. transcript keeps user/assistant/tool text, drops prompts, reasoning and injections
const history = [
  { role: 'system', content: [{ type: 'text', text: 'TOP SECRET SYSTEM PROMPT' }] },
  { role: 'developer', content: [{ type: 'text', text: 'DEVELOPER PROMPT' }] },
  { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '请修复这个 bug' }] },
  { role: 'user', source: { kind: 'system-reminder' }, content: [{ type: 'text', text: 'INJECTED REMINDER' }] },
  { role: 'assistant', content: [{ type: 'reasoning', text: 'PRIVATE REASONING' }, { type: 'text', text: '我先看一下代码。' }, { type: 'tool-call', name: 'read', arguments: '{"file_path":"src/app.js"}' }] },
  { role: 'tool', isError: true, content: [{ type: 'text', text: 'ENOENT' }] },
  { role: 'assistant', content: [{ type: 'text', text: '已经定位到原因了。' }] },
]
const transcript = buildTranscript(history)
assert.ok(transcript.includes('用户：请修复这个 bug'))
assert.ok(transcript.includes('助手：我先看一下代码。'))
assert.ok(transcript.includes('[调用工具 read] {"file_path":"src/app.js"}'))
assert.ok(transcript.includes('工具结果（失败）：ENOENT'))
assert.ok(transcript.includes('助手：已经定位到原因了。'))
for (const hidden of ['TOP SECRET SYSTEM PROMPT', 'DEVELOPER PROMPT', 'INJECTED REMINDER', 'PRIVATE REASONING']) {
  assert.ok(!transcript.includes(hidden), 'transcript leaked: ' + hidden)
}
assert.equal(buildTranscript([]), '')

// 2. long histories are cut to the newest ~7000 characters, and the latest user ask is kept
const long = []
for (let i = 0; i < 200; i++) {
  long.push({ role: 'assistant', content: [{ type: 'text', text: '助手输出 ' + i + ' ' + 'x'.repeat(300) }] })
}
const cut = buildTranscript(long)
assert.ok(cut.length <= 7000 + 20, 'transcript should stay near the budget, got ' + cut.length)
assert.ok(cut.includes('助手输出 199'), 'newest entry kept')
assert.ok(!cut.includes('助手输出 0 '), 'oldest entry dropped')

const withOldUser = [
  { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '最开始的用户要求' }] },
  ...long,
]
const cut2 = buildTranscript(withOldUser)
assert.ok(cut2.startsWith('用户最近的要求：最开始的用户要求'), 'latest user ask is prepended when the tail is cut')

// 3. prompts carry the transcript + hint, with a dedicated system instruction
const zh = buildPrompt('zh', 'timer', transcript, '正在查看文件 · src/app.js')
assert.ok(zh.system.includes('进度播报员'))
assert.ok(zh.user.includes(transcript))
assert.ok(zh.user.includes('正在查看文件 · src/app.js'))
assert.ok(zh.user.includes('2~3 句'))
const en = buildPrompt('en', 'turnEnd', transcript, 'Reading a file')
assert.ok(en.system.includes('progress reporter'))
assert.ok(en.user.includes(transcript))
assert.ok(en.user.includes('Reading a file'))
assert.ok(en.user.includes('2–3 short sentences'))
const styled = buildPrompt('zh', 'manual', transcript, 'hint', '用轻松一点的语气，每条不超过 20 个字。')
assert.ok(styled.user.includes('用户指定的额外风格要求'))
assert.ok(styled.user.includes('用轻松一点的语气，每条不超过 20 个字。'))
assert.ok(!zh.user.includes('用户指定的额外风格要求'), 'no style block when the prompt is empty')
const styledEn = buildPrompt('en', 'timer', transcript, '', 'Keep it playful.')
assert.ok(styledEn.user.includes('Extra style preferences'))
assert.ok(styledEn.user.includes('Keep it playful.'))

// 4. generate sends only the reporter prompt (no raw history, no tools) and returns plain text
let captured = null
let registered = null
let rpcDeps = null
const agent = {
  model: { current: () => ({ provider: 'fake-provider', model: 'fake-model' }) },
  session: {
    deriveMessages: () => history,
    requestHeader: () => ({ config: { provider: 'fake-provider', model: 'fake-model' } }),
  },
}
const ctx = {
  agents: { get: (id) => (id === 'session-1' ? agent : undefined) },
  llm: {
    async prepareCall(config, signal, configure) {
      const extra = configure ? configure({}, { defaultMaxTokens: 2000 }) : {}
      return {
        config: { maxTokens: 400, ...extra },
        stream(options) {
          captured = options
          if (options.purpose === 'progress-watch-ask') {
            const answer = '先直接回答你的问题：这段代码的作用是给配置加上默认值。\n\n```js\nconst cfg = { ...defaults, ...user }\n```\n\n' + '这里的细节解释'.repeat(120) + '（完）'
            return (async function* () {
              yield { type: 'text-delta', index: 0, text: answer }
              yield { type: 'block-end', index: 0, block: { type: 'text', text: answer } }
              yield { type: 'usage', usage: { inputTokens: 500, outputTokens: 600 } }
              yield { type: 'finish', reason: { kind: 'stop' } }
            })()
          }
          return (async function* () {
            yield { type: 'text-delta', index: 0, text: '模型正在' }
            yield { type: 'text-delta', index: 0, text: '修复 bug，下一步会运行测试。' }
            yield { type: 'block-end', index: 0, block: { type: 'text', text: '模型正在修复 bug，下一步会运行测试。' } }
            yield { type: 'usage', usage: { inputTokens: 120, outputTokens: 18 } }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
    listProviders: () => [],
    listModels: async () => [],
  },
  effect(fn) { return fn() },
  inject(deps, callback) {
    if (deps.includes('connection')) {
      rpcDeps = deps
      callback({ connection: { rpc: { handle(channel, handler) { assert.equal(channel, '/progress-watch'); registered = handler } } } })
    }
  },
}
apply(ctx)
assert.ok(rpcDeps.includes('webServer'), 'rpc registration waits for webServer as well as connection')
assert.ok(registered, 'rpc channel registered')
const response = await registered('generate', {
  sessionId: 'session-1', trigger: 'timer', language: 'zh', model: null,
  hint: '正在修改文件 · index.js · 第 2 轮 · 第 3 步',
  stylePrompt: '语气轻松一点，每条不超过 30 个字',
}, new AbortController().signal, { principal: { kind: 'owner' } })
assert.equal(response.ok, true, JSON.stringify(response))
assert.equal(response.value.text, '模型正在修复 bug，下一步会运行测试。')
assert.equal(response.value.model, 'fake-model')
assert.equal(response.value.usage.outputTokens, 18)
assert.ok(captured, 'model was called')
assert.ok(captured.system.includes('进度播报员'))
assert.equal(captured.messages.length, 1, 'only the reporter user message is sent')
assert.equal(captured.messages[0].role, 'user')
assert.ok(captured.messages[0].content[0].text.includes('请修复这个 bug'))
assert.ok(captured.messages[0].content[0].text.includes('正在修改文件 · index.js'))
assert.ok(captured.messages[0].content[0].text.includes('用户指定的额外风格要求'))
assert.ok(captured.messages[0].content[0].text.includes('语气轻松一点，每条不超过 30 个字'))
assert.equal(captured.tools, undefined, 'no tool definitions')
const wire = JSON.stringify(captured.messages)
assert.ok(!wire.includes('TOP SECRET SYSTEM PROMPT'))
assert.ok(!wire.includes('PRIVATE REASONING'))
assert.ok(!wire.includes('INJECTED REMINDER'))
assert.equal(captured.sessionId, 'session-1')
assert.equal(captured.purpose, 'progress-watch-report')

// 5. non-owner requests are refused
const denied = await registered('generate', { sessionId: 'session-1' }, new AbortController().signal, { principal: { kind: 'guest' } })
assert.equal(denied.ok, false)
assert.equal(denied.error.code, 'progress-watch/forbidden')

// 6. private Q&A (`ask`): separate explainer prompt, longer budget, follow-up history, never calls tools
const ap = buildAskPrompt('zh', '这里为什么要这么改？', transcript, '正在看代码', [
  { question: '第 1 轮问题', answer: '第 1 轮答案' },
  { question: '第 2 轮问题', answer: '第 2 轮答案' },
  { question: '第 3 轮问题', answer: '第 3 轮答案' },
  { question: '第 4 轮问题', answer: '第 4 轮答案' },
  { question: '第 5 轮问题', answer: '第 5 轮答案' },
])
assert.ok(ap.system.includes('讲解者'))
assert.ok(ap.user.includes('这里为什么要这么改？'))
assert.ok(ap.user.includes('第 5 轮问题') && ap.user.includes('第 4 轮问题') && ap.user.includes('第 3 轮问题'))
assert.ok(!ap.user.includes('第 1 轮问题'), 'only the last 3 QA rounds are included')
assert.ok(!ap.user.includes('第 2 轮问题'))
assert.ok(ap.user.includes('200~600 字'))
const apEn = buildAskPrompt('en', 'Why?', transcript, '', [])
assert.ok(apEn.system.includes('explainer') && apEn.user.includes('Why?'))

captured = null
const emptyAsk = await registered('ask', { sessionId: 'session-1', question: '   ' }, new AbortController().signal, { principal: { kind: 'owner' } })
assert.equal(emptyAsk.ok, false)
assert.equal(captured, null, 'empty question must not call the model')

const askRes = await registered('ask', {
  sessionId: 'session-1', question: '为什么用展开运算符合并配置？', language: 'zh', model: null,
  hint: '正在看代码', history: [{ question: '上一个问题是什么', answer: '上一个答案是默认值' }],
}, new AbortController().signal, { principal: { kind: 'owner' } })
assert.equal(askRes.ok, true, JSON.stringify(askRes))
assert.ok(askRes.value.text.length > 600, 'long answers are not cut at the report limit')
assert.ok(askRes.value.text.includes('```js'), 'code blocks preserved')
assert.ok(askRes.value.text.endsWith('（完）'))
assert.equal(askRes.value.question, '为什么用展开运算符合并配置？')
assert.ok(captured, 'ask called the model')
assert.equal(captured.purpose, 'progress-watch-ask')
assert.equal(captured.maxTokens, ASK_MAX_TOKENS)
assert.ok(captured.system.includes('讲解者') && !captured.system.includes('进度播报员'))
assert.equal(captured.messages.length, 1)
const askWire = captured.messages[0].content[0].text
assert.ok(askWire.includes('为什么用展开运算符合并配置？'))
assert.ok(askWire.includes('上一个问题是什么'))
assert.ok(askWire.includes('请修复这个 bug'), 'session transcript included as background')
assert.equal(captured.tools, undefined)
assert.ok(!askWire.includes('TOP SECRET SYSTEM PROMPT'))

const askDenied = await registered('ask', { sessionId: 'session-1', question: 'hi' }, new AbortController().signal, { principal: { kind: 'guest' } })
assert.equal(askDenied.ok, false)

console.log('progress-watch host checks passed')
