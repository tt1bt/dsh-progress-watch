# 进度守望 · 设计说明（v2：模型播报）

## 目标

用户要的不是“把事件套模板”，而是**隔一段时间真的调用当前会话的模型**，让模型自己看一眼上下文，用自然语言告诉用户“现在在做什么”。同时不能太频繁——触发太密会把关键信息淹没。

## 组成

- `index.js`（宿主半）：
  - `export const inject = ['agents', 'llm']`，用 `ctx.inject(['connection'], ...)` 注册 RPC 通道 `/progress-watch`。
  - `generate`：`ctx.agents.get(sessionId)` → 取 `agent.session.deriveMessages()` → `buildTranscript()` 摘出最近约 7000 字的纯文本记录（用户要求、助手文字、工具调用摘要与结果；跳过 system/developer、reasoning 块和非用户来源的注入消息）→ `buildPrompt(lang, trigger, transcript, hint)` 生成独立的 system 指令和一条 user 消息（`hint` 是界面传来的实时状态）→ `ctx.llm.prepareCall({provider, model}, signal, configure)` → `prepared.stream({...prepared.config, provider, model, system, messages, sessionId, purpose: 'progress-watch-report', signal})`。**不发送原始 `deriveMessages()` 数组，不发送工具定义**：播报员只读这段记录，不会把历史里的助手消息当成自己该续写的上下文，也不会输出工具调用标记。
  - 模型路由：设置里固定选了模型就用它；否则 `agent.model.current()`，再退回 `session.requestHeader().config`。
  - 流式收集 text 块（`text-delta` / `block-end`），拒绝任何 tool-call 块；检查 finish（error/aborted 抛错；tool-calls 抛错；max-tokens 有文本则接受）。返回 `{ text, time, provider, model, usage? }`。
  - 并发：同一会话同一时间只允许一个 `generate`；再次请求返回 `{ busy: true }`。
  - `models`：`ctx.llm.listProviders()` + `ctx.llm.listModels(provider)` 汇总，5 分钟缓存，供设置里的模型下拉使用。
  - 仅 owner principal 可调用。
  - 超时 90 秒；插件卸载时 abort 进行中的调用。
  - 不写 session log，不注册工具/系统提示；`purpose` 与主请求区分开，避免被其他插件的“主请求”监听器误认。
- `client.js`（浏览器半）：
  - 实时状态卡：仍然由 `binding.eventSource` 的事件折叠得到（本地、不花 token）：状态、动作、计时、轮次步骤。
  - 播报流：只显示**模型返回的**文本。每条 `{ id, time, text, trigger, model, provider, usage? }` 存在 localStorage（`dsh-progress-watch.v4.reports.<sessionId>`），最多 100 条。v4 前缀同时弃用早期可能含工具调用标记的 v3 记录。每张卡片右上角显示相对生成时刻（`formatAgo(r.time, now, lang)`：刚刚 / N 秒前 / N 分钟前 / N 小时前 / N 天前，阈值分别为 3 秒、60 秒、1 小时、24 小时，随 `now` 每秒更新；状态卡的「上次播报」也用同一函数），该条播报的生成时刻保留在卡片底部小字「生成于 HH:MM:SS」与 `title` 中。
  - 设置（`dsh-progress-watch.v2.settings`）：`{ intervalSeconds, stepEvery, turnEnd, autoOpen, paused, model, stylePrompt }`，`model` 形如 `provider :: modelId`，空串=跟随当前会话；`stylePrompt` 是用户自定义的播报风格提示词（最多 500 字，留空=默认风格），每次 `generate` 随 payload 发给宿主，由 `buildPrompt(..., style)` 作为「额外风格要求」附在请求末尾（只调整语气、措辞或详略，不覆盖「只读记录、不调用工具、不继续任务」等规则）。设置面板提供多行输入框、字数计数、「简洁 / 详细 / 轻松」三个预设一键填入与「清空」按钮，改动即时写入 localStorage 并在下一次播报生效。
  - 调度（watcher.tick，每秒）：
    - 若 `!paused && !inflight && now >= nextAttemptAt`：
      - 有 `pendingTrigger`（turnEnd）→ 生成；
      - 否则 `view.running && now - lastReportAt >= intervalSeconds*1000 && (stepEvery===0 || stepsSinceReport>=stepEvery)` → 以 `timer` 触发。
    - `stepsSinceReport` = 事件窗口里 `step/end` 且 `seq > lastReportSeq` 的条数。
    - `turnEnd`：`analyze()` 发现新的 `turnEnd.seq > lastSeenSeq`，且 settings.turnEnd、未暂停、距上次 ≥ 15 秒时置 `pendingTrigger='turnEnd'`。
    - 成功后 `lastReportAt = report.time`、`lastReportSeq = 开始生成时的 maxSeq`（生成期间新完成的步骤算下一条）；失败后 `nextAttemptAt = now + 30s` 并显示错误提示。
    - 手动「让模型汇报」：不受暂停/门槛影响，直接 `startGenerate('manual')`。
  - 标签切换（`settings.activeTab`）：Hero 状态卡下方固定一排「进度播报 / 私下提问」标签（`role="tablist"`），互斥切换原播报流和 `QaSection`；选择存入 `settings.activeTab`（默认 `'reports'`），刷新后保持上次标签。在「私下提问」标签收到新播报时只亮「进度播报」标签的小圆点（`hasNew`），不自动切换。选中样式用品牌色浅底 + 文字 + 内描边，避免半透明主题下选中态对比不足。
  - 私下提问（`askQuestion` + `QaSection`）：输入框固定在标签面板**顶部**（切过去立刻可见可打字，无需滚到底；普通流式布局，不用 `position: sticky` 避免半透明主题透字重叠），Enter 发送（兼容中文输入法 `isComposing` 不触发发送）、Shift+Enter 换行；问答卡片倒序显示在输入框下方，最新一条紧贴输入框，底部不再重复标题头。问答存在独立 localStorage 键 `dsh-progress-watch.v1.qa.<sessionId>`（最多 30 条），**不修改 `lastReportAt` / `lastReportSeq`**，不影响自动播报调度，也不受「暂停自动播报」限制。并发锁 `askController` 与播报 `inflight` 独立；请求带最近 3 轮问答记录作追问上下文、当前精简工作记录（12000 字预算）与实时状态 hint。宿主 `ask` 用独立的讲解者 system 提示（`purpose: 'progress-watch-ask'`、`maxTokens` 1800、最长文本 4000 字、超时 120 秒），允许 Markdown 代码块、列表与加粗，前端用 `parseRichText` / `parseInlineCode` 纯函数渲染成 `<pre>` / `<code>` / `<strong>`（纯 React 文本节点，无 HTML 注入风险）。
  - 自动打开、标题栏按钮、引导页、设置面板、无障碍等沿用 v1。

## 为什么是“时间 + 步数”双门槛

用户反馈 v1 的“每步一条 + 60 秒心跳”太频繁。改成：**到时间还不够，还要累计够 N 步**（默认 60 秒 + 5 步）。这跟 dsh-progress-check 的默认节奏一致：既保证信息是“有实质新进展”的，又不会因为几步就刷一条。想只看时间，可把步数门槛设为「关闭」。

## 成本

每次模型播报都会重新发送当前会话的精简文字记录（约 7000 字以内）+ 指令，用当前模型或用户指定的模型计费，属于额外 token 消耗。这是需求本身决定的；设置里明确提示。

## 已知边界

- 只在页面打开、会话被主区域保留时更新；不后台汇报。
- 模型调用失败只显示错误行，不伪造内容。
- `purpose` 是自定义字符串，运行时不做类型校验。
- 深色主题、英文界面未在运行中实测。
