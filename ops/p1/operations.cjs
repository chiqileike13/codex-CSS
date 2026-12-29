'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')
const panel = path.resolve(__dirname, '../../../TK/night-inbox')
const local = path.join(os.homedir(), 'Documents', 'ANBIUX-BR')
const engine = path.join(local, 'nightly', 'engine')
const dbPath = path.resolve(__dirname, '../../../AI_Video_Workflow/五库管理/创作管理.sqlite3')
const read = (f) =>
  JSON.parse(fs.readFileSync(path.join(engine, f + '.json'), 'utf8').replace(/^\uFEFF/, ''))
const list = (a) => (Array.isArray(a) ? a : [])
const text = (s) => typeof s === 'string' && s.trim().length > 0 && s === s.trim()
const count = (n) => Number.isSafeInteger(n) && n >= 0
const template = () => ({
  operations: { people: [], receipts: [], cartChecks: [], boosts: [], periods: [], events: [] },
})
const report = (id, status, summary, stats = {}, issues = [], items = [], tables = []) => ({
  id,
  status,
  summary,
  stats,
  issues,
  items,
  tables,
})

// TK's workflow-view already suppresses duplicate reminders and detects conflicts.
// No free text, creator handles, product names, links or order numbers leave this process.
function question(p) {
  const w = p.workflow || {}
  if (w.eligible || w.declined || w.reminded || w.life) return ''
  const steps = ['确认设备', '确认成交', '确认首选款', '确认适配', '确认拍法', '作品核查']
  if (steps.includes(w.type)) return w.type
  if (w.type === '产品 Brief') return '先补当款 Brief，不提问'
  const open = list(p.tracks).filter(
    (t) => t.stage === '待审核' && !t.applicationExpired && !t.deferred,
  )
  if (open.length !== 1) return ''
  const checks = open[0].checks || {}
  if (checks['型号适配'] === false) return '确认适配'
  if (checks['当款 Brief'] === false) return '先补当款 Brief，不提问'
  if (checks['具体拍法'] === false) return '确认拍法'
  return ''
}
function follow(people, receipts = [], sync = {}, cartChecks = []) {
  const held = new Set(
    receipts
      .filter((r) => ['pending', 'uncertain', 'identity'].includes(r.status))
      .map((r) => r.handle),
  )
  const queue = [],
    deliveries = [],
    works = []
  const issues = []
  const carts = new Map(),
    matched = new Set()
  const link = (account, application, post) => JSON.stringify([account, application, post])
  for (const row of cartChecks) {
    if (
      ![row?.account, row?.application, row?.post].every(text) ||
      typeof row.verified !== 'boolean' ||
      !text(row.evidence)
    ) {
      issues.push('挂车核对缺账号、申请、作品、结论或凭据')
      continue
    }
    const k = link(row.account, row.application, row.post)
    if (carts.has(k) && carts.get(k) !== row.verified) {
      carts.set(k, null)
      issues.push('同申请同作品挂车证据冲突')
    } else carts.set(k, row.verified)
  }
  if (sync.incomplete) issues.push('部分同步不完整，按历史快照排查，先核对原面板')
  for (const [pi, p] of people.entries()) {
    if (!text(p?.n)) throw Error('account')
    const account = '面板 #' + (pi + 1)
    const w = p.workflow || {}
    const inbound = !!(
      p.inboxPreview ||
      p.inbound ||
      w.stage === '未回复' ||
      list(p.thread?.rows).findLast((r) => ['in', 'out'].includes(r.side))?.side === 'in'
    )
    const stop = !!(
      held.has(p.n) ||
      p.reviewHold ||
      w.conflict ||
      p.thread?.failed ||
      p.thread?.draft
    )
    let action = '',
      next = ''
    if (stop && (inbound || w.due || held.has(p.n))) action = '先核回执、草稿或冲突，暂停联系'
    else if (inbound) {
      action = 'AI 先答来信，再核缺项'
      next = question(p)
    } else if (w.due && !w.reminded && !w.declined && !w.eligible && !w.life) {
      action = '原面板到期，复查新消息后至多跟进一次'
      next = question(p)
    }
    if (action) queue.push({ 定位: account, 处理: action, 最多一项: next || '不追加提问' })
    for (const [ti, t] of list(p.tracking).entries()) {
      const ref = account + ' · 履约 #' + (ti + 1)
      const signed =
        t.signed === true ||
        (!!t.sku &&
          p.sampleFollow?.sku === t.sku &&
          (p.sampleFollow.due || p.sampleFollow.stage === '已跟进签收'))
      const rows = list(t.items)
      const posted = rows.length > 0
      const delivery = signed ? '有签收记录' : t.state === '在途' ? '在途，勿催' : '签收待核'
      const publish = posted ? '已见作品' : t.submitted ? '链接待核' : '暂无作品证据'
      const step = stop
        ? '暂停联系，先核记录'
        : posted
          ? '核对作品挂车与订单'
          : t.submitted
            ? '核实链接，勿催首发'
            : signed
              ? '跟进拍摄和发布时间'
              : t.state === '在途'
                ? '等待签收'
                : '核实签收及作品'
      deliveries.push({ 定位: ref, 签收: delivery, 发布: publish, 下一步: step })
      for (const [i, v] of rows.entries()) {
        const id = link(p.n, t.application, v.id)
        if (carts.has(id)) matched.add(id)
        let proof = carts.has(id) ? carts.get(id) : v.cartVerified
        if (typeof v.cartVerified === 'boolean' && proof !== v.cartVerified) {
          proof = null
          issues.push('挂车证据与原记录冲突')
        }
        const cart = proof === true ? '已核挂车' : proof === false ? '确认未挂车' : '挂车待核'
        const orders = count(v.same) ? v.same : null
        const verify = orders === null || (!orders && (Number(v.orders) > 0 || v.valid > 0))
        works.push({
          定位: ref + ' · 作品 #' + (i + 1),
          渠道: v.type === '直播' ? '直播' : v.type === '视频' ? '视频' : '待核',
          挂车: cart,
          同商品有效订单: orders,
          复核: verify ? '核实归属及订单' : orders ? '成交复盘' : '暂未见同商品有效订单',
        })
      }
    }
  }
  if (carts.size !== matched.size) issues.push('部分挂车核对未匹配到对应申请及作品')
  const stats = {
    面板账号: people.length,
    来信待答: queue.filter((r) => r.处理.startsWith('AI')).length,
    暂缓: queue.filter((r) => r.处理.startsWith('先核')).length,
    到期复查: queue.filter((r) => r.处理.startsWith('原面板')).length,
    履约: deliveries.length,
    作品关联: works.length,
    挂车待核: works.filter((r) => r.挂车 === '挂车待核').length,
    有同商品成交: works.filter((r) => r.同商品有效订单 > 0).length,
    签收有记录: deliveries.filter((r) => r.签收 === '有签收记录').length,
    已见作品: deliveries.filter((r) => r.发布 === '已见作品').length,
  }
  if (stats.挂车待核) issues.push('橱窗、发布及成交不能代替作品挂车证据')
  return report(
    9,
    !people.length
      ? 'missing'
      : queue.length || deliveries.length || issues.length
        ? 'review'
        : 'ok',
    '待答 ' + stats.来信待答 + '，到期复查 ' + stats.到期复查 + '，履约 ' + stats.履约 + ' 条',
    stats,
    [...new Set(issues)],
    queue,
    [
      { name: '签收与发布', rows: deliveries },
      { name: '挂车与成交', rows: works },
    ],
  )
}
function inspect(extra) {
  const view = require(path.join(panel, 'panel-data.cjs')).build()
  const history = list(view.report?.receiptPending).map((handle) => ({
    handle,
    status: 'identity',
  }))
  const receipts = Object.values(read('seen')).filter((r) => r?.handle && r?.status)
  const incomplete = ['messages', 'threads', 'samples', 'content', 'sales'].some(
    (k) => !view.sync?.[k]?.ok || view.sync[k].stopped,
  )
  return follow(
    view.people,
    [...receipts, ...history, ...extra.receipts],
    { incomplete },
    extra.cartChecks,
  )
}
function snapshot(extra) {
  const allow = [__filename, panel, local]
  const src = fs.readFileSync(path.join(engine, 'panel-source.txt'), 'utf8').trim()
  if (path.isAbsolute(src) && !src.includes('*') && /\.csv$/i.test(src)) allow.push(src)
  return JSON.parse(
    execFileSync(
      process.execPath,
      ['--permission', ...allow.map((f) => '--allow-fs-read=' + f), __filename, '--panel'],
      {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 60000,
        maxBuffer: 8 * 1024 * 1024,
        input: JSON.stringify(extra),
        stdio: ['pipe', 'pipe', 'ignore'],
      },
    ),
  )
}

// All comparisons use [start,end). Explicit offsets avoid silent time-zone changes.
const stamp = (s) =>
  text(s) &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s.slice(0, 10) + 'T00:00Z').toISOString().slice(0, 10) === s.slice(0, 10)
    ? Date.parse(s)
    : NaN
const iso = (n) => new Date(n).toISOString()
const dims = ['platform', 'owner', 'account', 'post', 'sku', 'version', 'attr']
const valid = (t) =>
  dims.every((k) => text(t?.[k])) &&
  ['自营', '达人'].includes(t.owner) &&
  stamp(t.start) < stamp(t.end)
const same = (a, b, keys = dims) => keys.every((k) => a[k] === b[k])
const overlap = (l, r, a, b) => l < b && a < r
const key = (o) => JSON.stringify([o.platform, o.account, o.post])
function existing() {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    const versions = new Map(
      db
        .prepare('SELECT id,entry FROM versions')
        .all()
        .map((r) => [r.id, JSON.parse(r.entry)]),
    )
    const tests = db
      .prepare('SELECT entry FROM tests ORDER BY id')
      .all()
      .map((r) => JSON.parse(r.entry))
    // Existing five-library rows use inclusive dates, not precise times. Keep their precision visible.
    return {
      versions: versions.size,
      tests: tests.length,
      periods: tests.flatMap((t) => {
        const v = versions.get(t.version)
        if (!v || !text(v.sku) || (t.sku && t.sku !== v.sku) || !valid({ ...t, sku: v.sku }))
          return []
        return [{ ...t, sku: v.sku }]
      }),
    }
  } finally {
    db.close()
  }
}
function measure(rows, l, r, traffic) {
  const batch = rows
    .filter((t) => t.traffic === traffic && overlap(l, r, t.a, t.b))
    .sort((x, y) => x.a - y.a)
  const unknown = { 播放: null, 订单: null, 千播成交: null }
  let cursor = l,
    plays = 0,
    orders = 0
  for (const t of batch) {
    if (t.a !== cursor || t.b > r) return { ...unknown, 状态: '重叠、跨界或缺段' }
    cursor = t.b
    plays += t.plays
    orders += t.orders
  }
  if (cursor !== r) return { ...unknown, 状态: '缺少完整时段' }
  return {
    播放: plays,
    订单: orders,
    千播成交: plays ? +((1000 * orders) / plays).toFixed(4) : null,
    状态: plays ? '可读' : '零播放不计算',
  }
}
function promotion({ boosts, periods, events }, data) {
  const stats = {
    五库版本: data.versions,
    五库测试: data.tests,
    加热记录: boosts.length,
    可对照: 0,
    受干扰: 0,
    待补: 0,
  }
  if (!boosts.length)
    return report(3, 'missing', '缺加热起止记录，无法锁定自然基线', stats, [
      '补加热起止、分流明细、改价和缺货记录；禁止用整片累计数据倒推',
    ])
  const issues = [],
    comparisons = [],
    interferences = [],
    todo = [],
    posts = new Map()
  const errors = []
  for (const [i, t] of periods.entries()) {
    if (!valid(t) || !['自然', '付费'].includes(t.traffic) || ![t.plays, t.orders].every(count)) {
      errors.push('分流 #' + (i + 1))
      continue
    }
    const k = key(t)
    if (!posts.has(k)) posts.set(k, [])
    posts.get(k).push({ ...t, a: stamp(t.start), b: stamp(t.end) })
  }
  const changes = []
  for (const [i, e] of events.entries()) {
    const a = stamp(e?.start),
      b = e?.end == null ? Infinity : stamp(e.end)
    if (!(a < b) || !text(e?.sku) || !text(e?.platform) || !['改价', '缺货'].includes(e.type)) {
      errors.push('干扰 #' + (i + 1))
      continue
    }
    changes.push({ ...e, a, b, index: i + 1 })
  }
  if (errors.length) {
    issues.push('明细格式异常，修复后再比较')
    for (const ref of errors) todo.push({ 定位: ref, 处理: '核实身份、起止时间、流量或计数' })
  }
  for (const [i, h] of boosts.entries()) {
    const ref = '加热 #' + (i + 1)
    if (!valid(h)) {
      stats.待补++
      todo.push({ 定位: ref, 处理: '补齐标识、归因与带时区的起止时间' })
      continue
    }
    const a = stamp(h.start),
      b = stamp(h.end),
      l = a - (b - a)
    const rows = posts.get(key(h)) || [],
      bound = rows.filter((t) => same(h, t))
    const flags = []
    if (rows.some((t) => !same(h, t, ['owner', 'sku', 'version']))) flags.push('同视频绑定冲突')
    if (
      boosts.some(
        (o, j) =>
          j !== i && valid(o) && key(o) === key(h) && overlap(l, b, stamp(o.start), stamp(o.end)),
      )
    )
      flags.push('与其他加热时段重叠')
    if (bound.some((t) => t.traffic === '付费' && (t.plays || t.orders) && overlap(l, a, t.a, t.b)))
      flags.push('基线期已有付费')
    for (const [label, start, end, traffic] of [
      ['加热前自然', l, a, '自然'],
      ['加热期自然', a, b, '自然'],
      ['加热期付费', a, b, '付费'],
    ]) {
      const result = measure(bound, start, end, traffic)
      comparisons.push({
        定位: ref,
        归属: h.owner,
        时段: label,
        开始: iso(start),
        结束: iso(end),
        ...result,
      })
      if (result.状态 !== '可读') flags.push(label + result.状态)
    }
    const hits = changes.filter((e) => same(h, e, ['sku', 'platform']) && overlap(l, b, e.a, e.b))
    for (const e of hits)
      interferences.push({
        定位: ref,
        来源: '干扰 #' + e.index,
        类型: e.type,
        干扰期: e.a < a && e.b > a ? '前后均有' : e.a < a ? '基线期' : '加热期',
        交集开始: iso(Math.max(l, e.a)),
        交集结束: iso(Math.min(b, e.b)),
      })
    if (hits.length) {
      flags.push('改价或缺货干扰')
      stats.受干扰++
    }
    if (h.eventsChecked !== true) flags.push('改价、缺货未核全')
    if (errors.length) flags.push('明细异常')
    if (flags.length) {
      stats.待补++
      todo.push({ 定位: ref, 处理: flags.join('、') })
    } else {
      stats.可对照++
      todo.push({ 定位: ref, 处理: 'AI 复核异常，人工决定是否续投' })
    }
  }
  if (stats.受干扰) issues.push('受干扰时段不直接归因于加热')
  if (stats.待补) issues.push('缺测、零播放和口径冲突不做效果判断')
  return report(
    3,
    stats.待补 ? 'blocked' : 'review',
    '加热 ' + boosts.length + ' 次，可对照 ' + stats.可对照 + '，受干扰 ' + stats.受干扰,
    stats,
    issues,
    todo,
    [
      { name: '自然与付费对照', rows: comparisons },
      { name: '改价与缺货交集', rows: interferences },
    ],
  )
}
function audit(input = {}, context = {}) {
  const op = { ...template().operations, ...input.operations }
  let ads, people
  try {
    if (![op.periods, op.boosts, op.events].every(Array.isArray)) throw Error()
    let data = { versions: 0, tests: 0, periods: [] }
    if (!op.periods.length && fs.existsSync(dbPath)) data = existing()
    ads = promotion({ ...op, periods: op.periods.length ? op.periods : data.periods }, data)
  } catch {
    ads = report(3, 'blocked', '加热明细或五库快照异常', {}, ['核对数组格式与五库权限'])
  }
  try {
    if (![op.people, op.receipts, op.cartChecks].every(Array.isArray)) throw Error()
    people = op.people.length
      ? follow(op.people, op.receipts, {}, op.cartChecks)
      : snapshot({ receipts: op.receipts, cartChecks: op.cartChecks })
  } catch {
    people = report(9, 'missing', '达人快照不可用', {}, ['检查 TK 项目及本机面板快照'])
  }
  return [ads, people]
}
if (require.main === module) {
  const child =
    process.argv[2] === '--panel' && process.permission && !process.permission.has('fs.write')
  console.log(JSON.stringify(child ? inspect(JSON.parse(fs.readFileSync(0, 'utf8'))) : audit()))
}
module.exports = { audit, template }
