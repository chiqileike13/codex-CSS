'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const tk = path.resolve(__dirname, '../../../TK')
const panel = path.join(tk, 'night-inbox')
const local = path.join(os.homedir(), 'Documents', 'ANBIUX-BR')
const engine = path.join(local, 'nightly', 'engine')
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''))
const count = (n) => Number.isSafeInteger(n) && n >= 0
const missing = (id, summary) => ({ id, status: 'missing', summary, issues: [summary], stats: {} })

// Select ONE latest prepared plan, never add overlapping snapshots together.
function latestPlan() {
  const root = path.join(tk, '.market-local')
  const files = fs.globSync(
    [1, 2, 3, 4].map((n) => '*/'.repeat(n) + 'exceptions.json'),
    { cwd: root },
  )
  const plans = files
    .filter((f) => !/(?:test|demo|fixture|mock|check)$/i.test(path.basename(path.dirname(f))))
    .map((f) => path.join(root, f))
    .filter((f) => fs.existsSync(path.join(path.dirname(f), 'summary.json')))
    .map((file) => ({ file, time: fs.statSync(file).mtimeMs }))
    .sort((a, b) => b.time - a.time)
  if (!plans.length) return null
  const { file, time } = plans[0]
  return {
    summary: read(path.join(path.dirname(file), 'summary.json')),
    exceptions: read(file),
    at: new Date(time).toISOString(),
  }
}
function collectionAudit({ summary: s, exceptions: e, state, at } = {}) {
  if (
    !s ||
    !e ||
    ![s.pending, s.hold, s.unresolved, s.rejected].every(count) ||
    s.hold > s.pending ||
    ![e.blocked, e.rejected, e.unresolved].every(Array.isArray) ||
    e.blocked.length !== s.hold ||
    e.rejected.length !== s.rejected ||
    e.unresolved.length !== s.unresolved ||
    !s.pendingBlocksExcludingHold ||
    Array.isArray(s.pendingBlocksExcludingHold) ||
    typeof s.pendingBlocksExcludingHold !== 'object' ||
    Object.values(s.pendingBlocksExcludingHold).some((v) => !count(v) || v > s.pending - s.hold)
  ) {
    return missing(5, '采集摘要与异常表缺失或不一致，停止生成补缺清单')
  }
  const issues = [],
    todo = s.pending - s.hold
  const verify = ['human-verification', 'challenge'].includes(state ?? s.state)
  const halt =
    verify ||
    state === 'paused' ||
    s.signal === 'review_blocked' ||
    !!(s.hold + s.rejected + s.unresolved)
  if (verify) issues.push('原标签人工验证；保留原批次和断点，禁止自动重试')
  if (state === 'paused') issues.push('原批次已暂停，先核对中断原因')
  if (s.hold + s.rejected + s.unresolved) issues.push('搁置、拒收、未解析项须单独核对')
  if (todo) issues.push('仅计划快照；先核对版本、成功断点和授权范围')
  const blocks = {}
  for (const key of [
    'overview',
    'sourceMix',
    'channelMix',
    'adMix',
    'creators',
    'detail',
    'gallery',
    'sku',
    'ratings',
    'star1',
    'star2',
    'star3',
    'star4',
    'star5',
  ]) {
    if (s.pendingBlocksExcludingHold[key]) blocks[key] = s.pendingBlocksExcludingHold[key]
  }
  return {
    id: 5,
    status: halt ? 'blocked' : todo ? 'review' : 'ok',
    summary: '单份采集计划，剔除搁置后待核 ' + todo + ' 项' + (verify ? '，需人工验证' : ''),
    stats: {
      计划待补: s.pending,
      搁置: s.hold,
      待核: todo,
      未解析: s.unresolved,
      拒收: s.rejected,
    },
    issues,
    blocks,
    ...(Number.isFinite(Date.parse(at)) ? { snapshot: new Date(at).toISOString() } : {}),
  }
}

function receiptAudit(rows, history = [], incomplete = false) {
  if (
    !Array.isArray(rows) ||
    !Array.isArray(history) ||
    rows.some(
      (r) =>
        !r ||
        typeof r.status !== 'string' ||
        (['pending', 'uncertain', 'sent'].includes(r.status) && !r.handle),
    )
  )
    return missing(11, '回执快照缺失或格式异常')
  const holds = rows.filter((r) => ['pending', 'uncertain'].includes(r.status))
  const who = new Set([...history, ...holds.map((r) => r.handle)].filter(Boolean))
  const pending = holds.filter((r) => r.status === 'pending').length
  const issues = [],
    details = []
  for (const [i, row] of rows.entries())
    if (['pending', 'uncertain'].includes(row.status)) {
      details.push({
        定位: '账本 #' + (count(row.index) ? row.index : i + 1),
        原因: row.status === 'pending' ? '发送待回读' : '结果不明，只读回查',
      })
    }
  for (const [i, name] of history.entries())
    if (!holds.some((r) => r.handle === name))
      details.push({ 定位: '历史未决 #' + (i + 1), 原因: '回执或身份待核' })
  if (holds.length || history.length) issues.push('回原面板只查回执，结果不明禁止重发')
  if (incomplete) issues.push('消息同步不完整，先核对会话')
  return {
    id: 11,
    status: issues.length ? 'blocked' : rows.length ? 'ok' : 'missing',
    summary:
      rows.length || history.length
        ? '账本未决 ' + holds.length + ' 条，合并面板后待核 ' + who.size + ' 个账号'
        : '无回执可核',
    issues,
    details,
    stats: {
      账本待查: pending,
      结果不明: holds.length - pending,
      面板待核: history.length,
      去重账号: who.size,
      已记录发送: rows.filter((r) => r.status === 'sent').length,
    },
  }
}

function sampleAudit(people, { pendingAt, incomplete = false, receiptPending = [] } = {}) {
  if (!Array.isArray(people) || !people.length || people.some((p) => !Array.isArray(p?.tracks)))
    return missing(12, '缺少达人面板逐款审核结果')
  // Only sanity-check existing recommendations. Do not recompute thresholds or grant approval.
  const issues = [],
    details = [],
    missingChecks = {},
    frequencies = new Map()
  let candidates = 0,
    expired = 0,
    inconsistent = 0,
    pending = 0,
    held = 0
  const names = ['当款待审核', '实质双向交流', '型号适配', '当款 Brief', '具体拍法', '无冲突或暂停']
  const receipts = new Set(receiptPending)
  const identity = (p, t) => JSON.stringify([p.n, t.pid, t.sku])
  for (const p of people)
    for (const t of p.tracks) {
      if (!t || typeof t.stage !== 'string') return missing(12, '逐款审核快照格式异常')
      if (t.stage === '待审核') {
        const key = identity(p, t)
        frequencies.set(key, (frequencies.get(key) || 0) + 1)
      }
    }
  for (const [pi, p] of people.entries())
    for (const [ti, t] of p.tracks.entries()) {
      if (t.stage !== '待审核') continue
      const note = (原因) =>
        details.push({ 定位: '面板 #' + (pi + 1) + ' · 款 #' + (ti + 1), 原因 })
      pending++
      if (t.applicationExpired || (Number.isFinite(t.expiresAt) && t.expiresAt <= Date.now())) {
        expired++
        note('已过期')
        continue
      }
      if (
        !p.n ||
        !t.pid ||
        !t.sku ||
        frequencies.get(identity(p, t)) !== 1 ||
        typeof t.recommended !== 'boolean' ||
        !Array.isArray(t.routes) ||
        !names.every((n) => typeof t.checks?.[n] === 'boolean')
      ) {
        inconsistent++
        note('当款标识缺失、重复或证据不全')
        continue
      }
      const gaps = names.filter((n) => !t.checks[n])
      if (!t.routes.length) gaps.push('能力路径')
      for (const k of gaps) missingChecks[k] = (missingChecks[k] || 0) + 1
      if (t.recommended && gaps.length) {
        inconsistent++
        note('推荐与证据冲突')
      } else if (t.recommended && (receipts.has(p.n) || p.reviewHold)) {
        held++
        note('回执未决或人工暂停')
      } else if (t.recommended) {
        candidates++
        note(incomplete ? '历史候选，先核实同步' : '候选，主管复核')
      } else note(gaps.length ? '缺 ' + gaps.join('、') : '原面板未推荐')
    }
  if (incomplete) issues.push('样品同步未成功，候选仅供核对历史快照')
  if (inconsistent) issues.push('逐款标识、规则或证据不完整，回原面板复核')
  if (held) issues.push('推荐命中回执或人工暂停，暂缓')
  if (expired) issues.push('排除已过期申请')
  if (candidates) issues.push('逐款人工复核，主管决定审批、拒绝与寄样')
  return {
    id: 12,
    status: incomplete || inconsistent || held ? 'blocked' : pending ? 'review' : 'ok',
    summary: '待审快照 ' + pending + ' 款，原规则候选 ' + candidates + ' 款，未执行审批',
    stats: { 待审: pending, 过期: expired, 证据异常: inconsistent, 暂缓: held, 候选: candidates },
    issues,
    missingChecks,
    details,
    ...(Number.isFinite(Date.parse(pendingAt))
      ? { snapshot: new Date(pendingAt).toISOString() }
      : {}),
  }
}

// Load the original TK board (including product-track.attach/gate) in a read-only child.
// Only aggregate values leave the child. No network, browser, subprocess or write grants.
function inspectPanel() {
  const ledger = read(path.join(engine, 'seen.json'))
  const rows = Object.values(ledger).flatMap((r, i) =>
    typeof r?.status === 'string' ? [{ status: r.status, handle: r.handle, index: i + 1 }] : [],
  )
  const history = read(path.join(engine, 'panel-local-history.json'))
  const names = [
    ...new Set(
      history.receipts.filter((r) => ['pending', 'identity'].includes(r.result)).map((r) => r.name),
    ),
  ]
  const sync = read(path.join(engine, 'panel-status.json'))
  const receipts = receiptAudit(rows, names, !sync.messages?.ok || sync.messages.stopped)
  try {
    const { people, pendingAt } = require(path.join(panel, 'panel-data.cjs')).build()
    const held = rows
      .filter((r) => ['pending', 'uncertain'].includes(r.status))
      .map((r) => r.handle)
    return [
      receipts,
      sampleAudit(people, {
        pendingAt,
        receiptPending: [...names, ...held],
        incomplete: !sync.samples?.ok || sync.samples.stopped,
      }),
    ]
  } catch {
    return [receipts, missing(12, '原面板逐款审核数据暂不可用')]
  }
}
function panelSnapshot() {
  const allow = [__filename, panel, local]
  const file = path.join(engine, 'panel-source.txt')
  if (fs.existsSync(file)) {
    const src = fs.readFileSync(file, 'utf8').trim()
    if (path.isAbsolute(src) && !src.includes('*') && /\.csv$/i.test(src)) allow.push(src)
  }
  return JSON.parse(
    execFileSync(
      process.execPath,
      ['--permission', ...allow.map((f) => '--allow-fs-read=' + f), __filename, '--readonly-panel'],
      { encoding: 'utf8', windowsHide: true, timeout: 45000, stdio: ['ignore', 'pipe', 'ignore'] },
    ),
  )
}
function audit(input = {}) {
  const out = [],
    localMode = !['collection', 'receipts', 'people'].some((k) => Object.hasOwn(input, k))
  if (localMode || Object.hasOwn(input, 'collection')) {
    try {
      out.push(collectionAudit(localMode ? latestPlan() : input.collection))
    } catch {
      out.push(missing(5, '未读取到完整采集计划'))
    }
  }
  if (localMode) {
    try {
      out.push(...panelSnapshot())
    } catch {
      out.push(missing(11, '未读取到回执快照'), missing(12, '未读取到原面板审核快照'))
    }
  } else {
    if (Object.hasOwn(input, 'receipts')) out.push(receiptAudit(input.receipts))
    if (Object.hasOwn(input, 'people'))
      out.push(
        sampleAudit(input.people, {
          receiptPending: (Array.isArray(input.receipts) ? input.receipts : [])
            .filter((r) => ['pending', 'uncertain'].includes(r?.status))
            .map((r) => r.handle),
        }),
      )
  }
  return out
}
if (require.main === module) {
  const child =
    process.argv[2] === '--readonly-panel' &&
    process.permission &&
    !process.permission.has('fs.write')
  console.log(JSON.stringify(child ? inspectPanel() : audit(), null, 2))
}
module.exports = { audit }
