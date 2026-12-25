// Pure-logic checks for the client half of 进度守望 (no DOM, no framework).
import fs from 'node:fs'
import assert from 'node:assert/strict'

const code = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
let def
new Function('window', code)({ __ModuleLoader__: { load(d) { def = d } } })
assert.equal(def.id, 'dsh-progress-watch')

const mod = def.factory((name) => {
  if (name === 'react') return { createElement() {}, useReducer() {}, useEffect() {}, useState() {}, useId() {} }
  throw new Error('unexpected require: ' + name)
})
const T = mod.__testing
assert.ok(T && T.analyzeEntries)

let seq = 0
const ev = (type, data, time = 1000 + seq * 100) => ({ type: 'event', event: { type, seq: ++seq, time, data } })

const entries = [
  ev('turn/start', { turn: 1 }, 1000),
  ev('user/message', { role: 'user', content: [{ type: 'text', text: '帮我把这个问题修好' }], source: { kind: 'user' } }, 1100),
  ev('step/start', { turn: 1, step: 1 }, 1200),
  ev('assistant/message', { turn: 1, step: 1, message: { content: [{ type: 'text', text: '我先看一下代码。' }] } }, 1400),
  ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'read', arguments: '{"file_path":"src/app.js"}' }, 1500),
  ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c1', content: [{ type: 'text', text: 'ok' }], isError: false } }, 1700),
  ev('step/end', { turn: 1, step: 1 }, 1800),
  ev('turn/end', { turn: 1, reason: { kind: 'completed' } }, 1900),
]

// 1. event fold
const r1 = T.analyzeEntries(entries, { running: false })
assert.equal(r1.view.status, 'done')
assert.equal(r1.view.turn, 1)
assert.equal(r1.view.step, 1)
assert.equal(r1.view.turnEnd.kind, 'completed')
assert.equal(r1.view.turnEnd.seq, 8)
assert.equal(r1.maxSeq, 8)

// 2. working view describes the pending tool call
const r3 = T.analyzeEntries(entries.slice(0, 5), { running: true })
assert.equal(r3.view.status, 'working')
const a3 = T.describeActivity(r3.view, 'zh')
assert.ok(a3.label.includes('查看文件'), a3.label)
assert.ok(a3.detail.includes('src/app.js'), a3.detail)

// 3. approval/asked wins over running; decided restores it
const asked = [...entries.slice(0, 5), ev('approval/asked', { id: 'a1', toolName: 'bash', reason: '需要写入权限' })]
const r4 = T.analyzeEntries(asked, { running: true })
assert.equal(r4.view.status, 'waiting')
assert.equal(r4.view.pendingApproval.toolName, 'bash')
const r4b = T.analyzeEntries([...asked, ev('approval/decided', { id: 'a1', outcome: 'allowed-once' })], { running: true })
assert.equal(r4b.view.status, 'working')
assert.equal(r4b.view.pendingApproval, null)

// 4. pause never replaces the work status (it is a separate chip)
const pausedSettings = { ...T.normalizeSettings({}), paused: true }
assert.equal(T.describeStatus(r3.view, pausedSettings, 'zh').key, 'working')
assert.equal(T.describeStatus(r4.view, pausedSettings, 'zh').key, 'waiting')
const errEntries = [...entries.slice(0, 7), ev('turn/end', { turn: 1, reason: { kind: 'error', error: { message: 'boom' } } }, 1900)]
const r5 = T.analyzeEntries(errEntries, { running: false })
assert.equal(T.describeStatus(r5.view, pausedSettings, 'zh').key, 'error')
assert.equal(T.describeStatus(r1.view, pausedSettings, 'zh').key, 'done')

// 5. every turn end reason has an explicit, honest mapping
const ends = {
  completed: { key: 'done', label: 'doneLabel' },
  error: { key: 'error', label: 'errorLabel' },
  blocked: { key: 'error', label: 'turnBlockedTitle' },
  interrupted: { key: 'error', label: 'interruptedLabel' },
  aborted: { key: 'idle', label: 'stoppedLabel' },
  'max-tokens': { key: 'idle', label: 'statusMaxTokens' },
}
for (const [kind, want] of Object.entries(ends)) {
  const entry = ev('turn/end', { turn: 1, reason: kind === 'error' ? { kind, error: { message: 'boom' } } : { kind } }, 3000)
  const res = T.analyzeEntries([...entries.slice(0, 7), entry], { running: false })
  assert.equal(T.describeStatus(res.view, T.normalizeSettings({}), 'zh').key, want.key, 'status for ' + kind)
  assert.equal(T.describeActivity(res.view, 'zh').label, T.STR.zh[want.label], 'activity label for ' + kind)
}

// 6. settings normalization (new model-report shape)
const s = T.normalizeSettings({ intervalSeconds: 999, stepEvery: 4, turnEnd: false, autoOpen: 0, paused: 'yes', model: 'p :: m', stylePrompt: '语气轻松' })
assert.deepEqual(s, { intervalSeconds: 60, stepEvery: 5, turnEnd: false, autoOpen: true, paused: false, model: 'p :: m', stylePrompt: '语气轻松', activeTab: 'reports' })
assert.equal(T.normalizeSettings({}).stepEvery, 5)
assert.equal(T.normalizeSettings({}).activeTab, 'reports')
assert.equal(T.normalizeSettings({ activeTab: 'qa' }).activeTab, 'qa')
assert.equal(T.normalizeSettings({ activeTab: 'bogus' }).activeTab, 'reports')
assert.equal(T.normalizeSettings({ stepEvery: 0 }).stepEvery, 0)
assert.equal(T.normalizeSettings({ stepEvery: 10 }).stepEvery, 10)
assert.deepEqual(T.parseModelSetting('deepseek :: deepseek-chat'), { provider: 'deepseek', id: 'deepseek-chat' })
assert.equal(T.parseModelSetting(''), null)
assert.equal(T.normalizeSettings({ stylePrompt: 'x'.repeat(900) }).stylePrompt.length, T.MAX_STYLE_PROMPT)
assert.equal(T.normalizeSettings({ stylePrompt: 123 }).stylePrompt, '')
assert.ok(T.STYLE_PRESETS.zh.length >= 3 && T.STYLE_PRESETS.en.length === T.STYLE_PRESETS.zh.length)

// 6b. relative report age used on feed cards
assert.equal(T.formatAgo(1000, 1500, 'zh'), '刚刚')
assert.equal(T.formatAgo(1000, 29000, 'zh'), '28 秒前')
assert.equal(T.formatAgo(1000, 126000, 'zh'), '2 分钟前')
assert.equal(T.formatAgo(1000, 1000 + 59 * 60 * 1000, 'zh'), '59 分钟前')
assert.equal(T.formatAgo(1000, 1000 + 60 * 60 * 1000, 'zh'), '1 小时前')
assert.equal(T.formatAgo(1000, 1000 + 23 * 3600 * 1000 + 59 * 60 * 1000, 'zh'), '23 小时前')
assert.equal(T.formatAgo(1000, 1000 + 24 * 3600 * 1000, 'zh'), '1 天前')
assert.equal(T.formatAgo(1000, 1000 + 5 * 86400 * 1000, 'zh'), '5 天前')
assert.equal(T.formatAgo(1000, 1000 + 3 * 3600 * 1000, 'en'), '3h ago')
assert.equal(T.formatAgo(1000, 1000 + 2 * 86400 * 1000, 'en'), '2d ago')
assert.equal(T.formatAgo(0, 5000, 'zh'), '—')

// 7. step counting after the last report cut
assert.equal(T.countStepsAfter(entries, -1), 1)
assert.equal(T.countStepsAfter(entries, 6), 1)
assert.equal(T.countStepsAfter(entries, 7), 0)

// 8. dictionary parity and every t() key exists in both dictionaries
assert.deepEqual(Object.keys(T.STR.zh).sort(), Object.keys(T.STR.en).sort())
const used = new Set()
for (const m of code.matchAll(/t\(lang, '([A-Za-z0-9_]+)'/g)) used.add(m[1])
for (const m of code.matchAll(/'([A-Za-z0-9_]+)',\s*\)/g)) { /* noop */ }
for (const k of used) {
  assert.equal(typeof T.STR.zh[k], 'string', 'zh missing key: ' + k)
  assert.equal(typeof T.STR.en[k], 'string', 'en missing key: ' + k)
}

// 9. the template-generated reports are gone; reports must come from the model
assert.equal(typeof mod.__testing.reportFromObservation, 'undefined')
assert.ok(code.includes("conn.rpc.call(CHANNEL, 'generate'"))
assert.ok(code.includes("'generate'"))
assert.ok(code.includes("conn.rpc.call(CHANNEL, 'ask'"))

// 10. Q&A rich-text splitter: plain paragraphs, fenced code blocks and inline code
const rt = T.parseRichText('第一段解释。\n第二行。```js\nconst a = `hi`;\n```中间说明\n```\nplain code\n```')
assert.deepEqual(rt.map(b => b.type), ['text', 'code', 'text', 'code'])
assert.equal(rt[0].text, '第一段解释。\n第二行。')
assert.equal(rt[1].lang, 'js')
assert.equal(rt[1].text, 'const a = `hi`;')
assert.equal(rt[2].text, '中间说明')
assert.equal(rt[3].lang, '')
assert.equal(rt[3].text, 'plain code')
assert.deepEqual(T.parseRichText(''), [])
const inline = T.parseInlineCode('使用 `useState` 保存状态，不要用 `let`。')
assert.deepEqual(inline.map(s => s.type), ['text', 'code', 'text', 'code', 'text'])
const boldInline = T.parseInlineCode('两个条件**必须同时满足**，而 `a ** b` 不拆。')
assert.deepEqual(boldInline.map(s => s.type), ['text', 'bold', 'text', 'code', 'text'])
assert.equal(boldInline[1].text, '必须同时满足')
assert.equal(boldInline[3].text, 'a ** b')

console.log('progress-watch logic checks passed (' + used.size + ' copy keys)')
