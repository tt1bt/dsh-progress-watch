/**
 * 进度守望 (dsh-progress-watch) — client half.
 *
 * A calm right-sidebar watchtower for the current DSH session.
 * - The hero card is a live, event-derived view of what the agent is doing.
 * - The feed is written by the current model itself: the client asks the host
 *   half to perform one tool-free LLM call with the session's current model
 *   and context (via the /progress-watch RPC channel), then stores and shows
 *   the returned plain-text report. No template-generated reports.
 */
window.__ModuleLoader__.load({
  id: 'dsh-progress-watch',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const PLUGIN_ID = 'dsh-progress-watch'
    const KIND = 'progress-watch'
    const CHANNEL = '/progress-watch'
    const SETTINGS_KEY = 'dsh-progress-watch.v2.settings'
    const REPORT_KEY_PREFIX = 'dsh-progress-watch.v4.reports.'
    const MAX_REPORTS = 100
    const QA_KEY_PREFIX = 'dsh-progress-watch.v1.qa.'
    const MAX_QA = 30
    const MAX_QUESTION_INPUT = 2000
    const TURN_END_MIN_GAP_MS = 15000
    const RETRY_BACKOFF_MS = 30000
    const DEFAULT_SETTINGS = { intervalSeconds: 60, stepEvery: 5, turnEnd: true, autoOpen: true, paused: false, model: '', stylePrompt: '', activeTab: 'reports' }
    const INTERVAL_CHOICES = [30, 60, 120, 300]
    const STEP_CHOICES = [0, 3, 5, 10]
    const MAX_STYLE_PROMPT = 500
    const STYLE_PRESETS = {
      zh: [
        { label: '简洁', text: '尽量简短：一句话说清现在在做什么，最多 30 个字。' },
        { label: '详细', text: '说得具体一些：补充刚完成了什么、接下来要做什么，可以写 3~4 句。' },
        { label: '轻松', text: '语气轻松活泼一点，像朋友报平安那样，可以带一点俏皮的比喻，但别夸张。' },
      ],
      en: [
        { label: 'Short', text: 'Keep it very short: one sentence on what is happening now, at most 20 words.' },
        { label: 'Detailed', text: 'Be a bit more detailed: say what was just finished and what comes next, in 3–4 sentences.' },
        { label: 'Playful', text: 'Use a light, playful tone, like a friend checking in, with a small touch of humour — not over the top.' },
      ],
    }

    // ------------------------------------------------------------------ copy

    const STR = {
      zh: {
        title: '进度守望',
        guideDesc: '模型定时汇报 · 实时状态 · 安心守望',
        statusWorking: '正在工作',
        statusWaiting: '等你确认',
        statusDone: '这一轮做完了',
        statusError: '遇到问题',
        statusIdle: '安静待命',
        pausedChip: '自动汇报已暂停',
        resumeReports: '继续汇报',
        liveBadge: '实时',
        workingHint: '它正在忙，你可以放心去做别的',
        waitingHint: '有一个动作停在这里，等你点头',
        doneHint: '可以回来看看结果了',
        errorHint: '这一轮没能走完，看看发生了什么',
        idleHint: '还没有开始新的工作',
        pausedHint: '自动汇报已暂停，实时状态仍然更新',
        now: '现在在做什么',
        elapsed: '已持续',
        lastTurnTook: '本轮用时',
        turnLabel: '轮次',
        stepLabel: '步骤',
        lastReport: '上次播报',
        turnN: '第 {n} 轮',
        stepN: '第 {n} 步',
        noValue: '—',
        justNow: '刚刚',
        secondsAgo: '{n} 秒前',
        minutesAgo: '{n} 分钟前',
        hoursAgo: '{n} 小时前',
        daysAgo: '{n} 天前',
        feed: '进度播报',
        recordNow: '让模型汇报',
        recordNowHint: '现在调用模型，告诉我它在做什么',
        settingsHint: '播报设置',
        closeSettings: '收起设置',
        intervalTitle: '汇报间隔',
        intervalHint: '至少隔这么久，且累计够下面的步数，才请模型汇报一次',
        everySeconds: '每 {n} 秒',
        everyMinute: '每 {n} 分钟',
        stepTitle: '累计步数门槛',
        stepHint: '每完成这么多步才值得汇报一次；「关闭」就只按时间',
        stepOff: '关闭',
        stepEveryN: '每 {n} 步',
        modelTitle: '汇报模型',
        modelHint: '默认跟随当前会话的模型；每次汇报会携带当前上下文并消耗额外 token',
        modelFollow: '跟随当前会话',
        modelLoading: '正在读取模型列表…',
        modelLoadFailed: '读取模型列表失败，仍可跟随当前会话',
        styleTitle: '播报风格提示词',
        styleHint: '附加到每次播报的提示词里，只影响语气、措辞或详略；留空使用默认风格',
        stylePlaceholder: '例如：语气轻松一点，每条不超过 40 个字，先说结论再补一句原因。',
        styleClear: '清空',
        styleCount: '{n} / {max} 字',
        turnEndToggle: '一轮结束时汇报',
        turnEndHint: '如果刚刚才汇报过，会跳过这一次',
        autoOpenToggle: '开始工作时自动打开守望',
        autoOpenHint: '只在右侧栏收起时自动展开',
        pauseToggle: '暂停自动汇报',
        pauseHint: '仍会实时显示状态，只是不再自动调用模型',
        emptyTitle: '还没有播报',
        emptyDesc: '等它工作一会儿，模型会告诉你它在做什么。',
        emptyWorkingTitle: '正在准备第一次汇报',
        emptyWorkingDesc: '满足间隔和步数门槛后，会请模型来说一说。',
        reportKind: '模型播报',
        triggerTimer: '定时',
        triggerStep: '小步',
        triggerTurnEnd: '完成',
        triggerManual: '此刻',
        generating: '模型正在组织语言…',
        generatingHint: '正在读取当前上下文',
        reportFailed: '这次没播报出来：{message}',
        reportTokens: '输出 {n} tokens',
        reportMadeAt: '生成于 {time}',
        newReportsHint: '有新播报',
        qaTitle: '私下提问',
        qaDesc: '只在这里解释给你听，不会发到左边的对话里，也不会打扰它干活',
        qaEmpty: '有什么看不懂的地方？在下面问一句，它会结合当前工作记录详细讲给你听。',
        qaPlaceholder: '例如：刚才那个报错是什么意思？为什么要改这个文件？',
        qaSend: '提问',
        qaYou: '你问',
        qaAsking: '正在结合当前工作记录组织解释…',
        qaAskFailed: '这次没问成：{message}',
        qaBusy: '上一条提问还在回答中，请稍等片刻',
        qaKeyHint: 'Enter 发送 · Shift+Enter 换行 · 支持接着追问',
        qaPrivateTag: '问答',
        thinking: '正在思考…',
        understanding: '正在理解你的要求…',
        organizing: '正在整理思路…',
        readingResult: '正在看工具返回的结果…',
        nextStep: '正在进入下一步…',
        workingDefault: '正在工作…',
        idleLabel: '安静待命',
        idleDetail: '还没有开始工作',
        doneLabel: '这一轮做完了',
        doneDetail: '等你下一步指示',
        errorLabel: '遇到问题',
        turnErrorFallback: '这一轮以错误结束，打开对话看看详情。',
        turnBlockedTitle: '这一轮被挡住了',
        stoppedLabel: '已停止',
        stoppedDetail: '这一轮被中止了',
        statusMaxTokens: '到达长度上限',
        maxTokensHint: '可以让它接着往下做',
        statusBlocked: '被挡住了',
        blockedHint: '这一轮没有继续，看看发生了什么',
        interruptedLabel: '这一轮被中断了',
        interruptedDetail: '这一轮没有正常收尾',
        waitingLabel: '需要你确认',
        activityWaiting: '需要你确认',
        parallelCalls: '并行 {n} 项 · ',
        doingTool: '正在{tool}',
        toolOther: '工具',
        toolNames: {
          bash: '运行命令', pwsh: '运行命令', win_bash: '运行命令', shell: '运行命令',
          read: '查看文件', read_image: '查看图片', write: '写入文件', edit: '修改文件',
          apply_patch: '修改文件', grep: '搜索内容', glob: '查找文件',
          web_search: '搜索网页', web_fetch: '阅读网页',
          subagent: '委派子任务', subagent_fork: '委派子任务', skill: '加载技能',
          browser_navigate: '浏览网页', browser_snapshot: '查看网页', browser_click: '操作网页',
          browser_type: '填写网页', browser_screenshot: '网页截图', browser_evaluate: '检查网页',
          browser_tabs: '查看标签页', browser_wait: '等待网页', browser_scroll: '滚动网页',
          cua_run_code: '操作电脑', browser_find: '查找网页内容',
          todo_write: '更新计划', task_board_list: '查看任务板', task_board_create: '添加任务',
          task_board_update: '更新任务', task_board_get: '查看任务',
          create_goal: '设定目标', update_goal: '更新目标', get_goal: '查看目标',
          present: '交付文件', schedule_create: '设置提醒', schedule_list: '查看提醒',
          schedule_edit: '调整提醒', schedule_view: '查看提醒',
          ask_user_question: '向你提问', workflow: '运行工作流',
          job_output: '查看后台任务', job_list: '查看后台任务', job_kill: '结束后台任务',
          web_search_engine: '搜索网页',
        },
        argKeys: ['command', 'cmd', 'file_path', 'filePath', 'path', 'pattern', 'query', 'description', 'title', 'prompt', 'name', 'url', 'text', 'skill', 'id'],
      },
      en: {
        title: 'Progress watch',
        guideDesc: 'Model-written check-ins · live status · calm watching',
        statusWorking: 'Working',
        statusWaiting: 'Needs your OK',
        statusDone: 'This turn is done',
        statusError: 'Hit a problem',
        statusIdle: 'Quiet for now',
        pausedChip: 'Auto reports paused',
        resumeReports: 'Resume reports',
        liveBadge: 'LIVE',
        workingHint: 'It is busy — feel free to look away',
        waitingHint: 'Something is paused here, waiting for you',
        doneHint: 'You can come back and see the result',
        errorHint: 'This turn did not finish — see what happened',
        idleHint: 'No new work has started yet',
        pausedHint: 'Auto reports are paused; the live status still updates',
        now: 'What it is doing now',
        elapsed: 'Elapsed',
        lastTurnTook: 'Last turn',
        turnLabel: 'Turn',
        stepLabel: 'Step',
        lastReport: 'Last report',
        turnN: 'Turn {n}',
        stepN: 'Step {n}',
        noValue: '—',
        justNow: 'just now',
        secondsAgo: '{n}s ago',
        minutesAgo: '{n}m ago',
        hoursAgo: '{n}h ago',
        daysAgo: '{n}d ago',
        feed: 'Progress feed',
        recordNow: 'Ask the model',
        recordNowHint: 'Call the model now and ask what it is doing',
        settingsHint: 'Report settings',
        closeSettings: 'Hide settings',
        intervalTitle: 'Report interval',
        intervalHint: 'Wait at least this long, and enough steps below, before asking the model',
        everySeconds: 'Every {n}s',
        everyMinute: 'Every {n} min',
        stepTitle: 'Step threshold',
        stepHint: 'Only report after this many steps; "Off" means time only',
        stepOff: 'Off',
        stepEveryN: 'Every {n} steps',
        modelTitle: 'Reporting model',
        modelHint: 'Defaults to the current session model; each report sends the current context and costs extra tokens',
        modelFollow: 'Follow this session',
        modelLoading: 'Loading models…',
        modelLoadFailed: 'Could not load models; following the session still works',
        styleTitle: 'Report style prompt',
        styleHint: 'Added to every report prompt; only changes tone, wording or level of detail. Leave empty for the default style',
        stylePlaceholder: 'e.g. Keep it light: under 30 words, lead with the conclusion.',
        styleClear: 'Clear',
        styleCount: '{n} / {max}',
        turnEndToggle: 'Report when a turn ends',
        turnEndHint: 'Skipped when a report was just written',
        autoOpenToggle: 'Open watch when work starts',
        autoOpenHint: 'Only opens the right sidebar when it is collapsed',
        pauseToggle: 'Pause automatic reports',
        pauseHint: 'Status stays live; the model is no longer called automatically',
        emptyTitle: 'No reports yet',
        emptyDesc: 'Once it has worked for a while, the model will tell you what it is doing.',
        emptyWorkingTitle: 'Preparing the first report',
        emptyWorkingDesc: 'Once the interval and step threshold are met, the model will speak.',
        reportKind: 'Model report',
        triggerTimer: 'Timed',
        triggerStep: 'Milestone',
        triggerTurnEnd: 'Done',
        triggerManual: 'Now',
        generating: 'The model is finding the words…',
        generatingHint: 'Reading the current context',
        reportFailed: 'This report failed: {message}',
        reportTokens: '{n} output tokens',
        reportMadeAt: 'Written at {time}',
        newReportsHint: 'New reports',
        qaTitle: 'Private Q&A',
        qaDesc: 'Answers stay here — never posted to the chat on the left, never interrupting the agent',
        qaEmpty: 'Not sure about something? Ask below and get a fuller explanation grounded in the current work.',
        qaPlaceholder: 'e.g. What does that error mean? Why did it edit that file?',
        qaSend: 'Ask',
        qaYou: 'You asked',
        qaAsking: 'Putting together an explanation…',
        qaAskFailed: 'Question failed: {message}',
        qaBusy: 'Still answering your previous question — one moment',
        qaKeyHint: 'Enter to send · Shift+Enter for newline · follow-ups welcome',
        qaPrivateTag: 'Q&A',
        thinking: 'Thinking…',
        understanding: 'Reading your request…',
        organizing: 'Putting thoughts together…',
        readingResult: 'Looking at the tool result…',
        nextStep: 'Moving to the next step…',
        workingDefault: 'Working…',
        idleLabel: 'Quiet for now',
        idleDetail: 'No work has started yet',
        doneLabel: 'This turn is done',
        doneDetail: 'Waiting for your next instruction',
        errorLabel: 'Hit a problem',
        turnErrorFallback: 'This turn ended with an error — open the chat for details.',
        turnBlockedTitle: 'Turn was blocked',
        stoppedLabel: 'Stopped',
        stoppedDetail: 'This turn was stopped',
        statusMaxTokens: 'Reached the length limit',
        maxTokensHint: 'You can ask it to continue',
        statusBlocked: 'Turn was blocked',
        blockedHint: 'This turn did not continue — see what happened',
        interruptedLabel: 'Turn was interrupted',
        interruptedDetail: 'This turn did not finish cleanly',
        waitingLabel: 'Needs your OK',
        activityWaiting: 'Needs your OK',
        parallelCalls: '{n} in parallel · ',
        doingTool: '{tool}',
        toolOther: 'tool',
        toolNames: {
          bash: 'Running a command', pwsh: 'Running a command', win_bash: 'Running a command', shell: 'Running a command',
          read: 'Reading a file', read_image: 'Viewing an image', write: 'Writing a file', edit: 'Editing a file',
          apply_patch: 'Patching files', grep: 'Searching text', glob: 'Finding files',
          web_search: 'Searching the web', web_fetch: 'Reading a web page',
          subagent: 'Delegating a subtask', subagent_fork: 'Delegating a subtask', skill: 'Loading a skill',
          browser_navigate: 'Browsing the web', browser_snapshot: 'Inspecting a page', browser_click: 'Clicking a page',
          browser_type: 'Filling a page', browser_screenshot: 'Capturing a page', browser_evaluate: 'Inspecting a page',
          browser_tabs: 'Checking browser tabs', browser_wait: 'Waiting for a page', browser_scroll: 'Scrolling a page',
          cua_run_code: 'Using the computer', browser_find: 'Searching a page',
          todo_write: 'Updating the plan', task_board_list: 'Checking the task board', task_board_create: 'Adding a task',
          task_board_update: 'Updating a task', task_board_get: 'Viewing a task',
          create_goal: 'Setting a goal', update_goal: 'Updating a goal', get_goal: 'Reading a goal',
          present: 'Presenting files', schedule_create: 'Scheduling a reminder', schedule_list: 'Checking reminders',
          schedule_edit: 'Editing a reminder', schedule_view: 'Viewing a reminder',
          ask_user_question: 'Asking you', workflow: 'Running a workflow',
          job_output: 'Checking a background job', job_list: 'Checking background jobs', job_kill: 'Stopping a background job',
          web_search_engine: 'Searching the web',
        },
        argKeys: ['command', 'cmd', 'file_path', 'filePath', 'path', 'pattern', 'query', 'description', 'title', 'prompt', 'name', 'url', 'text', 'skill', 'id'],
      },
    }

    function t(lang, key, params) {
      const L = STR[lang] || STR.en
      let s = L[key]
      if (typeof s !== 'string') s = STR.en[key]
      if (typeof s !== 'string') return key
      if (!params) return s
      return s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m))
    }

    function langOf(locale) {
      const active = locale && locale.active ? String(locale.active).toLowerCase() : 'zh'
      return active.indexOf('zh') === 0 ? 'zh' : 'en'
    }

    function toolLabel(name, lang) {
      const L = STR[lang] || STR.en
      const map = L.toolNames || {}
      return map[name] || name || t(lang, 'toolOther')
    }

    // --------------------------------------------------------------- helpers

    function pad2(n) { return n < 10 ? '0' + n : '' + n }

    function truncate(s, n) {
      const text = String(s == null ? '' : s).replace(/\s+/g, ' ').trim()
      return text.length > n ? text.slice(0, Math.max(1, n - 1)).trimEnd() + '…' : text
    }

    function formatClock(ts) {
      const d = new Date(ts)
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds())
    }

    function formatElapsed(ms) {
      const s = Math.max(0, Math.floor((ms || 0) / 1000))
      const m = Math.floor(s / 60)
      const hh = Math.floor(m / 60)
      if (hh > 0) return hh + ':' + pad2(m % 60) + ':' + pad2(s % 60)
      return pad2(m) + ':' + pad2(s % 60)
    }

    function formatAgo(ts, now, lang) {
      if (!ts) return t(lang, 'noValue')
      const s = Math.max(0, Math.floor((now - ts) / 1000))
      if (s < 3) return t(lang, 'justNow')
      if (s < 60) return t(lang, 'secondsAgo', { n: s })
      if (s < 3600) return t(lang, 'minutesAgo', { n: Math.floor(s / 60) })
      if (s < 86400) return t(lang, 'hoursAgo', { n: Math.floor(s / 3600) })
      return t(lang, 'daysAgo', { n: Math.floor(s / 86400) })
    }

    // Split a model answer into plain-text segments and fenced code blocks.
    function parseRichText(raw) {
      const parts = String(raw == null ? '' : raw).replace(/\r/g, '').split('```')
      const out = []
      for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 0) {
          if (parts[i].trim()) out.push({ type: 'text', text: parts[i].trim() })
        } else {
          let body = parts[i]
          let lang = ''
          const nl = body.indexOf('\n')
          const first = (nl >= 0 ? body.slice(0, nl) : body).trim()
          if (nl >= 0 && first === '') {
            body = body.slice(1)
          } else if (nl >= 0 && /^[A-Za-z0-9_+-]{1,24}$/.test(first)) {
            lang = first
            body = body.slice(nl + 1)
          }
          body = body.replace(/\n+$/, '')
          if (body.trim()) out.push({ type: 'code', text: body, lang })
        }
      }
      return out
    }

    function parseInlineCode(text) {
      const codeParts = String(text || '').split(/`([^`\n]+)`/)
      const out = []
      for (let i = 0; i < codeParts.length; i++) {
        if (!codeParts[i]) continue
        if (i % 2 === 1) { out.push({ type: 'code', text: codeParts[i] }); continue }
        const boldParts = codeParts[i].split(/\*\*([^*\n]+)\*\*/)
        for (let j = 0; j < boldParts.length; j++) {
          if (!boldParts[j]) continue
          out.push({ type: j % 2 === 1 ? 'bold' : 'text', text: boldParts[j] })
        }
      }
      return out
    }

    function textOf(content) {
      if (!Array.isArray(content)) return ''
      let out = ''
      for (const b of content) {
        if (b && b.type === 'text' && typeof b.text === 'string') {
          out += (out ? ' ' : '') + b.text
        }
      }
      return out.replace(/\s+/g, ' ').trim()
    }

    function summarizeArgs(name, raw) {
      if (typeof raw !== 'string') return ''
      let a
      try { a = JSON.parse(raw) } catch { return truncate(raw, 70) }
      if (!a || typeof a !== 'object') return truncate(String(a), 70)
      const keys = STR.en.argKeys
      for (const k of keys) {
        if (typeof a[k] === 'string' && a[k].trim()) return truncate(a[k], 78)
      }
      if (typeof a.input === 'string') {
        const m = a.input.match(/\*\*\* (?:Add|Update|Delete) File: (.+)/)
        if (m) return truncate(m[1], 78)
        return truncate(a.input, 70)
      }
      if (Array.isArray(a.edits)) {
        const paths = a.edits.map(e => e && e.path).filter(Boolean)
        if (paths.length) return truncate(paths.join(', '), 70)
      }
      return ''
    }

    function readJSON(key, fallback) {
      try {
        const raw = window.localStorage.getItem(key)
        if (!raw) return fallback
        const v = JSON.parse(raw)
        return v == null ? fallback : v
      } catch (e) { return fallback }
    }

    function writeJSON(key, value) {
      try { window.localStorage.setItem(key, JSON.stringify(value)) } catch (e) { /* storage may be full or disabled */ }
    }

    function normalizeSettings(raw) {
      const r = raw && typeof raw === 'object' ? raw : {}
      const interval = Number(r.intervalSeconds)
      const stepEvery = Number(r.stepEvery)
      return {
        intervalSeconds: INTERVAL_CHOICES.indexOf(interval) >= 0 ? interval : DEFAULT_SETTINGS.intervalSeconds,
        stepEvery: STEP_CHOICES.indexOf(stepEvery) >= 0 ? stepEvery : DEFAULT_SETTINGS.stepEvery,
        turnEnd: r.turnEnd !== false,
        autoOpen: r.autoOpen !== false,
        paused: r.paused === true,
        model: typeof r.model === 'string' ? r.model : '',
        stylePrompt: typeof r.stylePrompt === 'string' ? r.stylePrompt.slice(0, MAX_STYLE_PROMPT) : '',
        activeTab: r.activeTab === 'qa' ? 'qa' : 'reports',
      }
    }

    function parseModelSetting(value) {
      if (!value || typeof value !== 'string') return null
      const i = value.indexOf(' :: ')
      if (i < 0) return null
      return { provider: value.slice(0, i), id: value.slice(i + 4) }
    }

    // ---------------------------------------------------------- observable

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot() { return value },
        subscribe(fn) {
          listeners.add(fn)
          return () => { listeners.delete(fn) }
        },
        set(next) {
          value = next
          for (const fn of Array.from(listeners)) {
            try { fn() } catch (e) { /* a stale listener must not break the engine */ }
          }
        },
      }
    }

    function useStore(store) {
      const [, force] = React.useReducer(x => x + 1, 0)
      useEffect(() => store.subscribe(force), [store])
      return store.getSnapshot()
    }

    // ---------------------------------------------------------- event fold

    /** Fold a contiguous session event window into a live, language-neutral view. */
    function analyzeEntries(entries, opts) {
      const o = opts || {}
      const running = !!o.running

      let turn = 0
      let step = 0
      let turnStartTime = null
      let stepStartTime = null
      let lastAssistantText = ''
      let lastUserText = ''
      let pendingCalls = []
      let pendingApprovals = []
      let lastEventType = ''
      let lastEventTime = null
      let turnEnd = null
      let currentTools = []
      let currentText = ''
      let lastStepSummary = null
      let maxSeq = -1

      for (const entry of entries || []) {
        if (!entry || entry.type !== 'event' || !entry.event) continue
        const ev = entry.event
        const d = ev.data || {}
        if (typeof ev.seq === 'number' && ev.seq > maxSeq) maxSeq = ev.seq
        lastEventType = ev.type
        lastEventTime = ev.time

        if (ev.type === 'turn/start') {
          turn = typeof d.turn === 'number' ? d.turn : turn + 1
          turnStartTime = ev.time
          turnEnd = null
          step = 0
          stepStartTime = null
          pendingCalls = []
          pendingApprovals = []
          currentTools = []
          currentText = ''
          lastAssistantText = ''
        } else if (ev.type === 'user/message') {
          const src = d.source || {}
          if (src.kind === 'user') {
            const text = textOf(d.content)
            if (text) lastUserText = text
          }
        } else if (ev.type === 'step/start') {
          step = typeof d.step === 'number' ? d.step : step + 1
          stepStartTime = ev.time
          currentTools = []
          currentText = ''
        } else if (ev.type === 'assistant/message') {
          const text = textOf(d.message && d.message.content)
          if (text) {
            lastAssistantText = text
            currentText = text
          }
        } else if (ev.type === 'tool/call') {
          pendingCalls.push({ callId: d.callId, name: d.name, args: d.arguments, time: ev.time })
          currentTools.push({ name: d.name, args: d.arguments })
        } else if (ev.type === 'tool/result') {
          const cid = d.message && d.message.toolCallId
          pendingCalls = pendingCalls.filter(c => c.callId !== cid)
        } else if (ev.type === 'approval/asked') {
          pendingApprovals.push({ id: d.id, toolName: d.toolName, reason: d.reason, time: ev.time })
        } else if (ev.type === 'approval/decided') {
          pendingApprovals = pendingApprovals.filter(a => a.id !== d.id)
        } else if (ev.type === 'step/end') {
          const durationMs = stepStartTime ? Math.max(0, ev.time - stepStartTime) : 0
          lastStepSummary = { turn, step, durationMs, tools: currentTools.slice(), text: currentText }
        } else if (ev.type === 'turn/end') {
          const reason = d.reason || { kind: 'completed' }
          turnEnd = {
            kind: reason.kind || 'completed',
            message: (reason.error && (reason.error.message || reason.error.code)) || '',
            time: ev.time,
            seq: ev.seq,
          }
          pendingCalls = []
          pendingApprovals = []
        }
      }

      const pendingApproval = pendingApprovals.length ? pendingApprovals[pendingApprovals.length - 1] : null
      let status = 'idle'
      if (pendingApproval) status = 'waiting'
      else if (running) status = 'working'
      else if (turnEnd) {
        if (turnEnd.kind === 'error') status = 'error'
        else if (turnEnd.kind === 'completed') status = 'done'
        else status = 'idle'
      }

      const view = {
        running,
        status,
        turn,
        step,
        turnStartTime,
        stepStartTime,
        lastEventType,
        lastEventTime,
        lastAssistantText,
        lastUserText,
        turnEnd,
        pendingApproval,
        pendingCalls,
        lastStepSummary,
      }

      return { view, maxSeq }
    }

    function describeActivity(view, lang) {
      if (view.pendingApproval) {
        return {
          icon: 'shield',
          label: t(lang, 'activityWaiting'),
          detail: truncate(view.pendingApproval.reason || toolLabel(view.pendingApproval.toolName, lang), 110),
        }
      }
      if (view.running) {
        const calls = view.pendingCalls || []
        if (calls.length > 0) {
          const c = calls[calls.length - 1]
          const prefix = calls.length > 1 ? t(lang, 'parallelCalls', { n: calls.length }) : ''
          return {
            icon: 'tool',
            label: prefix + t(lang, 'doingTool', { tool: toolLabel(c.name, lang) }),
            detail: summarizeArgs(c.name, c.args) || truncate(view.lastAssistantText, 100),
          }
        }
        const type = view.lastEventType
        if (type === 'step/start' || type === 'turn/start') return { icon: 'think', label: t(lang, 'thinking'), detail: truncate(view.lastAssistantText, 100) }
        if (type === 'user/message') return { icon: 'think', label: t(lang, 'understanding'), detail: truncate(view.lastUserText, 100) }
        if (type === 'assistant/message') return { icon: 'think', label: t(lang, 'organizing'), detail: truncate(view.lastAssistantText, 100) }
        if (type === 'tool/result') return { icon: 'think', label: t(lang, 'readingResult'), detail: truncate(view.lastAssistantText, 100) }
        if (type === 'step/end') return { icon: 'think', label: t(lang, 'nextStep'), detail: '' }
        return { icon: 'pulse', label: t(lang, 'workingDefault'), detail: truncate(view.lastAssistantText, 100) }
      }
      if (view.turnEnd) {
        const reason = view.turnEnd.kind
        if (reason === 'error') return { icon: 'alert', label: t(lang, 'errorLabel'), detail: truncate(view.turnEnd.message || t(lang, 'turnErrorFallback'), 120) }
        if (reason === 'aborted') return { icon: 'stop', label: t(lang, 'stoppedLabel'), detail: t(lang, 'stoppedDetail') }
        if (reason === 'max-tokens') return { icon: 'alert', label: t(lang, 'statusMaxTokens'), detail: t(lang, 'maxTokensHint') }
        if (reason === 'blocked') return { icon: 'alert', label: t(lang, 'turnBlockedTitle'), detail: truncate(view.turnEnd.message || t(lang, 'blockedHint'), 120) }
        if (reason === 'interrupted') return { icon: 'alert', label: t(lang, 'interruptedLabel'), detail: t(lang, 'interruptedDetail') }
        return { icon: 'check', label: t(lang, 'doneLabel'), detail: t(lang, 'doneDetail') }
      }
      return { icon: 'moon', label: t(lang, 'idleLabel'), detail: t(lang, 'idleDetail') }
    }

    function describeStatus(view, settings, lang) {
      // Work status is always the primary truth. `settings.paused` only pauses
      // automatic reports; it is rendered as a secondary chip, never as the status.
      if (view.pendingApproval) return { key: 'waiting', label: t(lang, 'statusWaiting'), hint: t(lang, 'waitingHint') }
      if (view.running) return { key: 'working', label: t(lang, 'statusWorking'), hint: t(lang, 'workingHint') }
      if (view.turnEnd) {
        const kind = view.turnEnd.kind
        if (kind === 'error' || kind === 'blocked' || kind === 'interrupted') {
          return {
            key: 'error',
            label: kind === 'blocked' ? t(lang, 'statusBlocked') : (kind === 'interrupted' ? t(lang, 'interruptedLabel') : t(lang, 'statusError')),
            hint: kind === 'blocked' ? t(lang, 'blockedHint') : t(lang, 'errorHint'),
          }
        }
        if (kind === 'max-tokens') return { key: 'idle', label: t(lang, 'statusMaxTokens'), hint: t(lang, 'maxTokensHint') }
        if (kind === 'aborted') return { key: 'idle', label: t(lang, 'stoppedLabel'), hint: t(lang, 'stoppedDetail') }
        return { key: 'done', label: t(lang, 'statusDone'), hint: t(lang, 'doneHint') }
      }
      return { key: 'idle', label: t(lang, 'statusIdle'), hint: t(lang, 'idleHint') }
    }

    // ------------------------------------------------------------ watcher

    function countStepsAfter(entries, seq) {
      let n = 0
      for (const entry of entries || []) {
        if (entry && entry.type === 'event' && entry.event && entry.event.type === 'step/end' && entry.event.seq > seq) n += 1
      }
      return n
    }

    function createWatcher(ctx, sessionId, hub) {
      const saved = readJSON(REPORT_KEY_PREFIX + sessionId, null) || {}
      let reports = Array.isArray(saved.reports)
        ? saved.reports.filter(r => r && typeof r.id === 'string' && typeof r.time === 'number' && typeof r.text === 'string').slice(-MAX_REPORTS)
        : []
      const savedQa = readJSON(QA_KEY_PREFIX + sessionId, null)
      let qaList = Array.isArray(savedQa)
        ? savedQa.filter(r => r && typeof r.id === 'string' && typeof r.question === 'string' && typeof r.answer === 'string' && typeof r.time === 'number').slice(-MAX_QA)
        : []
      let lastSeenSeq = typeof saved.lastSeenSeq === 'number' ? saved.lastSeenSeq : null
      let lastReportAt = typeof saved.lastReportAt === 'number' ? saved.lastReportAt : 0
      let lastReportSeq = typeof saved.lastReportSeq === 'number' ? saved.lastReportSeq : -1

      const initial = analyzeEntries([], { running: false })
      const store = createStore({
        sessionId,
        now: Date.now(),
        view: initial.view,
        reports,
        lastReportAt,
        stepsSinceReport: 0,
        generating: false,
        lastError: null,
        qaList,
        asking: false,
        askError: null,
        pendingQuestion: '',
      })

      let binding = null
      let unsubEvents = null
      let unsubSession = null
      let disposed = false
      let pendingTrigger = null
      let inflight = null
      let askController = null
      let nextAttemptAt = 0
      let lastMaxSeq = -1
      let stepsSinceReport = 0
      let dirty = false

      function persist() {
        writeJSON(REPORT_KEY_PREFIX + sessionId, { reports, lastSeenSeq, lastReportAt, lastReportSeq })
      }

      function persistQa() {
        writeJSON(QA_KEY_PREFIX + sessionId, qaList)
      }

      function buildLiveHint(lang) {
        try {
          const snapshot = store.getSnapshot()
          const activity = describeActivity(snapshot.view, lang)
          let hint = [activity.label, activity.detail].filter(Boolean).join(' · ')
          if (snapshot.view.turn > 0) hint += ' · ' + t(lang, 'turnN', { n: snapshot.view.turn })
          if (snapshot.view.step > 0) hint += ' · ' + t(lang, 'stepN', { n: snapshot.view.step })
          return hint
        } catch (e) { return '' }
      }

      function publish(patch) {
        store.set(Object.assign({}, store.getSnapshot(), patch))
      }

      function analyze() {
        if (disposed) return
        if (!binding) { syncBinding(); if (!binding) return }
        const entries = binding.eventSource.getSnapshot().entries
        const sSnap = binding.session.getSnapshot()
        const running = !!(sSnap && sSnap.running)
        const now = Date.now()
        const settings = hub.settingsStore.getSnapshot()
        const result = analyzeEntries(entries, { running })
        lastMaxSeq = result.maxSeq
        stepsSinceReport = countStepsAfter(entries, lastReportSeq)

        let nextPending = pendingTrigger
        if (result.view.turnEnd && lastSeenSeq !== null && result.view.turnEnd.seq > lastSeenSeq) {
          if (settings.turnEnd && !settings.paused && now - lastReportAt >= TURN_END_MIN_GAP_MS) nextPending = 'turnEnd'
        }
        if (lastSeenSeq === null || result.maxSeq > lastSeenSeq) {
          lastSeenSeq = result.maxSeq
          dirty = true
        }
        pendingTrigger = nextPending
        publish({ now, view: result.view, stepsSinceReport, reports, lastReportAt })
      }

      function syncBinding() {
        if (disposed) return
        let b = null
        try { b = ctx.sessions.binding(sessionId) || null } catch (e) { b = null }
        if (b === binding) return
        if (unsubEvents) { try { unsubEvents() } catch (e) {} }
        if (unsubSession) { try { unsubSession() } catch (e) {} }
        binding = b
        unsubEvents = null
        unsubSession = null
        if (!binding) return
        try { unsubEvents = binding.eventSource.subscribe(analyze) } catch (e) {}
        try { unsubSession = binding.session.subscribe(analyze) } catch (e) {}
        analyze()
      }

      function startGenerate(trigger, manual) {
        if (disposed || inflight) return
        const settings = hub.settingsStore.getSnapshot()
        const conn = hub.connection
        const controller = new AbortController()
        inflight = controller
        pendingTrigger = null
        const cutSeq = lastMaxSeq
        publish({ generating: true, lastError: null })

        const lang = hub.currentLang()
        const hint = buildLiveHint(lang)

        const payload = {
          sessionId,
          trigger,
          language: lang,
          model: parseModelSetting(settings.model),
          hint,
          stylePrompt: typeof settings.stylePrompt === 'string' ? settings.stylePrompt : '',
        }
        Promise.resolve()
          .then(() => {
            if (!conn) throw new Error('连接尚未就绪')
            return conn.rpc.call(CHANNEL, 'generate', payload, controller.signal)
          })
          .then((res) => {
            if (controller.signal.aborted) return
            if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || '请求失败')
            const value = res.value
            if (!value || value.busy) return
            const text = String(value.text || '').trim()
            if (!text) throw new Error('empty report')
            const report = {
              id: 'pw-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
              time: value.time || Date.now(),
              text,
              trigger,
              model: value.model || '',
              provider: value.provider || '',
              usage: value.usage || null,
            }
            reports = reports.concat([report])
            if (reports.length > MAX_REPORTS) reports = reports.slice(reports.length - MAX_REPORTS)
            lastReportAt = report.time
            lastReportSeq = cutSeq
            try {
              stepsSinceReport = countStepsAfter(binding ? binding.eventSource.getSnapshot().entries : [], lastReportSeq)
            } catch (e) { stepsSinceReport = 0 }
            dirty = true
            persist()
            if (inflight === controller) inflight = null
            publish({ reports, lastReportAt, stepsSinceReport, generating: false })
          })
          .catch((err) => {
            if (inflight === controller) inflight = null
            if (controller.signal.aborted) { publish({ generating: false }); return }
            nextAttemptAt = Date.now() + RETRY_BACKOFF_MS
            publish({ generating: false, lastError: String((err && err.message) || err) })
          })
          .finally(() => {
            if (inflight === controller) {
              inflight = null
              publish({ generating: false })
            }
          })
      }

      function tick(now) {
        if (disposed) return
        syncBinding()
        const prev = store.getSnapshot()
        if (!binding) {
          // The session is no longer materialized in this window (switched away or released).
          if (prev.view.running || prev.view.status !== 'idle') {
            store.set(Object.assign({}, prev, { now, view: analyzeEntries([], { running: false }).view }))
          } else {
            store.set(Object.assign({}, prev, { now }))
          }
          return
        }
        const view = prev.view
        const settings = hub.settingsStore.getSnapshot()
        let trigger = null
        if (!settings.paused && !inflight && now >= nextAttemptAt) {
          if (pendingTrigger) {
            trigger = pendingTrigger
          } else if (view.running && now - lastReportAt >= settings.intervalSeconds * 1000) {
            const enoughSteps = settings.stepEvery === 0 || stepsSinceReport >= settings.stepEvery
            if (enoughSteps) trigger = 'timer'
          }
        }
        if (dirty) { dirty = false; persist() }
        if (trigger) {
          startGenerate(trigger, false)
          return
        }
        store.set(Object.assign({}, prev, { now, stepsSinceReport }))
      }

      function recordNow() {
        if (disposed || inflight) return
        startGenerate('manual', true)
      }

      function askQuestion(raw) {
        if (disposed || askController) return
        const question = String(raw == null ? '' : raw).trim().slice(0, MAX_QUESTION_INPUT)
        if (!question) return
        const lang = hub.currentLang()
        const settings = hub.settingsStore.getSnapshot()
        const conn = hub.connection
        const controller = new AbortController()
        askController = controller
        publish({ asking: true, askError: null, pendingQuestion: question })

        const payload = {
          sessionId,
          question,
          language: lang,
          model: parseModelSetting(settings.model),
          hint: buildLiveHint(lang),
          history: qaList.slice(-3).map(item => ({ question: item.question, answer: item.answer })),
        }
        Promise.resolve()
          .then(() => {
            if (!conn) throw new Error('连接尚未就绪')
            return conn.rpc.call(CHANNEL, 'ask', payload, controller.signal)
          })
          .then((res) => {
            if (controller.signal.aborted) return
            if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || '请求失败')
            const value = res.value
            if (!value) throw new Error('empty answer')
            if (value.busy) {
              publish({ asking: false, askError: t(lang, 'qaBusy'), pendingQuestion: '' })
              return
            }
            const answer = String(value.text || '').trim()
            if (!answer) throw new Error('empty answer')
            const item = {
              id: 'qa-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
              question: value.question || question,
              answer,
              time: value.time || Date.now(),
              model: value.model || '',
              provider: value.provider || '',
              usage: value.usage || null,
            }
            qaList = qaList.concat([item])
            if (qaList.length > MAX_QA) qaList = qaList.slice(qaList.length - MAX_QA)
            persistQa()
            if (askController === controller) askController = null
            publish({ qaList, asking: false, askError: null, pendingQuestion: '' })
          })
          .catch((err) => {
            if (askController === controller) askController = null
            if (controller.signal.aborted || disposed) { publish({ asking: false, pendingQuestion: '' }); return }
            publish({ asking: false, askError: String((err && err.message) || err), pendingQuestion: '' })
          })
          .finally(() => {
            if (askController === controller) {
              askController = null
              publish({ asking: false })
            }
          })
      }

      function dispose() {
        if (disposed) return
        disposed = true
        if (inflight) { try { inflight.abort() } catch (e) {} }
        inflight = null
        if (askController) { try { askController.abort() } catch (e) {} }
        askController = null
        if (unsubEvents) { try { unsubEvents() } catch (e) {} }
        if (unsubSession) { try { unsubSession() } catch (e) {} }
        unsubEvents = null
        unsubSession = null
        binding = null
      }

      return { store, tick, analyze, syncBinding, dispose, recordNow, askQuestion }
    }

    // ---------------------------------------------------------------- hub

    function createHub(ctx) {
      const settingsStore = createStore(normalizeSettings(readJSON(SETTINGS_KEY, {})))
      const localeStore = createStore(ctx.locale.getSnapshot())
      const modelsStore = createStore({ status: 'idle', list: [] })
      let stopLocale = null
      try { stopLocale = ctx.locale.subscribe(() => localeStore.set(ctx.locale.getSnapshot())) } catch (e) {}
      const watchers = new Map()
      let disposed = false
      let connection = null
      try { connection = ctx.get('connection') || null } catch (e) { connection = null }

      return {
        connection,
        settingsStore,
        localeStore,
        modelsStore,
        currentLang() { return langOf(localeStore.getSnapshot()) },
        getWatcher(sessionId) {
          let w = watchers.get(sessionId)
          if (!w) {
            w = createWatcher(ctx, sessionId, this)
            watchers.set(sessionId, w)
          }
          return w
        },
        updateSettings(patch) {
          const next = normalizeSettings(Object.assign({}, settingsStore.getSnapshot(), patch))
          settingsStore.set(next)
          writeJSON(SETTINGS_KEY, next)
        },
        ensureModels() {
          if (modelsStore.getSnapshot().status === 'loading' || modelsStore.getSnapshot().status === 'ready') return
          const conn = connection
          if (!conn) { modelsStore.set({ status: 'error', list: [] }); return }
          modelsStore.set({ status: 'loading', list: modelsStore.getSnapshot().list })
          let signal
          try { signal = new AbortController().signal } catch (e) { signal = undefined }
          Promise.resolve()
            .then(() => conn.rpc.call(CHANNEL, 'models', {}, signal))
            .then((res) => {
              if (!res || !res.ok) throw new Error((res && res.error && res.error.message) || 'failed')
              modelsStore.set({ status: 'ready', list: Array.isArray(res.value) ? res.value : [] })
            })
            .catch(() => modelsStore.set({ status: 'error', list: modelsStore.getSnapshot().list }))
        },
        tick() {
          if (disposed) return
          const now = Date.now()
          for (const w of watchers.values()) {
            try { w.tick(now) } catch (e) { console.error('[progress-watch] tick failed', e) }
          }
        },
        dispose() {
          if (disposed) return
          disposed = true
          try { if (stopLocale) stopLocale() } catch (e) {}
          for (const w of watchers.values()) { try { w.dispose() } catch (e) {} }
          watchers.clear()
        },
      }
    }

    function setupAutoOpen(ctx, hub) {
      let sid = null
      let binding = null
      let unsubEvents = null
      let lastSeq = null
      let disposed = false

      function maybeOpen(id) {
        try {
          if (!hub.settingsStore.getSnapshot().autoOpen) return
          if (ctx.sidebarRight.mounted.getSnapshot() !== id) return
          if (ctx.sidebarRight.isExpanded()) return
          ctx.sidebarRight.openTabIn(id, KIND)
        } catch (e) { /* a closed or not-yet-ready sidebar must not break the plugin */ }
      }

      function detach() {
        if (unsubEvents) { try { unsubEvents() } catch (e) {} }
        unsubEvents = null
        binding = null
        sid = null
        lastSeq = null
      }

      function attach() {
        detach()
        const next = ctx.sidebarRight.mounted.getSnapshot()
        if (!next) return
        let b = null
        try { b = ctx.sessions.binding(next) || null } catch (e) {}
        if (!b) return
        sid = next
        binding = b
        lastSeq = -1
        try { lastSeq = b.eventSource.getSnapshot().entries.reduce((m, entry) => {
          if (entry && entry.type === 'event' && entry.event && typeof entry.event.seq === 'number' && entry.event.seq > m) return entry.event.seq
          return m
        }, -1) } catch (e) {}
        try {
          if (b.session.getSnapshot().running) maybeOpen(next)
        } catch (e) {}
        try {
          unsubEvents = b.eventSource.subscribe(() => {
            if (disposed) return
            const entries = b.eventSource.getSnapshot().entries
            let m = lastSeq === null ? -1 : lastSeq
            for (const entry of entries) {
              if (!entry || entry.type !== 'event' || !entry.event) continue
              const ev = entry.event
              if (ev.seq > m) {
                if (ev.type === 'turn/start' || ev.type === 'approval/asked') maybeOpen(sid)
                m = ev.seq
              }
            }
            lastSeq = m
          })
        } catch (e) {}
      }

      let stopMounted = null
      try { stopMounted = ctx.sidebarRight.mounted.subscribe(attach) } catch (e) {}
      attach()

      return function cleanup() {
        disposed = true
        try { if (stopMounted) stopMounted() } catch (e) {}
        detach()
      }
    }

    // ------------------------------------------------------------- icons

    function Glyph(props) {
      const name = props.name
      const size = props.size || 16
      const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
      switch (name) {
        case 'pulse':
          return h('svg', common, h('path', { d: 'M2.5 12.5h4.2l2.2-6 4.2 11.5 2.4-5.5h5.9' }))
        case 'shield':
          return h('svg', common, h('path', { d: 'M12 3.2 19.2 6v5.6c0 4.2-2.9 7.6-7.2 9.2-4.3-1.6-7.2-5-7.2-9.2V6L12 3.2Z' }), h('path', { d: 'm8.4 11.9 2.4 2.4 4.8-4.9' }))
        case 'tool':
          return h('svg', common, h('path', { d: 'M14.7 6.3a4 4 0 0 0-5.2 5.2L4 17l3 3 5.5-5.5a4 4 0 0 0 5.2-5.2l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5Z' }))
        case 'think':
          return h('svg', common, h('circle', { cx: 6, cy: 12, r: 1.3, fill: 'currentColor', stroke: 'none' }), h('circle', { cx: 12, cy: 12, r: 1.3, fill: 'currentColor', stroke: 'none' }), h('circle', { cx: 18, cy: 12, r: 1.3, fill: 'currentColor', stroke: 'none' }))
        case 'check':
          return h('svg', common, h('path', { d: 'm5 12.5 4.5 4.5L19 7.5' }))
        case 'alert':
          return h('svg', common, h('path', { d: 'M12 4.5 21 19.5H3L12 4.5Z' }), h('path', { d: 'M12 10v4.2' }), h('circle', { cx: 12, cy: 17, r: 0.9, fill: 'currentColor', stroke: 'none' }))
        case 'stop':
          return h('svg', common, h('rect', { x: 6.5, y: 6.5, width: 11, height: 11, rx: 2 }))
        case 'pause':
          return h('svg', common, h('path', { d: 'M9 6v12M15 6v12' }))
        case 'moon':
          return h('svg', common, h('path', { d: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8.2 8.2 0 1 0 10 10Z' }))
        case 'play':
          return h('svg', common, h('path', { d: 'M8 5.5v13l10.5-6.5L8 5.5Z' }))
        case 'spark':
          return h('svg', common, h('path', { d: 'm12 3 1.9 6.3L20 11l-6.1 1.7L12 19l-1.9-6.3L4 11l6.1-1.7L12 3Z' }))
        case 'chat':
          return h('svg', common, h('path', { d: 'M4.5 5.5h15a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4.5 3.5V6.5a1 1 0 0 1 1-1Z' }))
        case 'gear':
          return h('svg', common, h('circle', { cx: 12, cy: 12, r: 3.1 }), h('path', { d: 'M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7' }))
        case 'plus':
          return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
        case 'watch':
        default:
          return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
            h('path', { d: 'M12 2.8 19.2 5.7v5.8c0 4.2-2.9 7.6-7.2 9.2-4.3-1.6-7.2-5-7.2-9.2V5.7L12 2.8Z', fill: 'url(#pw-glyph-grad)' }),
            h('path', { d: 'M8 12.1h2.5l1.3-3.2 2.2 6.2 1.3-3h2.7', stroke: '#fff', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }),
            h('defs', null, h('linearGradient', { id: 'pw-glyph-grad', x1: 5, y1: 3, x2: 19, y2: 21, gradientUnits: 'userSpaceOnUse' }, h('stop', { stopColor: '#3ED9B5' }), h('stop', { offset: 1, stopColor: '#2F7FD9' }))))
      }
    }

    function WatchIcon(props) {
      const size = (props && props.size) || 18
      return h(Glyph, { name: 'watch', size })
    }

    // --------------------------------------------------------------- CSS

    const CSS = `
.pw-root{--pw-accent:#38d9ad;--pw-accent-soft:rgba(56,217,173,.14);--pw-kind:#2fa886;box-sizing:border-box;height:100%;overflow-y:auto;padding:14px 14px 24px;color:var(--dsw-alias-label-primary,#1f2328);font-size:13px;line-height:1.5;scrollbar-width:thin}
.pw-root *{box-sizing:border-box}
.pw-root[data-status="waiting"]{--pw-accent:#ffb84d;--pw-accent-soft:rgba(255,184,77,.16)}
.pw-root[data-status="done"]{--pw-accent:#6fb9ff;--pw-accent-soft:rgba(111,185,255,.16)}
.pw-root[data-status="error"]{--pw-accent:#ff7b7b;--pw-accent-soft:rgba(255,123,123,.16)}
.pw-root[data-status="idle"]{--pw-accent:#9ab4c4;--pw-accent-soft:rgba(154,180,196,.14)}
.pw-shell{display:flex;flex-direction:column;gap:12px;max-width:620px;margin:0 auto}
.pw-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:0 2px}
.pw-brand{display:flex;align-items:center;gap:8px;min-width:0}
.pw-brand-mark{width:24px;height:24px;flex:none;border-radius:8px;display:grid;place-items:center;color:#fff;background:linear-gradient(140deg,#33c9a5,#2c7fd9);box-shadow:0 3px 10px -4px rgba(39,144,190,.55)}
.pw-brand-name{font-size:13.5px;font-weight:650;letter-spacing:.01em}
.pw-live{font-size:11px;font-weight:600;letter-spacing:.1em;padding:2px 8px;border-radius:999px;color:var(--dsw-alias-label-primary);background:var(--pw-accent-soft);display:inline-flex;align-items:center;gap:4px}
.pw-live::before{content:'';width:5px;height:5px;border-radius:50%;background:var(--pw-accent)}
.pw-paused-chip{font-size:11px;font-weight:550;padding:2px 8px;border-radius:999px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);display:inline-flex;align-items:center;white-space:nowrap}
.pw-paused-bar{display:flex;align-items:center;gap:8px;padding:8px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px}
.pw-paused-text{flex:1;min-width:0}
.pw-link-btn{border:0;background:transparent;padding:3px 4px;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;font-weight:600;cursor:pointer;border-radius:6px;white-space:nowrap}
.pw-link-btn:hover{text-decoration:underline}
.pw-link-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-sr-only{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.pw-root[data-status="working"] .pw-live::before{animation:pw-blink 1.8s ease-in-out infinite}
.pw-head-actions{display:flex;align-items:center;gap:4px}
.pw-hero{position:relative;overflow:hidden;border-radius:20px;padding:16px 16px 14px;color:#eafff8;background:radial-gradient(130% 130% at 100% 0%,color-mix(in srgb,var(--pw-accent) 30%,transparent),transparent 58%),linear-gradient(155deg,#102f2c 0%,#0b1e26 100%);box-shadow:0 14px 30px -22px rgba(7,54,50,.8),inset 0 1px 0 rgba(255,255,255,.09);isolation:isolate}
.pw-hero-beam{position:absolute;inset:-60%;z-index:-2;background:conic-gradient(from 0deg,transparent 0deg,transparent 250deg,rgba(255,255,255,.08) 285deg,transparent 320deg);animation:pw-sweep 18s linear infinite}
.pw-hero-grid{position:absolute;inset:0;z-index:-1;background-image:radial-gradient(rgba(255,255,255,.10) 1px,transparent 1px);background-size:16px 16px;-webkit-mask-image:linear-gradient(180deg,rgba(0,0,0,.8),transparent 70%);mask-image:linear-gradient(180deg,rgba(0,0,0,.8),transparent 70%)}
.pw-root:not([data-status="working"]) .pw-hero-beam{animation-play-state:paused;opacity:.35}
.pw-hero-top{display:flex;align-items:center;gap:12px;position:relative}
.pw-orb{position:relative;flex:none;width:42px;height:42px;border-radius:50%;display:grid;place-items:center;color:var(--pw-accent);background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.25),rgba(255,255,255,.04) 60%);border:1px solid color-mix(in srgb,var(--pw-accent) 55%,transparent)}
.pw-orb::before{content:'';position:absolute;inset:-6px;border-radius:50%;border:1px solid color-mix(in srgb,var(--pw-accent) 50%,transparent);opacity:.5}
.pw-root[data-status="working"] .pw-orb::before{animation:pw-breathe 2.8s ease-in-out infinite}
.pw-orb svg{display:block}
.pw-status-block{min-width:0;flex:1}
.pw-status{font-size:16px;font-weight:600;letter-spacing:.01em;display:flex;align-items:center;gap:6px;color:#f2fffb}
.pw-status-sub{margin-top:1px;font-size:12px;color:rgba(234,255,248,.78);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pw-clock{text-align:right;flex:none}
.pw-clock-time{font-size:21px;font-weight:500;letter-spacing:.04em;font-variant-numeric:tabular-nums;font-feature-settings:"tnum";line-height:1.1;color:#f2fffb}
.pw-clock-label{font-size:11px;color:rgba(234,255,248,.72);letter-spacing:.08em;margin-top:2px}
.pw-hero-now{margin-top:16px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08);position:relative}
.pw-eyebrow{font-size:11px;letter-spacing:.16em;color:rgba(234,255,248,.68)}
.pw-now{margin-top:4px;font-size:18px;line-height:1.35;font-weight:600;color:#f2fffb;word-break:break-word}
.pw-now-detail{margin-top:4px;font-size:12.5px;color:rgba(234,255,248,.78);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.pw-hero-stats{margin-top:14px;display:flex;border-top:1px solid rgba(255,255,255,.08);padding-top:10px;position:relative}
.pw-stat{flex:1;min-width:0}
.pw-stat+.pw-stat{border-left:1px solid rgba(255,255,255,.08);padding-left:10px}
.pw-stat-label{font-size:11px;color:rgba(234,255,248,.68);letter-spacing:.05em}
.pw-stat-value{margin-top:1px;font-size:12px;font-weight:550;color:#eafff8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.pw-section-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 2px 0}
.pw-feed{margin-top:8px}
.pw-section-title{font-size:12.5px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px}
.pw-count{font-size:11px;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-weight:500}
.pw-tools{display:flex;align-items:center;gap:4px}
.pw-icon-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.pw-icon-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.pw-icon-btn[aria-expanded="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.pw-icon-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-feed{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column}
.pw-item{display:flex;gap:10px;padding:0 0 10px}
.pw-item.is-latest{animation:pw-in .3s ease both}
.pw-rail{flex:none;width:22px;display:flex;flex-direction:column;align-items:center}
.pw-node{width:22px;height:22px;border-radius:8px;display:grid;place-items:center;color:var(--pw-kind);background:color-mix(in srgb,var(--pw-kind) 12%,transparent);border:1px solid color-mix(in srgb,var(--pw-kind) 26%,transparent)}
.pw-line{flex:1;width:1px;background:linear-gradient(var(--dsw-alias-border-l2),transparent);margin-top:3px}
.pw-item:last-child .pw-line{display:none}
.pw-card{flex:1;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:9px 11px 10px}
.pw-item.is-latest .pw-card{border-color:color-mix(in srgb,var(--pw-kind) 35%,var(--dsw-alias-border-l1));box-shadow:0 6px 16px -14px rgba(0,0,0,.4)}
.pw-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.pw-kind{font-size:11.5px;font-weight:600;letter-spacing:.05em;color:color-mix(in srgb,var(--pw-kind) 55%,var(--dsw-alias-label-primary))}
.pw-time{font-size:11.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.pw-card-text{margin-top:2px;font-size:13px;color:var(--dsw-alias-label-primary);line-height:1.65;white-space:pre-wrap;word-break:break-word}
.pw-card-meta{margin-top:6px;font-size:11.5px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;word-break:break-word}
.pw-item[data-kind="timer"]{--pw-kind:#1eab86}
.pw-item[data-kind="step"]{--pw-kind:#3a86d9}
.pw-item[data-kind="turnEnd"]{--pw-kind:#1a9a6b}
.pw-item[data-kind="manual"]{--pw-kind:#7a6be0}
.pw-thinking{display:flex;align-items:center;gap:8px;margin-top:8px;padding:9px 11px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;color:var(--dsw-alias-label-secondary);font-size:12px}
.pw-spinner{width:12px;height:12px;border-radius:50%;border:2px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 25%,transparent);border-top-color:var(--dsw-alias-brand-primary);animation:pw-spin .9s linear infinite;flex:none}
.pw-error{margin-top:8px;padding:8px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 35%,var(--dsw-alias-border-l1));border-radius:12px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5;word-break:break-word}
.pw-tabs{display:flex;align-items:center;gap:4px;padding:3px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}
.pw-tab{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 10px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;font-weight:550;cursor:pointer;position:relative;white-space:nowrap}
.pw-tab:hover{color:var(--dsw-alias-label-primary)}
.pw-tabs .pw-tab[data-active="true"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,var(--dsw-alias-bg-base));color:var(--dsw-alias-brand-primary);font-weight:650;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent)}
.pw-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-tab-dot{width:6px;height:6px;border-radius:50%;background:var(--pw-accent);flex:none;box-shadow:0 0 0 2px color-mix(in srgb,var(--pw-accent) 20%,transparent)}
.pw-tab-panel{margin-top:8px}
.pw-qa-section{margin-top:8px}
.pw-qa-desc{margin:0 0 6px;font-size:11.5px;line-height:1.5;color:var(--dsw-alias-label-secondary)}
.pw-qa-empty{margin-top:8px;padding:14px 14px;border:1px dashed var(--dsw-alias-border-l2);border-radius:12px;font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.6}
.pw-qa-list{margin-top:8px;display:flex;flex-direction:column;gap:9px}
.pw-qa-card{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);padding:10px 11px}
.pw-qa-card.is-latest{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 38%,var(--dsw-alias-border-l1))}
.pw-qa-card-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px}
.pw-qa-badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;padding:1px 7px;border-radius:999px;color:var(--dsw-alias-brand-primary);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 11%,transparent);white-space:nowrap}
.pw-qa-time{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.pw-qa-q{font-size:12.5px;font-weight:600;line-height:1.55;color:var(--dsw-alias-label-primary);white-space:pre-wrap;word-break:break-word}
.pw-qa-a{margin-top:7px;padding-top:7px;border-top:1px solid var(--dsw-alias-border-l1);font-size:13px;line-height:1.65;color:var(--dsw-alias-label-primary);word-break:break-word}
.pw-qa-p{margin:0 0 6px;white-space:pre-wrap}
.pw-qa-p:last-child{margin-bottom:0}
.pw-code{margin:6px 0;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.55;overflow-x:auto;white-space:pre}
.pw-code:last-child{margin-bottom:0}
.pw-inline-code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em;padding:1px 4px;border-radius:4px;background:var(--dsw-alias-bg-layer-2)}
.pw-qa-meta{margin-top:7px;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;word-break:break-word}
.pw-qa-composer{margin:0 0 8px;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.pw-qa-input{display:block;width:100%;min-height:58px;max-height:180px;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:1.55;resize:vertical;box-sizing:border-box}
.pw-qa-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.pw-qa-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-qa-composer-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}
.pw-qa-keyhint{font-size:11px;color:var(--dsw-alias-label-secondary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pw-qa-send{flex:none;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 12px;border:0;border-radius:8px;background:var(--dsw-alias-brand-primary);color:#fff;font:inherit;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.pw-qa-send:hover:not(:disabled){filter:brightness(1.06)}
.pw-qa-send:disabled{opacity:.45;cursor:default}
.pw-qa-send:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.pw-empty{margin-top:8px;padding:26px 16px 20px;text-align:center;border:1px dashed var(--dsw-alias-border-l2);border-radius:14px}
.pw-empty-art{color:var(--dsw-alias-label-secondary);opacity:.8;display:flex;justify-content:center}
.pw-empty-title{margin-top:8px;font-size:14px;font-weight:600}
.pw-empty-desc{margin-top:2px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}
.pw-settings{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:4px 12px}
.pw-setting{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 0}
.pw-setting+.pw-setting{border-top:1px solid var(--dsw-alias-border-l1)}
.pw-setting.pw-setting-btn{border:0;border-top:1px solid var(--dsw-alias-border-l1);width:100%;min-height:44px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:0}
.pw-setting.pw-setting-btn:hover .pw-setting-name{color:var(--dsw-alias-brand-primary)}
.pw-setting.pw-setting-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px;border-radius:8px}
.pw-setting-text{min-width:0}
.pw-setting-name{display:block;font-size:12.5px;font-weight:550}
.pw-setting-hint{display:block;font-size:11.5px;color:var(--dsw-alias-label-secondary);margin-top:1px}
.pw-select{height:30px;max-width:170px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;padding:0 6px}
.pw-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-setting.pw-style{display:block}
.pw-style-input{display:block;width:100%;min-height:62px;margin-top:6px;padding:7px 9px;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;line-height:1.55;resize:vertical;box-sizing:border-box}
.pw-style-input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.75}
.pw-style-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-style-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px}
.pw-preset-btn{height:24px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer}
.pw-preset-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.pw-preset-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-style-count{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;white-space:nowrap}
.pw-style-clear[disabled]{opacity:.45;cursor:default;text-decoration:none}
.pw-switch{position:relative;flex:none;width:38px;height:22px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);transition:background .18s ease;padding:0}
.pw-switch::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:transform .18s ease,background .18s ease}
.pw-switch[data-on="true"]{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 75%,transparent);border-color:transparent}
.pw-switch[data-on="true"]::after{transform:translateX(16px);background:#fff}
.pw-header-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.pw-header-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.pw-header-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.pw-header-btn.is-running{color:#1eab86}
.pw-header-btn.is-waiting{color:#c4860c}
.pw-header-btn.is-error{color:#d9534f}
.pw-header-dot{position:absolute;top:5px;right:5px;width:5px;height:5px;border-radius:50%;background:currentColor;animation:pw-blink 1.8s ease-in-out infinite}
@keyframes pw-sweep{to{transform:rotate(360deg)}}
@keyframes pw-breathe{0%,100%{transform:scale(.92);opacity:.25}50%{transform:scale(1.12);opacity:.7}}
@keyframes pw-blink{0%,100%{opacity:.35}50%{opacity:1}}
@keyframes pw-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
@keyframes pw-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.pw-root *,.pw-root *::before,.pw-root *::after,.pw-header-dot{animation:none !important;transition:none !important}}
`

    // ------------------------------------------------------------- views

    function Hero(props) {
      const view = props.view
      const activity = props.activity
      const status = props.status
      const lang = props.lang
      const now = props.now
      const elapsedMs = view.turnStartTime
        ? (view.running ? now - view.turnStartTime : (view.turnEnd ? view.turnEnd.time - view.turnStartTime : now - view.turnStartTime))
        : 0
      const turnText = view.turn > 0 ? t(lang, 'turnN', { n: view.turn }) : t(lang, 'noValue')
      const stepText = view.step > 0 ? t(lang, 'stepN', { n: view.step }) : t(lang, 'noValue')

      return h('section', { className: 'pw-hero' },
        h('div', { className: 'pw-hero-beam' }),
        h('div', { className: 'pw-hero-grid' }),
        h('div', { className: 'pw-hero-top' },
          h('div', { className: 'pw-orb' }, h(Glyph, { name: activity.icon, size: 20 })),
          h('div', { className: 'pw-status-block' },
            h('div', { className: 'pw-status' }, status.label),
            h('div', { className: 'pw-status-sub' }, status.hint)
          ),
          h('div', { className: 'pw-clock' },
            h('div', { className: 'pw-clock-time' }, formatElapsed(elapsedMs)),
            h('div', { className: 'pw-clock-label' }, view.running ? t(lang, 'elapsed') : (view.turnEnd ? t(lang, 'lastTurnTook') : t(lang, 'elapsed')))
          )
        ),
        h('div', { className: 'pw-hero-now' },
          h('div', { className: 'pw-eyebrow' }, t(lang, 'now')),
          h('div', { className: 'pw-now' }, activity.label),
          activity.detail ? h('div', { className: 'pw-now-detail' }, activity.detail) : null
        ),
        h('div', { className: 'pw-hero-stats' },
          h('div', { className: 'pw-stat' },
            h('div', { className: 'pw-stat-label' }, t(lang, 'turnLabel')),
            h('div', { className: 'pw-stat-value' }, turnText)
          ),
          h('div', { className: 'pw-stat' },
            h('div', { className: 'pw-stat-label' }, t(lang, 'stepLabel')),
            h('div', { className: 'pw-stat-value' }, stepText)
          ),
          h('div', { className: 'pw-stat' },
            h('div', { className: 'pw-stat-label' }, t(lang, 'lastReport')),
            h('div', { className: 'pw-stat-value' }, formatAgo(props.lastReportAt, now, lang))
          )
        )
      )
    }

    function triggerLabel(trigger, lang) {
      return trigger === 'step' ? t(lang, 'triggerStep')
        : trigger === 'turnEnd' ? t(lang, 'triggerTurnEnd')
        : trigger === 'manual' ? t(lang, 'triggerManual')
        : t(lang, 'triggerTimer')
    }

    function ReportItem(props) {
      const r = props.report
      const lang = props.lang
      const kind = r.trigger === 'step' || r.trigger === 'turnEnd' || r.trigger === 'manual' ? r.trigger : 'timer'
      const meta = []
      if (r.model) meta.push(r.model)
      if (r.usage && typeof r.usage.outputTokens === 'number' && r.usage.outputTokens > 0) meta.push(t(lang, 'reportTokens', { n: r.usage.outputTokens }))
      meta.push(t(lang, 'reportMadeAt', { time: formatClock(r.time) }))
      return h('li', { className: 'pw-item' + (props.latest ? ' is-latest' : ''), 'data-kind': kind },
        h('div', { className: 'pw-rail' },
          h('span', { className: 'pw-node' }, h(Glyph, { name: 'spark', size: 13 })),
          h('span', { className: 'pw-line' })
        ),
        h('div', { className: 'pw-card' },
          h('div', { className: 'pw-card-top' },
            h('span', { className: 'pw-kind' }, t(lang, 'reportKind') + ' · ' + triggerLabel(r.trigger, lang)),
            h('time', { className: 'pw-time', title: t(lang, 'reportMadeAt', { time: formatClock(r.time) }) }, formatAgo(r.time, props.now, lang))
          ),
          h('div', { className: 'pw-card-text' }, r.text),
          meta.length ? h('div', { className: 'pw-card-meta' }, meta.join(' · ')) : null
        )
      )
    }

    function SettingsView(props) {
      const lang = props.lang
      const settings = props.settings
      const hub = props.hub
      const models = props.models
      const row = (checked, labelKey, hintKey, onChange) => h('button', {
        type: 'button', className: 'pw-setting pw-setting-btn', role: 'switch',
        'aria-checked': checked ? 'true' : 'false', 'aria-label': t(lang, labelKey), onClick: onChange,
      },
        h('span', { className: 'pw-setting-text' },
          h('span', { className: 'pw-setting-name' }, t(lang, labelKey)),
          h('span', { className: 'pw-setting-hint' }, t(lang, hintKey))
        ),
        h('span', { className: 'pw-switch', 'data-on': checked ? 'true' : 'false', 'aria-hidden': 'true' })
      )

      const modelValue = settings.model || ''
      const modelOptions = [h('option', { key: 'follow', value: '' }, t(lang, 'modelFollow'))]
      if (models.status === 'ready') {
        for (const m of models.list) {
          const value = m.provider + ' :: ' + m.id
          modelOptions.push(h('option', { key: value, value }, (m.providerName || m.provider) + ' / ' + (m.name || m.id)))
        }
      } else if (models.status === 'loading') {
        modelOptions.push(h('option', { key: '__loading', value: '', disabled: true }, t(lang, 'modelLoading')))
      }
      if (modelValue && !(models.list || []).some(m => (m.provider + ' :: ' + m.id) === modelValue)) {
        modelOptions.push(h('option', { key: '__custom', value: modelValue }, modelValue))
      }

      return h('div', { className: 'pw-settings', id: props.id },
        h('div', { className: 'pw-setting' },
          h('div', { className: 'pw-setting-text' },
            h('div', { className: 'pw-setting-name' }, t(lang, 'intervalTitle')),
            h('div', { className: 'pw-setting-hint' }, t(lang, 'intervalHint'))
          ),
          h('select', {
            className: 'pw-select',
            'aria-label': t(lang, 'intervalTitle'),
            value: String(settings.intervalSeconds),
            onChange: (e) => hub.updateSettings({ intervalSeconds: Number(e.target.value) }),
          }, INTERVAL_CHOICES.map((s) => h('option', { key: s, value: String(s) },
            s < 60 ? t(lang, 'everySeconds', { n: s }) : t(lang, 'everyMinute', { n: s / 60 })
          )))
        ),
        h('div', { className: 'pw-setting' },
          h('div', { className: 'pw-setting-text' },
            h('div', { className: 'pw-setting-name' }, t(lang, 'stepTitle')),
            h('div', { className: 'pw-setting-hint' }, t(lang, 'stepHint'))
          ),
          h('select', {
            className: 'pw-select',
            'aria-label': t(lang, 'stepTitle'),
            value: String(settings.stepEvery),
            onChange: (e) => hub.updateSettings({ stepEvery: Number(e.target.value) }),
          }, STEP_CHOICES.map((s) => h('option', { key: s, value: String(s) },
            s === 0 ? t(lang, 'stepOff') : t(lang, 'stepEveryN', { n: s })
          )))
        ),
        h('div', { className: 'pw-setting' },
          h('div', { className: 'pw-setting-text' },
            h('div', { className: 'pw-setting-name' }, t(lang, 'modelTitle')),
            h('div', { className: 'pw-setting-hint' }, t(lang, 'modelHint'))
          ),
          h('select', {
            className: 'pw-select',
            'aria-label': t(lang, 'modelTitle'),
            value: modelValue,
            onChange: (e) => hub.updateSettings({ model: e.target.value }),
          }, modelOptions)
        ),
        h('div', { className: 'pw-setting pw-style' },
          h('div', { className: 'pw-setting-name' }, t(lang, 'styleTitle')),
          h('div', { className: 'pw-setting-hint' }, t(lang, 'styleHint')),
          h('textarea', {
            className: 'pw-style-input',
            rows: 3,
            maxLength: MAX_STYLE_PROMPT,
            value: settings.stylePrompt || '',
            placeholder: t(lang, 'stylePlaceholder'),
            'aria-label': t(lang, 'styleTitle'),
            onChange: (e) => hub.updateSettings({ stylePrompt: e.target.value }),
          }),
          h('div', { className: 'pw-style-tools' },
            (STYLE_PRESETS[lang] || STYLE_PRESETS.zh).map(p => h('button', {
              type: 'button', key: p.label, className: 'pw-preset-btn', title: p.text,
              onClick: () => hub.updateSettings({ stylePrompt: p.text }),
            }, p.label)),
            h('span', { className: 'pw-style-count' }, t(lang, 'styleCount', { n: (settings.stylePrompt || '').length, max: MAX_STYLE_PROMPT })),
            h('button', {
              type: 'button', className: 'pw-link-btn pw-style-clear',
              disabled: !settings.stylePrompt,
              onClick: () => hub.updateSettings({ stylePrompt: '' }),
            }, t(lang, 'styleClear'))
          )
        ),
        row(settings.turnEnd, 'turnEndToggle', 'turnEndHint', () => hub.updateSettings({ turnEnd: !settings.turnEnd })),
        row(settings.autoOpen, 'autoOpenToggle', 'autoOpenHint', () => hub.updateSettings({ autoOpen: !settings.autoOpen })),
        row(settings.paused, 'pauseToggle', 'pauseHint', () => hub.updateSettings({ paused: !settings.paused }))
      )
    }

    function EmptyView(props) {
      const lang = props.lang
      const working = !!props.running
      return h('div', { className: 'pw-empty' },
        h('div', { className: 'pw-empty-art' }, h(Glyph, { name: working ? 'spark' : 'moon', size: 26 })),
        h('div', { className: 'pw-empty-title' }, t(lang, working ? 'emptyWorkingTitle' : 'emptyTitle')),
        h('div', { className: 'pw-empty-desc' }, t(lang, working ? 'emptyWorkingDesc' : 'emptyDesc'))
      )
    }

    function RichAnswer(props) {
      const blocks = parseRichText(props.text)
      return h('div', { className: 'pw-qa-a' },
        blocks.map((b, i) => b.type === 'code'
          ? h('pre', { key: i, className: 'pw-code' }, h('code', null, b.text))
          : h('p', { key: i, className: 'pw-qa-p' },
              parseInlineCode(b.text).map((seg, j) => seg.type === 'code'
                ? h('code', { key: j, className: 'pw-inline-code' }, seg.text)
                : seg.type === 'bold'
                  ? h('strong', { key: j }, seg.text)
                  : h(React.Fragment, { key: j }, seg.text))
            ))
      )
    }

    function QaItem(props) {
      const item = props.item
      const lang = props.lang
      const now = props.now
      const meta = []
      if (item.model) meta.push(item.model)
      if (item.usage && typeof item.usage.outputTokens === 'number' && item.usage.outputTokens > 0) meta.push(t(lang, 'reportTokens', { n: item.usage.outputTokens }))
      meta.push(t(lang, 'reportMadeAt', { time: formatClock(item.time) }))
      return h('div', { className: 'pw-qa-card' + (props.latest ? ' is-latest' : '') },
        h('div', { className: 'pw-qa-card-top' },
          h('span', { className: 'pw-qa-badge' }, t(lang, 'qaYou')),
          h('time', { className: 'pw-qa-time', title: t(lang, 'reportMadeAt', { time: formatClock(item.time) }) }, formatAgo(item.time, now, lang))
        ),
        h('div', { className: 'pw-qa-q' }, item.question),
        h(RichAnswer, { text: item.answer }),
        meta.length ? h('div', { className: 'pw-qa-meta' }, meta.join(' · ')) : null
      )
    }

    function QaSection(props) {
      const watcher = props.watcher
      const state = props.state
      const lang = props.lang
      const [draft, setDraft] = useState('')
      const orderedQa = state.qaList.slice().reverse()
      const count = orderedQa.length
      const asking = state.asking

      const submit = () => {
        const text = draft.trim()
        if (!text || asking) return
        watcher.askQuestion(text)
        setDraft('')
      }

      return h('section', { className: 'pw-section pw-qa-section' },
        h('div', { className: 'pw-qa-composer' },
          h('textarea', {
            className: 'pw-qa-input',
            rows: 2,
            maxLength: MAX_QUESTION_INPUT,
            value: draft,
            placeholder: t(lang, 'qaPlaceholder'),
            'aria-label': t(lang, 'qaTitle'),
            onChange: (e) => setDraft(e.target.value),
            onKeyDown: (e) => {
              if (e.key !== 'Enter' || e.shiftKey) return
              const ne = e.nativeEvent || e
              if (ne.isComposing || e.keyCode === 229 || ne.keyCode === 229) return
              e.preventDefault()
              submit()
            },
          }),
          h('div', { className: 'pw-qa-composer-bar' },
            h('span', { className: 'pw-qa-keyhint' }, t(lang, 'qaKeyHint')),
            h('button', {
              type: 'button', className: 'pw-qa-send',
              disabled: asking || !draft.trim(),
              onClick: submit,
            }, h(Glyph, { name: 'spark', size: 12 }), t(lang, 'qaSend'))
          )
        ),
        h('div', { className: 'pw-qa-desc' }, t(lang, 'qaDesc')),
        asking ? h('div', { className: 'pw-qa-card is-latest', style: { marginBottom: '9px' } },
          h('div', { className: 'pw-qa-card-top' },
            h('span', { className: 'pw-qa-badge' }, t(lang, 'qaYou')),
            h('span', { className: 'pw-qa-time' }, t(lang, 'justNow'))
          ),
          state.pendingQuestion ? h('div', { className: 'pw-qa-q' }, state.pendingQuestion) : null,
          h('div', { className: 'pw-thinking', style: { marginTop: '8px' } },
            h('span', { className: 'pw-spinner' }),
            h('span', null, t(lang, 'qaAsking'))
          )
        ) : null,
        state.askError && !asking ? h('div', { className: 'pw-error' },
          t(lang, 'qaAskFailed', { message: truncate(state.askError, 200) })
        ) : null,
        count === 0 && !asking ? h('div', { className: 'pw-qa-empty' }, t(lang, 'qaEmpty')) : null,
        count > 0 ? h('div', { className: 'pw-qa-list' },
          orderedQa.map((item, i) => h(QaItem, { key: item.id, item, lang, now: state.now, latest: i === 0 }))
        ) : null
      )
    }

    function PanelView(props) {
      const hub = props.hub
      const sessionId = props.sessionId
      const watcher = hub.getWatcher(sessionId)
      const state = useStore(watcher.store)
      const settings = useStore(hub.settingsStore)
      const locale = useStore(hub.localeStore)
      const models = useStore(hub.modelsStore)
      const lang = langOf(locale)
      const [showSettings, setShowSettings] = useState(false)
      const settingsId = React.useId()
      const activeTab = settings.activeTab === 'qa' ? 'qa' : 'reports'
      const [hasNew, setHasNew] = useState(false)
      const prevReportCount = React.useRef(state.reports.length)
      const tabsRef = React.useRef(null)

      useEffect(() => { if (showSettings) hub.ensureModels() }, [showSettings])

      useEffect(() => {
        const prev = prevReportCount.current
        prevReportCount.current = state.reports.length
        if (state.reports.length > prev && activeTab !== 'reports') setHasNew(true)
        if (activeTab === 'reports' && hasNew) setHasNew(false)
      }, [state.reports.length, activeTab, hasNew])

      const switchTab = (tab) => {
        if (tab === activeTab) return
        hub.updateSettings({ activeTab: tab })
        if (tab === 'reports') setHasNew(false)
        setTimeout(() => {
          try { if (tabsRef.current) tabsRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (e) {}
        }, 30)
      }

      const view = state.view
      const now = state.now
      const status = describeStatus(view, settings, lang)
      const activity = describeActivity(view, lang)
      const ordered = state.reports.slice().reverse()
      const paused = settings.paused

      return h('div', { className: 'pw-root', 'data-status': status.key },
        h('style', null, CSS),
        h('div', { className: 'pw-sr-only', role: 'status', 'aria-live': 'polite' },
          status.label + (ordered[0] ? ' · ' + ordered[0].text.slice(0, 60) : '')),
        h('div', { className: 'pw-shell' },
          h('header', { className: 'pw-head' },
            h('div', { className: 'pw-brand' },
              h('span', { className: 'pw-brand-mark' }, h(Glyph, { name: 'watch', size: 15 })),
              h('span', { className: 'pw-brand-name' }, t(lang, 'title')),
              status.key === 'working' && !paused ? h('span', { className: 'pw-live' }, t(lang, 'liveBadge')) : null,
              paused ? h('span', { className: 'pw-paused-chip' }, t(lang, 'pausedChip')) : null
            ),
            h('div', { className: 'pw-head-actions' },
              h('button', {
                type: 'button', className: 'pw-icon-btn', title: t(lang, 'recordNowHint'),
                disabled: state.generating,
                onClick: () => watcher.recordNow(),
              }, h(Glyph, { name: 'plus', size: 12 }), t(lang, 'recordNow')),
              h('button', {
                type: 'button', className: 'pw-icon-btn',
                'aria-expanded': showSettings ? 'true' : 'false', 'aria-controls': settingsId,
                'aria-label': showSettings ? t(lang, 'closeSettings') : t(lang, 'settingsHint'),
                title: showSettings ? t(lang, 'closeSettings') : t(lang, 'settingsHint'),
                onClick: () => setShowSettings(!showSettings),
              }, h(Glyph, { name: 'gear', size: 13 }))
            )
          ),
          h(Hero, { view, activity, status, lang, now, lastReportAt: state.lastReportAt }),
          paused ? h('div', { className: 'pw-paused-bar' },
            h(Glyph, { name: 'pause', size: 12 }),
            h('span', { className: 'pw-paused-text' }, t(lang, 'pausedChip')),
            h('button', { type: 'button', className: 'pw-link-btn', onClick: () => hub.updateSettings({ paused: false }) }, t(lang, 'resumeReports'))
          ) : null,
          showSettings ? h(SettingsView, { lang, settings, hub, id: settingsId, models }) : null,
          h('div', { ref: tabsRef, className: 'pw-tabs', role: 'tablist', 'aria-label': t(lang, 'title') },
            h('button', {
              type: 'button', role: 'tab', className: 'pw-tab',
              'data-active': activeTab === 'reports' ? 'true' : 'false',
              'aria-selected': activeTab === 'reports' ? 'true' : 'false',
              onClick: () => switchTab('reports'),
            },
              h(Glyph, { name: 'pulse', size: 13 }),
              t(lang, 'feed'),
              h('span', { className: 'pw-count' }, String(state.reports.length)),
              activeTab !== 'reports' && hasNew ? h('span', { className: 'pw-tab-dot', title: t(lang, 'newReportsHint') }) : null
            ),
            h('button', {
              type: 'button', role: 'tab', className: 'pw-tab',
              'data-active': activeTab === 'qa' ? 'true' : 'false',
              'aria-selected': activeTab === 'qa' ? 'true' : 'false',
              onClick: () => switchTab('qa'),
            },
              h(Glyph, { name: 'chat', size: 13 }),
              t(lang, 'qaTitle'),
              state.qaList.length > 0 ? h('span', { className: 'pw-count' }, String(state.qaList.length)) : null
            )
          ),
          activeTab === 'reports'
            ? h('section', { className: 'pw-section pw-tab-panel', role: 'tabpanel' },
                state.generating ? h('div', { className: 'pw-thinking' },
                  h('span', { className: 'pw-spinner' }),
                  h('span', null, t(lang, 'generating') + ' · ' + t(lang, 'generatingHint'))
                ) : null,
                state.lastError && !state.generating ? h('div', { className: 'pw-error' },
                  t(lang, 'reportFailed', { message: truncate(state.lastError, 120) })
                ) : null,
                ordered.length === 0
                  ? h(EmptyView, { lang, running: view.running })
                  : h('ul', { className: 'pw-feed' },
                      ordered.map((r, i) => h(ReportItem, { key: r.id, report: r, lang, latest: i === 0, now }))
                    )
              )
            : h('div', { role: 'tabpanel', className: 'pw-tab-panel' }, h(QaSection, { watcher, state, lang }))
        )
      )
    }

    function HeaderButton(props) {
      const sessionId = props.sessionId
      const ctx = props.ctx
      const hub = props.hub
      const watcher = hub.getWatcher(sessionId)
      const wstate = useStore(watcher.store)
      const settings = useStore(hub.settingsStore)
      const locale = useStore(hub.localeStore)
      const lang = langOf(locale)
      const view = wstate.view
      let dotClass = ''
      let suffix = ''
      if (view.pendingApproval) {
        dotClass = ' is-waiting'
        suffix = '：' + t(lang, 'statusWaiting')
      } else if (view.running) {
        if (!settings.paused) dotClass = ' is-running'
        suffix = '：' + t(lang, 'statusWorking')
      } else if (view.turnEnd && (view.turnEnd.kind === 'error' || view.turnEnd.kind === 'blocked' || view.turnEnd.kind === 'interrupted')) {
        dotClass = ' is-error'
        suffix = '：' + t(lang, 'statusError')
      }
      const label = t(lang, 'title') + suffix
      return h(React.Fragment, null,
        h('style', null, CSS),
        h('button', {
          type: 'button',
          className: 'pw-header-btn' + dotClass,
          title: label,
          'aria-label': label,
          onClick: () => {
            try { ctx.sidebarRight.openTabIn(sessionId, KIND) } catch (e) {}
          },
        },
          h(Glyph, { name: 'watch', size: 17 }),
          dotClass ? h('span', { className: 'pw-header-dot' }) : null
        )
      )
    }

    // -------------------------------------------------------------- apply

    function apply(ctx) {
      const hub = createHub(ctx)
      ctx.effect(() => () => hub.dispose(), 'progress-watch: hub')
      const timer = setInterval(() => hub.tick(), 1000)
      ctx.effect(() => () => clearInterval(timer), 'progress-watch: ticker')

      // The tab type must exist before auto-open may ask the sidebar for it.
      ctx.effect(() => ctx.sidebarRightTabs.register({
        id: PLUGIN_ID,
        kind: KIND,
        priority: 'extension',
        title: () => t(hub.currentLang(), 'title'),
        guide: [{
          id: KIND,
          order: 80,
          title: () => t(hub.currentLang(), 'title'),
          description: () => t(hub.currentLang(), 'guideDesc'),
          icon: WatchIcon,
        }],
      }), 'progress-watch: sidebar tab')

      ctx.slots.inject('sidebar.right.pane.tab', () =>
        ctx.slots.register({
          name: 'sidebar.right.pane.tab',
          key: PLUGIN_ID,
        }, (props) => h(PanelView, { sessionId: props.sessionId, hub }))
      )

      ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: KIND,
          order: 80,
        }, (props) => h(HeaderButton, { sessionId: props.sessionId, ctx, hub, useSession: props.useSession }))
      )

      ctx.effect(() => setupAutoOpen(ctx, hub), 'progress-watch: auto open')
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', 'sessions', 'connection'],
      apply,
      __testing: { analyzeEntries, describeActivity, describeStatus, normalizeSettings, parseModelSetting, countStepsAfter, formatElapsed, formatAgo, parseRichText, parseInlineCode, STR, STYLE_PRESETS, MAX_STYLE_PROMPT },
    }
  },
})
