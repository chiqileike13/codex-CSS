'use strict'
const fs = require('node:fs')
const path = require('node:path')
const theme = path.resolve(__dirname, '../../../shop/theme')
const template = () => ({ store: { events: [], checks: [] } })
const text = (x) => typeof x === 'string' && x.trim() !== '' && x === x.trim()
const money = (n) => Number.isSafeInteger(n) && n >= 0
const code = (s) => typeof s === 'string' && /^[A-Z]{3}$/.test(s)
const read = (file) => fs.readFileSync(file, 'utf8')

// Parse literal declarations only. Never execute the storefront bundle.
function dictionary(source, files = []) {
  const lang = /\bconst\s+languages\s*=\s*\[([^\]]+)\]/.exec(source)?.[1]
  const encoded = /\bconst\s+table\s*=\s*("(?:[^"\\]|\\.)*")\s*\.split\(/.exec(source)?.[1]
  if (!lang || !encoded) throw Error('locale')
  const languages = lang.split(',').map((x) => /^\s*['"]([a-z]{2})['"]\s*$/.exec(x)?.[1])
  if (
    languages[0] !== 'en' ||
    languages.some((x) => !x) ||
    new Set(languages).size !== languages.length
  )
    throw Error('languages')
  const rows = JSON.parse(encoded)
    .split(/\r?\n/)
    .map((s) => s.split('|'))
  const byKey = new Map(),
    byEnglish = new Map(),
    refs = new Set(),
    items = []
  const note = (loc, language, reason) => items.push({ 定位: loc, 语言: language, 处理: reason })
  for (const [i, row] of rows.entries()) {
    const [key, en] = row,
      loc = '词表 #' + (i + 1)
    if (!text(key) || row.length !== languages.length + 1) note(loc, '全部', '检查键名和列数')
    const prior = byKey.get(key),
      origin = byEnglish.get(en)
    if (prior !== undefined) {
      const conflict = languages.filter((_, j) => rows[prior][j + 1] !== row[j + 1])
      note(
        '词表 #' + (prior + 1) + ' / #' + (i + 1),
        conflict.join('、') || '全部',
        conflict.length ? '重复键译文冲突' : '重复键',
      )
    } else if (origin !== undefined && en?.length > 3) {
      const conflict = languages.filter((_, j) => rows[origin][j + 1] !== row[j + 1])
      if (conflict.length)
        note(
          '词表 #' + (origin + 1) + ' / #' + (i + 1),
          conflict.join('、'),
          '同一英文对应多种译文',
        )
    }
    byKey.set(key, i)
    if (!byEnglish.has(en)) byEnglish.set(en, i)
    for (const [j, l] of languages.entries()) {
      const value = row[j + 1]?.trim()
      if (!value) note(loc, l, '缺译')
      else if (j && value === en && /[A-Za-z]{3}/.test(en)) note(loc, l, '同文候选，AI 复核')
    }
  }
  let unresolved = 0
  for (const src of [source, ...files]) {
    for (const m of src.matchAll(/(?:\bdata-t\s*=\s*|\banbText\(\s*)["']([^"']+)["']/g)) {
      if (m[1].includes('{{')) continue
      refs.add(m[1])
    }
    for (const m of src.matchAll(/\banbText\(\s*\[([^\]]+)\]/g))
      for (const v of m[1].matchAll(/['"]([^'"]+)['"]/g)) refs.add(v[1])
    const sets = new Map(
      [...src.matchAll(/\bassign\s+(\w+)\s*=\s*['"]([^'"]+)['"]\s*\|\s*split:\s*['"],['"]/g)].map(
        (m) => [m[1], m[2].split(',')],
      ),
    )
    const loops = new Map([...src.matchAll(/\bfor\s+(\w+)\s+in\s+(\w+)/g)].map((m) => [m[1], m[2]]))
    for (const m of src.matchAll(/\bdata-t\s*=\s*["']{{\s*(\w+)\s*}}["']/g)) {
      const values = sets.get(loops.get(m[1]))
      if (values) for (const value of values) refs.add(value)
      else unresolved++
    }
  }
  for (const k of refs)
    if (!byKey.has(k)) note('引用 #' + ([...refs].indexOf(k) + 1), '全部', '引用缺键')
  if (unresolved) note('动态引用 ' + unresolved + ' 处', '全部', '人工核动态键')
  const number = (reason) => items.filter((r) => r.处理 === reason).length
  return {
    items,
    stats: {
      语种: languages.length,
      词条: rows.length,
      唯一键: byKey.size,
      引用键: refs.size,
      缺译: number('缺译'),
      缺键: number('引用缺键'),
      冲突键: number('重复键译文冲突'),
      同文候选: number('同文候选，AI 复核'),
    },
  }
}
function current() {
  const files = fs
    .globSync(['**/*.liquid', 'assets/*.js'], { cwd: theme })
    .filter((f) => path.basename(f) !== 'locale.js')
  return dictionary(
    read(path.join(theme, 'assets/locale.js')),
    files.map((f) => read(path.join(theme, f))),
  )
}
const types = new Map([
  ['add_to_cart', '加购'],
  ['product_added_to_cart', '加购'],
  ['begin_checkout', '结账'],
  ['checkout_started', '结账'],
  ['purchase', '购买'],
  ['checkout_completed', '购买'],
])
function funnel(events, checks) {
  if (!Array.isArray(events) || !Array.isArray(checks)) throw Error('events')
  const items = [],
    seen = new Map(),
    orders = new Map(),
    invalid = new Set(),
    payments = new Map()
  let dup = 0
  const warn = (loc, reason) => items.push({ 定位: loc, 处理: reason })
  for (const [i, e] of events.entries()) {
    const stage = types.get(e?.type),
      at = Date.parse(e?.at)
    const loc = '事件 #' + (i + 1)
    if (
      !stage ||
      !text(e.id) ||
      !text(e.session) ||
      !Number.isFinite(at) ||
      !/(Z|[+-]\d\d:\d\d)$/.test(e.at) ||
      (stage === '购买' && !text(e.order))
    ) {
      warn(loc, '补事件、会话、时区时间或订单')
      continue
    }
    const sig = JSON.stringify([stage, e.session, e.order, e.currency, e.amountMinor])
    const prior = seen.get(e.id),
      order = stage === '购买' ? orders.get(e.order) : null
    if (prior || order) {
      if ((prior && (prior.sig !== sig || prior.at !== at)) || (order && order.sig !== sig)) {
        warn(loc, '事件或订单标识冲突，隔离复核')
        for (const r of [order, prior]) if (r) invalid.add(r)
        if (e.order) invalid.add(e.order)
      } else dup++
      continue
    }
    const row = { e, stage, at, sig, loc }
    seen.set(e.id, row)
    if (stage === '购买') orders.set(e.order, row)
  }
  for (const [i, c] of checks.entries()) {
    const loc = '核款 #' + (i + 1)
    if (!text(c?.order) || !orders.has(c.order)) {
      warn(loc, '未匹配购买')
      continue
    }
    if (payments.has(c.order)) {
      warn(loc, '核款记录重复')
      payments.set(c.order, null)
    } else payments.set(c.order, c)
  }
  const stages = ['加购', '结账', '购买'],
    sessions = new Map(),
    counts = [0, 0, 0],
    unique = stages.map(() => new Set())
  let verified = 0
  for (const row of [...seen.values()].sort((x, y) => x.at - y.at)) {
    if (invalid.has(row) || invalid.has(row.e.order)) continue
    const { e, stage, loc } = row,
      i = stages.indexOf(stage)
    counts[i]++
    unique[i].add(e.session)
    const progress = sessions.get(e.session) || 0
    if (progress === i) sessions.set(e.session, i + 1)
    if (i !== 2) continue
    const c = payments.get(e.order)
    if (
      !c ||
      !code(e.currency) ||
      !money(e.amountMinor) ||
      !code(c.currency) ||
      !money(c.paidMinor)
    )
      warn(loc, '补成交币种与人工实付凭据')
    else if (c.currency !== e.currency) warn(loc, '币种不一致，人工核实')
    else if (c.paidMinor !== e.amountMinor) warn(loc, '实付金额不一致')
    else if (c.confirmed !== true) warn(loc, '待人工确认实付')
    else verified++
  }
  const rows = stages.map((阶段, i) => ({
    阶段,
    去重事件: counts[i],
    独立会话: unique[i].size,
    按序到达: [...sessions.values()].filter((n) => n > i).length,
  }))
  return {
    items,
    rows,
    stats: {
      加购: counts[0],
      结账: counts[1],
      购买: counts[2],
      去重: dup,
      实付已核: verified,
      待核款: counts[2] - verified,
    },
  }
}
function audit(input = {}, context = {}) {
  const op = { ...template().store, ...input.store },
    issues = [],
    items = [],
    stats = {},
    tables = []
  try {
    const d = current()
    Object.assign(stats, d.stats)
    items.push(...d.items)
    if (d.items.length) issues.push('AI 复核词表候选，重复键需统一')
  } catch {
    issues.push('主题词表缺失或结构改变')
  }
  try {
    const f = funnel(op.events, op.checks)
    stats.导入事件 = op.events.length
    if (op.events.length) Object.assign(stats, f.stats)
    items.push(...f.items)
    if (op.events.length) tables.push({ name: '去重漏斗', rows: f.rows })
    else issues.push('缺事件导出，无法判断实际转化')
    if (f.items.length) issues.push('人工核对异常事件、币种和实付')
  } catch {
    issues.push('检查事件与核款输入结构')
  }
  const status =
    !stats.语种 ||
    stats.导入事件 === undefined ||
    stats.冲突键 ||
    stats.缺键 ||
    stats.缺译 ||
    stats.待核款
      ? 'blocked'
      : issues.length
        ? 'review'
        : 'ok'
  return [
    {
      id: 10,
      status,
      summary:
        (stats.语种 ? stats.语种 + ' 语 ' + stats.词条 + ' 条，冲突键 ' + stats.冲突键 : '缺词表') +
        (op.events?.length && stats.购买 !== undefined
          ? '，购买 ' + stats.购买 + ' 笔'
          : '，缺漏斗事件'),
      stats,
      issues,
      items,
      tables,
    },
  ]
}
module.exports = { audit, template, dictionary, funnel }
