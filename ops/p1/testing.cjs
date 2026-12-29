'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const media = require('../p0/media.cjs')
const text = (x) => (typeof x === 'string' ? x.trim() : '')
const key = (...args) => JSON.stringify(args)
const list = (x) => (Array.isArray(x) ? x : [])
const mapById = (rows) => new Map(rows.map((x) => [x.id, x]))
const table = (name, rows) => ({ name, rows })
const result = (id, status, summary, stats, issues, items = [], tables = []) => ({
  id,
  status,
  summary,
  stats,
  issues: issues.filter(Boolean),
  items,
  tables,
})
const template = () => ({
  testing: {
    sku: '',
    point: '',
    pairs: [],
    openings: [],
    retests: [],
    releases: [],
    orders: [],
    highPlays: null,
    lowPer1000: null,
  },
})
const root = path.resolve(__dirname, '../../../AI_Video_Workflow')

// Only catalog paths under the existing library are inspected. Input contains no file paths.
function exists(base, rel, video = false) {
  if (!text(rel)) return false
  let fd
  try {
    const file = fs.realpathSync(path.resolve(base, rel))
    if (!file.startsWith(base + path.sep) || !fs.statSync(file).isFile() || !fs.statSync(file).size)
      return false
    if (!video) return true
    fd = fs.openSync(file, 'r')
    const tag = Buffer.alloc(4)
    fs.readSync(fd, tag, 0, 4, 4)
    return tag.toString() === 'ftyp'
  } catch {
    return false
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}
function library(context) {
  const base = fs.realpathSync(context.testingRoot ?? root)
  const db = new DatabaseSync(path.join(base, '五库管理', '创作管理.sqlite3'), { readOnly: true })
  const d = {}
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    for (const tab of ['products', 'points', 'shoots', 'films']) {
      const rows = new Map()
      for (const name of ['catalog', 'notes']) {
        for (const r of db
          .prepare('SELECT id,entry FROM ' + name + ' WHERE tab=? ORDER BY id')
          .iterate(tab))
          rows.set(r.id, { ...rows.get(r.id), ...JSON.parse(r.entry), id: r.id })
      }
      d[tab] = [...rows.values()]
    }
    for (const name of ['versions', 'tests'])
      d[name] = db
        .prepare('SELECT id,entry FROM ' + name + ' ORDER BY id')
        .all()
        .map((r) => ({ ...JSON.parse(r.entry), id: r.id }))
  } finally {
    db.close()
  }
  for (const f of d.films) {
    f.local = exists(base, f.file, true)
    f.script = exists(base, f.scriptFile)
  }
  return d
}

function choices(t, d) {
  const products = mapById(d.products),
    points = mapById(d.points),
    sets = new Map()
  for (const s of d.shoots) {
    const sku = text(products.get(s.product)?.sku),
      point = points.get(s.point)
    if (!sku || point?.product !== s.product || !text(s.audience) || !text(s.scene)) continue
    if ((t.sku && t.sku !== sku) || (t.point && t.point !== s.point)) continue
    const group = key(sku, s.point),
      pair = key(s.audience, s.scene)
    if (!sets.has(group))
      sets.set(group, { sku, point: s.point, title: point.title, pairs: new Map() })
    const m = sets.get(group).pairs
    if (!m.has(pair)) m.set(pair, { audience: s.audience, scene: s.scene, leads: [] })
    if (text(s.lead)) m.get(pair).leads.push({ id: s.id, opening: s.lead })
  }
  const picked = [...sets.values()].sort((a, b) => b.pairs.size - a.pairs.size)[0]
  if (list(t.pairs).length) {
    const point = points.get(t.point)
    if (
      !text(t.sku) ||
      !text(t.point) ||
      (point && text(products.get(point.product)?.sku) !== t.sku)
    )
      return null
    const pairs = new Map()
    for (const p of t.pairs) {
      if (!text(p.audience) || !text(p.scene)) return null
      const id = key(text(p.audience), text(p.scene))
      pairs.set(id, {
        audience: text(p.audience),
        scene: text(p.scene),
        leads: picked?.pairs.get(id)?.leads ?? [],
      })
    }
    return pairs.size === 5 && t.pairs.length === 5
      ? { sku: t.sku, point: t.point, title: point?.title || t.point, pairs }
      : null
  }
  return picked
}

function applyOpenings(rows, openings, errors) {
  if (!Array.isArray(openings)) {
    errors.push('开场草稿须为数组')
    return 0
  }
  const slots = new Map(rows.map((r) => [r.编号, r]))
  const seen = new Set(),
    repeated = new Set()
  for (const p of openings) {
    if (seen.has(p?.slot)) repeated.add(p?.slot)
    seen.add(p?.slot)
  }
  let count = 0
  for (const [i, p] of openings.entries()) {
    const row = slots.get(p?.slot)
    const message = '开场补录第 ' + (i + 1) + ' 条'
    if (
      !row ||
      row.SKU !== p.sku ||
      row.卖点编号 !== p.point ||
      (p.pointTitle !== undefined && row.卖点 !== p.pointTitle) ||
      row.人群 !== p.audience ||
      row.场景 !== p.scene
    ) {
      errors.push(message + '与当前排期不符')
    } else if (repeated.has(p.slot)) {
      errors.push(message + '编号重复，未采用')
    } else if (row.开场参考) {
      errors.push(message + '已有开场参考，未覆盖')
    } else if (!text(p.opening)) {
      errors.push(message + '缺少草稿')
    } else {
      row.开场参考 = text(p.opening)
      row.来源 = '补录草稿，待审'
      count++
    }
  }
  return count
}

function plan(t, pick) {
  if (!pick || pick.pairs.size < 5)
    return result(7, 'missing', '不足五组人群场景', { 排期: 0 }, [
      '同一 SKU 和卖点下填 5 组不重复的人群与场景',
    ])
  const rows = [],
    changes = [],
    errors = []
  for (const [i, p] of [...pick.pairs.values()].slice(0, 5).entries()) {
    const group = String(i + 1).padStart(2, '0')
    for (const [j, letter] of [...'ABCD'].entries()) {
      const lead = p.leads[j]
      rows.push({
        编号: group + letter,
        SKU: pick.sku,
        卖点编号: pick.point,
        卖点: pick.title,
        人群: p.audience,
        场景: p.scene,
        基准: group + 'A',
        变化项: j ? '仅开场' : '基准',
        开场参考: lead?.opening || '',
        来源: lead?.id || 'AI 待拟',
        任务: ['定基准开场和正片', '只改首个动作', '只改首帧景别', '只改前三秒动作顺序'][j],
      })
    }
  }
  const drafts = applyOpenings(rows, t.openings === undefined ? [] : t.openings, errors)
  for (const [i, r] of list(t.retests).entries()) {
    const base = rows.find((x) => x.编号 === r.base)
    const change = Object.keys(r).filter((k) => k !== 'base')
    const field = { opening: '开场参考', audience: '人群', scene: '场景' }[change[0]]
    if (
      !base ||
      change.length !== 1 ||
      !field ||
      !text(r[change[0]]) ||
      !text(base[field]) ||
      text(r[change[0]]) === base[field]
    )
      errors.push('复测 ' + (i + 1) + ' 需基于已有值只改一项')
    else
      changes.push({
        ...base,
        编号: 'R' + (i + 1),
        基准: r.base,
        变化项: field,
        [field]: text(r[change[0]]),
        来源: '手填变体',
        任务: '其余条件沿用基准',
      })
  }
  const needs = rows.filter((x) => !x.开场参考).length
  return result(
    7,
    errors.length ? 'blocked' : 'review',
    '5 组 × 4 条，原参考 ' + (20 - needs - drafts) + '，补录草稿 ' + drafts + '，待拟 ' + needs,
    {
      组合池: pick.pairs.size,
      排期: rows.length,
      已有开场: 20 - needs - drafts,
      补录草稿: drafts,
      待拟开场: needs,
      复测: changes.length,
    },
    [...errors, '人群场景首轮分组。组内固定正片，只换开场，人工确认后拍摄。'],
    rows,
    [table('单项复测', changes)],
  )
}

const label = (s) =>
  text(s)
    .toLowerCase()
    .replace(/\s|色|壳/g, '')
    .replaceAll('闪粉', '闪')
function candidatePair(d, pick) {
  if (!pick) return []
  const product = d.products.find((p) => p.sku === pick.sku)
  if (
    !product ||
    !label(product.title) ||
    d.products.filter((p) => label(p.title) === label(product.title)).length !== 1
  )
    return []
  const matches = d.films.filter(
    (f) =>
      f.local &&
      f.script &&
      f.scriptKind === '成片文稿' &&
      label(f.product) === label(product.title) &&
      text(f.language) &&
      [...text(f.feature)].some(
        (_, i) => i + 1 < f.feature.length && pick.title.includes(f.feature.slice(i, i + 2)),
      ),
  )
  for (const a of matches) {
    const b = matches.find((f) => f.id !== a.id && f.file !== a.file && f.language === a.language)
    if (b)
      return [a, b].map((f) => ({
        成片: f.id,
        库内款名: f.product,
        候选SKU: pick.sku,
        卖点线索: f.feature,
        语言: f.language,
        文件: path.basename(f.file),
        文稿: path.basename(f.scriptFile),
        核验: '本地文件存在，未确认发布',
      }))
  }
  return []
}

function validDate(x) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(text(x)) &&
    Number.isFinite(Date.parse(x)) &&
    new Date(x).toISOString().slice(0, 10) === x
  )
}
function reconcile(t, d) {
  const films = mapById(d.films),
    versions = mapById(d.versions),
    products = mapById(d.products)
  const issues = [],
    seen = new Set(),
    orders = new Map(),
    releases = [],
    rejected = new Set()
  const tests = d.tests.slice(),
    first = tests.length
  let repeated = 0
  for (const [i, r] of list(t.releases).entries()) {
    const fingerprint = key(
      ...Object.keys(r)
        .sort()
        .map((k) => [k, r[k]]),
    )
    if (seen.has(fingerprint)) {
      repeated++
      continue
    }
    seen.add(fingerprint)
    const v = versions.get(r.version)
    const film = films.get(r.film)
    const matching = d.products.filter(
      (p) => text(p.sku) && label(p.title) && label(p.title) === label(film?.product),
    )
    if (
      !films.get(r.film)?.local ||
      !['sku', 'version', 'shop', 'post', 'account', 'platform', 'traffic', 'attr'].every(
        (k) => text(r[k]) && r[k] === text(r[k]),
      ) ||
      r.scriptOk !== true ||
      r.assetsOk !== true ||
      r.ordersComplete !== true ||
      (matching.length === 1 && matching[0].sku !== r.sku) ||
      (v &&
        ((v.film && v.film !== r.film) ||
          (text(v.sku) || text(products.get(v.product)?.sku)) !== r.sku))
    ) {
      issues.push({ 行: i + 1, 来源: '发布', 原因: '查成片、版本、SKU、脚本素材签核及订单完整性' })
      continue
    }
    if (!v) versions.set(r.version, { id: r.version, sku: r.sku, film: r.film })
    releases.push({ ...r, id: undefined, orders: 0 })
  }
  const identity = (o) => key(o.platform, o.shop, o.sku, o.post, o.account, o.traffic, o.attr)
  const byPost = new Map()
  for (const r of releases) {
    const id = identity(r)
    if (!byPost.has(id)) byPost.set(id, [])
    byPost.get(id).push(r)
  }
  for (const [i, o] of list(t.orders).entries()) {
    if (
      !['order', 'platform', 'shop', 'sku', 'post', 'account', 'traffic', 'attr'].every(
        (k) => text(o[k]) && o[k] === text(o[k]),
      ) ||
      !validDate(o.day)
    ) {
      issues.push({ 行: i + 1, 来源: '订单', 原因: '缺文本 ID、日期或归因字段' })
      continue
    }
    const k = key(o.platform, o.shop, o.order),
      fingerprint = key(identity(o), o.day)
    const old = orders.get(k)
    if (!old) orders.set(k, { o, fingerprint, row: i + 1 })
    else if (old.fingerprint === fingerprint) repeated++
    else rejected.add(k)
  }
  for (const [k, { o, row }] of orders) {
    const hits = (byPost.get(identity(o)) || []).filter((r) => r.start <= o.day && r.end >= o.day)
    if (rejected.has(k) || hits.length !== 1)
      issues.push({
        行: row,
        来源: '订单',
        原因: rejected.has(k) ? '同一订单归属冲突' : '无唯一发布记录或统计期不符',
      })
    else hits[0].orders++
  }
  // Never turn an incomplete or conflicted import into a zero-conversion diagnosis.
  if (!issues.length) tests.push(...releases)
  const p0 = media
    .audit(
      { media: { versions: [...versions.values()], products: d.products, tests } },
      { full: true },
    )
    .find((x) => x.id === 10)
  for (const q of p0.items) issues.push({ 行: q.row, 来源: '五库及补录', 原因: q.reason })
  if (p0.status === 'blocked' && !p0.items.length)
    issues.push({ 来源: '五库', 原因: '版本或测试数据格式异常' })
  const measured = [],
    linked = []
  for (const g of p0.groups || [])
    for (const v of g.videos) {
      const r = tests[v.row - 1]
      if (v.row > first && issues.length) continue
      const row = { ...r, sku: g.sku, per1000: v.per1000 }
      measured.push(row)
      if (v.row > first) linked.push(row)
    }
  return { issues, repeated, measured, linked }
}

function diagnostic(t, { measured, issues }) {
  const active =
    Number.isSafeInteger(t.highPlays) &&
    t.highPlays > 0 &&
    Number.isFinite(t.lowPer1000) &&
    t.lowPer1000 >= 0
  const totals = new Map(),
    rows = [],
    incomplete = new Set()
  let flagged = 0
  for (const x of measured) {
    const low =
      active &&
      x.plays >= t.highPlays &&
      x.per1000 !== null &&
      (1000 * x.orders) / x.plays <= t.lowPer1000
    if (low) flagged++
    const base = {
      平台: x.platform,
      账号类型: x.owner,
      流量: x.traffic,
      起始: x.start,
      截止: x.end,
      归因: x.attr,
    }
    rows.push({
      ...base,
      SKU: x.sku,
      版本: x.version,
      视频: x.post,
      播放: x.plays,
      订单: x.orders,
      千播订单: x.per1000,
      三秒留存率: Number.isFinite(x.r3) && x.r3 >= 0 && x.r3 <= 100 ? x.r3 : null,
      商品点击率:
        x.plays && Number.isSafeInteger(x.clicks) && x.clicks >= 0
          ? +((100 * x.clicks) / x.plays).toFixed(2)
          : null,
      提示: !x.plays
        ? '零播放'
        : !active
          ? '待设阈值'
          : low
            ? '高播放低成交，复核留存及点击'
            : '未触发',
    })
    if (!Number.isFinite(x.profit) || !/^[A-Z]{3}$/.test(x.currency) || !text(x.profitRule)) {
      incomplete.add(key(base, x.sku))
      continue
    }
    const group = { ...base, 币种: x.currency, 利润口径: x.profitRule },
      id = key(group)
    if (!totals.has(id)) totals.set(id, new Map())
    const m = totals.get(id)
    const z = m.get(x.sku) || {
      ...group,
      SKU: x.sku,
      贡献利润: 0,
      记录数: 0,
      scope: key(base, x.sku),
    }
    z.贡献利润 += x.profit
    z.记录数++
    m.set(x.sku, z)
  }
  const comparison = []
  for (const m of totals.values()) {
    const comparable = [...m.values()].filter((x) => !incomplete.has(x.scope))
    if (comparable.length >= 2)
      comparison.push(
        ...comparable
          .sort((a, b) => b.贡献利润 - a.贡献利润)
          .map(({ scope, ...x }) => ({ ...x, 贡献利润: +x.贡献利润.toFixed(2) })),
      )
  }
  return result(
    8,
    issues.length ? 'blocked' : !rows.length ? 'missing' : flagged || !active ? 'review' : 'ok',
    rows.length
      ? '有效记录 ' + rows.length + '，' + (active ? '触发复核 ' + flagged : '待设高低阈值')
      : '暂无有效发布测试',
    {
      有效记录: rows.length,
      零播放: rows.filter((x) => !x.播放).length,
      高播低转: flagged,
      可比利润行: comparison.length,
    },
    [
      issues.length && '异常批次暂不计入',
      !active && '按业务填写高播放、低千播订单阈值',
      flagged && 'AI 复查留存与点击，人工决定复测',
      !comparison.length && '跨款仅比较同统计期、归因、渠道、币种和利润口径',
    ],
    rows,
    [table('跨款贡献利润', comparison)],
  )
}

function registration(candidates, { issues, repeated, linked }) {
  const pairs = new Map()
  for (const r of linked) {
    if (!pairs.has(r.sku)) pairs.set(r.sku, { films: new Set(), posts: new Set() })
    const p = pairs.get(r.sku)
    p.films.add(r.film)
    p.posts.add(key(r.platform, r.post))
  }
  const ready = [...pairs.values()].some((p) => p.films.size >= 2 && p.posts.size >= 2)
  const sum = linked.reduce((n, r) => n + r.orders, 0)
  return result(
    12,
    issues.length
      ? 'blocked'
      : ready
        ? 'ok'
        : linked.length || candidates.length
          ? 'review'
          : 'missing',
    '成片候选 ' + candidates.length + '，新增有效记录 ' + linked.length + '，关联订单 ' + sum,
    {
      成片候选: candidates.length,
      补录有效: linked.length,
      关联订单: sum,
      重复忽略: repeated,
      异常: issues.length,
    },
    [
      !ready && '同款选两条真实发布视频，人工核脚本版本、素材和发布 ID',
      issues.length && '修正异常后整批重跑，不计入本次新增',
    ],
    linked.map((r) => ({
      SKU: r.sku,
      成片: r.film,
      脚本: r.version,
      视频: r.post,
      流量: r.traffic,
      订单: r.orders,
    })),
    [table('本地成片候选', candidates), table('导入异常', issues)],
  )
}

function audit(input = {}, context = {}) {
  const t = input.testing ?? {}
  if (
    !t ||
    typeof t !== 'object' ||
    Array.isArray(t) ||
    ['pairs', 'retests', 'orders', 'releases'].some(
      (k) =>
        k in t &&
        (!Array.isArray(t[k]) || t[k].some((r) => !r || typeof r !== 'object' || Array.isArray(r))),
    )
  )
    return [7, 8, 12].map((id) =>
      result(id, 'blocked', '测试输入格式错误', {}, ['检查 testing 各数组']),
    )
  let d
  try {
    d = library(context)
  } catch {
    return [7, 8, 12].map((id) => result(id, 'missing', '五库不可读', {}, ['核对五库路径及表结构']))
  }
  const pick = choices(t, d),
    data = reconcile(t, d)
  return [plan(t, pick), diagnostic(t, data), registration(candidatePair(d, pick), data)]
}
module.exports = { audit, template }
