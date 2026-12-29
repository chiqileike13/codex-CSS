'use strict'
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')

const dbPath = path.resolve(__dirname, '../../../AI_Video_Workflow/五库管理/创作管理.sqlite3')
const text = (v) => (typeof v === 'string' ? v.trim() : '')
const list = (v) => (Array.isArray(v) ? v : [])
const key = (...fields) => JSON.stringify(fields)
const index = (rows) => new Map(rows.map((r) => [r.id, r]))
const item = (id, status, summary, stats, issues = [], extra = {}) => ({
  id,
  status,
  summary,
  stats,
  issues: issues.filter(Boolean),
  items: [],
  ...extra,
})

const fields = [
  'assets',
  'shots',
  'links',
  'products',
  'versions',
  'tests',
  'films',
  'clips',
  'trials',
]
function template() {
  return { mediaPatch: Object.fromEntries(fields.map((k) => [k, []])) }
}
function overlay(data, patch, input) {
  const m = {}
  for (const field of fields) {
    const base =
      data[field] ?? (['clips', 'trials'].includes(field) ? input[field] : undefined) ?? []
    const add = patch[field] ?? []
    if (
      ![base, add].every(
        (a) =>
          Array.isArray(a) &&
          a.every((r) => r && typeof r === 'object' && (!Array.isArray(r) || field === 'links')),
      )
    )
      throw Error(field)
    if (field === 'clips' || field === 'trials') {
      m[field] = base.concat(add)
      continue
    }
    const rows = new Map()
    for (const batch of [base, add]) {
      const seen = new Set()
      for (const value of batch) {
        const row = Array.isArray(value)
          ? { shot: value[0], asset: value[1], role: value[2] }
          : value
        const id =
          field === 'links'
            ? key(row.shot, row.asset)
            : field === 'tests' && !row.id
              ? Symbol()
              : text(row.id)
        if (!id || seen.has(id) || (['versions', 'tests'].includes(field) && rows.has(id)))
          throw Error(field)
        seen.add(id)
        rows.set(id, { ...rows.get(id), ...row })
      }
    }
    m[field] = [...rows.values()]
  }
  return m
}

// Mirror the five-library server's catalog + notes overlay in a single read transaction.
function snapshot(filename) {
  const db = new DatabaseSync(filename, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    const m = {}
    for (const tab of ['shots', 'assets', 'products', 'films']) {
      const records = new Map()
      for (const table of ['catalog', 'notes']) {
        for (const { id, entry } of db
          .prepare('SELECT id,entry FROM ' + table + ' WHERE tab=? ORDER BY id')
          .iterate(tab))
          records.set(id, { ...records.get(id), ...JSON.parse(entry), id })
      }
      m[tab] = [...records.values()]
    }
    m.links = db.prepare('SELECT shot,asset,role FROM links ORDER BY shot,asset').all()
    for (const table of ['versions', 'tests'])
      m[table] = db
        .prepare('SELECT id,entry FROM ' + table + ' ORDER BY id')
        .all()
        .map((r) => ({ ...JSON.parse(r.entry), id: r.id }))
    return m
  } finally {
    db.close()
  }
}

function library(m) {
  const assets = index(m.assets),
    shots = index(m.shots)
  const licensed = m.assets.filter((a) => a.rights === '已授权').length
  const refs = m.assets.filter((a) => a.rights === '仅参考').length
  const pending = assets.size - refs - licensed
  const confirmed = new Set(),
    pairs = new Set(),
    conflicts = [],
    invalid = []
  const tasks = m.assets
    .filter((a) => !['已授权', '仅参考'].includes(a.rights))
    .map((a) => ({ asset: a.id, reason: '核授权' }))
  const todo = []
  function check(shot, asset, role, source, historical) {
    if (!shots.has(shot) || !assets.has(asset) || !['实际使用', '仅参考'].includes(role))
      invalid.push(source)
    if (role === '实际使用' && (assets.get(asset)?.rights !== '已授权' || historical === false)) {
      conflicts.push(source)
      tasks.push({ shot, asset, reason: source + ' 缺授权' })
    }
  }
  for (const [i, l] of m.links.entries()) {
    const [shot, asset, role] = Array.isArray(l) ? l : [l.shot, l.asset, l.role]
    const pair = key(shot, asset),
      where = '关联 ' + (i + 1)
    const n = invalid.length
    check(shot, asset, role, where)
    if (pairs.has(pair)) invalid.push(where)
    if (n === invalid.length) confirmed.add(shot)
    pairs.add(pair)
  }
  let gaps = 0,
    versionShots = 0
  for (const [i, v] of m.versions.entries()) {
    if (!list(v.shots).length || !text(v.point)) {
      gaps++
      todo.push({ version: v.id, reason: '缺分镜或卖点' })
    }
    for (const [j, s] of list(v.shots).entries()) {
      versionShots++
      if (!text(s.action) || !list(s.links).length || !shots.has(s.id)) {
        gaps++
        todo.push({ version: v.id, shot: s.id, reason: '缺动作、用途或分镜记录' })
      }
      for (const l of list(s.links)) {
        const [asset, role, , rights] = Array.isArray(l) ? l : [l.asset, l.role, null, l.rights]
        check(s.id, asset, role, '版本 ' + (i + 1) + ' 镜 ' + (j + 1), rights === '已授权')
      }
    }
  }
  // Suggestions are review candidates only. Never write them to links.
  const suggestions = new Set(),
    pendingShots = new Set()
  let usable = 0
  for (const a of m.assets)
    for (const s of list(a.suggest)) {
      const shot = Array.isArray(s) ? s[0] : s.shot
      const pair = key(shot, a.id)
      if (!shots.has(shot) || pairs.has(pair) || suggestions.has(pair)) continue
      suggestions.add(pair)
      pendingShots.add(shot)
      todo.push({ shot, asset: a.id, reason: a.rights === '已授权' ? '待确认用途' : '仅可参考' })
      if (a.rights === '已授权') usable++
    }
  const n = conflicts.length
  return [
    item(
      2,
      n ? 'blocked' : !assets.size ? 'missing' : pending ? 'review' : 'ok',
      n ? n + ' 处实际使用缺授权' : '已授权 ' + licensed + '，仅参考 ' + refs + '，待核 ' + pending,
      { 素材: assets.size, 已授权: licensed, 仅参考: refs, 待核: pending, 违规关联: n },
      [
        n && '暂停使用，核对当前与版本保存时的授权',
        ...conflicts.slice(0, 5),
        pending && '待核素材不得直接使用',
      ],
      { items: tasks },
    ),
    item(
      7,
      invalid.length || n
        ? 'blocked'
        : !shots.size
          ? 'missing'
          : gaps || !versionShots || pendingShots.size
            ? 'review'
            : 'ok',
      '分镜 ' + shots.size + '，已关联 ' + confirmed.size + '，候选 ' + suggestions.size + ' 对',
      {
        分镜: shots.size,
        已关联: confirmed.size,
        有候选分镜: pendingShots.size,
        候选对: suggestions.size,
        授权候选对: usable,
        版本: m.versions.length,
        版本分镜: versionShots,
        缺项: gaps,
        无效关联: invalid.length,
      },
      [
        n && '实际使用缺授权',
        ...invalid.slice(0, 5),
        gaps && '版本缺卖点、动作或素材用途',
        !versionShots && '暂无带分镜的脚本版本',
        pendingShots.size && '候选须逐镜确认用途和卖点匹配',
      ],
      { items: todo },
    ),
  ]
}

function trials(rows) {
  const missing = [],
    review = [],
    failed = [],
    styles = new Map()
  for (const r of rows) {
    if (!text(r.sku) || !text(r.model) || !text(r.color)) continue
    if (!styles.has(text(r.sku))) styles.set(text(r.sku), new Set())
    styles.get(text(r.sku)).add(key(text(r.model), text(r.color)))
  }
  const conflicts = []
  for (const [i, r] of rows.entries()) {
    if (!['sku', 'model', 'color', 'ref'].every((k) => text(r[k]))) missing.push(i + 1)
    else if (styles.get(text(r.sku)).size > 1) conflicts.push(i + 1)
    else if ([r.rightsOk, r.openingsOk, r.movementOk, r.sampleOk].includes(false))
      failed.push(i + 1)
    else if (
      !text(r.sample) ||
      ![r.rightsOk, r.openingsOk, r.movementOk, r.sampleOk].every((v) => v === true)
    )
      review.push(i + 1)
  }
  const pass = rows.length - missing.length - failed.length - review.length - conflicts.length
  return item(
    8,
    !rows.length
      ? 'missing'
      : missing.length || failed.length || conflicts.length
        ? 'blocked'
        : review.length
          ? 'review'
          : 'ok',
    rows.length ? '试镜 ' + rows.length + '，人工核准 ' + pass : '未提供款式锁定与试镜记录',
    {
      试镜: rows.length,
      缺字段: missing.length,
      款式冲突: conflicts.length,
      待复核: review.length,
      未通过: failed.length,
      已核准: pass,
    },
    [
      (!rows.length || missing.length) && '锁定 SKU、机型、颜色和参考图',
      conflicts.length && '同 SKU 出现不同机型或颜色',
      (!rows.length || review.length || failed.length) && '试一镜，人工核图权、开孔、开合与样片',
    ],
    {
      items: [
        ...missing.map((row) => ({ row, reason: '缺锁款字段' })),
        ...review.map((row) => ({ row, reason: '待复核' })),
        ...conflicts.map((row) => ({ row, reason: '同 SKU 款式冲突' })),
        ...failed.map((row) => ({ row, reason: '未通过' })),
      ],
    },
  )
}

const claimPattern =
  /承重|负重|载重|防摔|抗摔|跌落|耐摔|drop[ -]?(proof|test|resistan)|load[ -]?capacity|suporta\s+\d|antiqueda|anti[ -]queda|resistente a quedas|aguanta\s+\d|antica[ií]da|\d\s*(kg|lbs?|公斤|千克)/iu
function clips(films, rows) {
  const counts = {
    成片: films.length,
    镜头: rows.length,
    实拍: 0,
    实图剪辑: 0,
    生成镜头: 0,
    来源待核: 0,
    性能声明: 0,
    缺实测复核: 0,
  }
  const unknown = [],
    flagged = []
  // Film metadata cannot prove the origin of individual shots.
  for (const [i, r] of rows.entries()) {
    if (['实拍', '实图剪辑', '生成镜头'].includes(r.source)) counts[r.source]++
    else {
      counts.来源待核++
      unknown.push(i + 1)
    }
    if (
      !claimPattern.test(
        [r.claim, r.text, r.scriptText, r.voice, r.caption, ...list(r.claims)].join(' '),
      ) &&
      r.performance !== true
    )
      continue
    counts.性能声明++
    if (
      !text(r.sku) ||
      text(r.evidenceSku) !== text(r.sku) ||
      !text(r.evidence) ||
      r.evidenceOk !== true
    )
      flagged.push(i + 1)
  }
  counts.缺实测复核 = flagged.length
  const candidates = films.flatMap((f, i) =>
    claimPattern.test([f.title, f.feature, f.description, f.scriptText].join(' ')) ? [i + 1] : [],
  )
  counts.成片疑似声明 = candidates.length
  const registered = new Set(films.map((f) => f.id)),
    pairs = new Set(),
    covered = new Set(),
    gaps = []
  if (films.length) {
    for (const [i, r] of rows.entries()) {
      const k = key(r.film, r.shot)
      if (!registered.has(r.film) || !text(r.shot) || pairs.has(k)) {
        gaps.push({ row: i + 1, reason: '成片、镜号缺失或重复' })
        continue
      }
      pairs.add(k)
      covered.add(r.film)
    }
    for (const f of films)
      if (!covered.has(f.id)) gaps.push({ film: f.id, reason: '缺逐镜来源清单' })
  }
  counts.无镜头清单 = films.length - covered.size
  return item(
    9,
    flagged.length
      ? 'blocked'
      : !rows.length
        ? 'missing'
        : unknown.length || candidates.length || gaps.length
          ? 'review'
          : 'ok',
    rows.length
      ? '镜头 ' + rows.length + '，缺实测复核 ' + flagged.length
      : '成片 ' + films.length + '，缺逐镜来源记录',
    counts,
    [
      (!rows.length || unknown.length) && '逐镜标实拍、实图剪辑或生成镜头',
      gaps.length && '按成片 ID 和镜号补清单，核对是否漏镜',
      candidates.length && '成片文本疑似性能声明 ' + candidates.length + ' 条，逐镜核对',
      flagged.length && '性能声明需同 SKU 实测证据和人工复核',
    ],
    {
      items: [
        ...gaps,
        ...unknown.map((row) => ({ row, reason: '镜头来源待核' })),
        ...flagged.map((row) => ({ row, reason: '缺实测复核' })),
        ...candidates.map((row) => ({ film: films[row - 1].id, reason: '成片疑似性能声明' })),
      ],
    },
  )
}

function isDate(s) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  )
}
function attribution(m, full) {
  const versions = index(m.versions),
    products = index(m.products)
  const posts = new Map(),
    windows = new Map(),
    invalid = new Map(),
    groups = new Map()
  function reject(i, why) {
    invalid.set(i + 1, why)
  }
  for (const [i, t] of m.tests.entries()) {
    const v = versions.get(t.version),
      p = products.get(v?.product)
    const sku = text(v?.sku) || text(p?.sku)
    if (
      !v ||
      !sku ||
      (text(p?.sku) && sku !== text(p.sku)) ||
      (t.sku !== undefined && text(t.sku) !== sku)
    )
      reject(i, '版本或 SKU 不匹配')
    else if (
      !['version', 'post', 'platform', 'account', 'attr'].every(
        (k) => text(t[k]) && text(t[k]) === t[k],
      ) ||
      !['自营', '达人'].includes(t.owner) ||
      !['自然', '付费'].includes(t.traffic)
    )
      reject(i, '缺标识或流量未拆分')
    else if (
      !isDate(t.start) ||
      !isDate(t.end) ||
      t.start > t.end ||
      ![t.plays, t.orders].every((n) => Number.isSafeInteger(n) && n >= 0)
    )
      reject(i, '日期或计数无效')
    else {
      const post = key(t.platform, t.account, t.post),
        binding = key(t.owner, t.version, sku)
      if (!posts.has(post)) posts.set(post, { binding, ids: [], bad: false })
      const entry = posts.get(post)
      entry.ids.push(i)
      if (entry.binding !== binding) entry.bad = true
      const window = key(post, t.traffic, t.attr)
      if (!windows.has(window)) windows.set(window, [])
      windows.get(window).push({ i, t, sku })
    }
  }
  for (const p of posts.values()) if (p.bad) for (const i of p.ids) reject(i, '同视频绑定冲突')
  for (const batch of windows.values()) {
    let last
    for (const cur of batch.sort((a, b) => a.t.start.localeCompare(b.t.start))) {
      if (last && cur.t.start <= last.t.end) {
        reject(cur.i, '统计期重叠')
        reject(last.i, '统计期重叠')
      }
      if (!last || last.t.end < cur.t.end) last = cur
    }
    for (const { i, t, sku } of batch) {
      if (invalid.has(i + 1)) continue
      const { owner, traffic, version, start, end, platform, attr } = t
      // Zero-play observations must never contribute orders to a measured group.
      const id = key(sku, version, owner, traffic, platform, start, end, attr, t.plays === 0)
      if (!groups.has(id))
        groups.set(id, {
          sku,
          version,
          owner,
          traffic,
          platform,
          start,
          end,
          attr,
          rows: [],
          plays: 0,
          orders: 0,
        })
      const g = groups.get(id)
      g.rows.push(i + 1)
      g.plays += t.plays
      g.orders += t.orders
    }
  }
  const rate = (g) => (g.plays ? +((1000 * g.orders) / g.plays).toFixed(4) : null)
  const valid = [...groups.values()].map((g) => {
    const record = { ...g, per1000: rate(g) }
    if (full)
      record.videos = g.rows.map((row) => {
        const t = m.tests[row - 1]
        return { row, post: t.post, plays: t.plays, orders: t.orders, per1000: rate(t) }
      })
    return record
  })
  return item(
    10,
    !m.tests.length ? 'missing' : invalid.size ? 'blocked' : 'ok',
    '测试 ' + m.tests.length + '，可比组 ' + valid.length + '，隔离 ' + invalid.size,
    { 版本: m.versions.length, 测试: m.tests.length, 可比组: valid.length, 隔离: invalid.size },
    [!m.tests.length && '待录入脚本版本及分流数据', ...new Set(invalid.values())],
    { groups: valid, items: [...invalid].map(([row, reason]) => ({ row, reason })) },
  )
}

function audit(input = {}, context = {}) {
  let data = input.media
  if (data === undefined) {
    try {
      data = snapshot(context.mediaDb ?? dbPath)
    } catch {
      const unavailable = (id) =>
        item(id, 'missing', '无法读取五库快照', {}, ['检查五库路径、权限或表结构'])
      const reports = audit({ ...input, media: {} })
      return reports.map((r) => ([8, 9].includes(r.id) ? r : unavailable(r.id)))
    }
  }
  try {
    if (
      !data ||
      Array.isArray(data) ||
      typeof data !== 'object' ||
      (input.mediaPatch !== undefined &&
        (!input.mediaPatch ||
          typeof input.mediaPatch !== 'object' ||
          Array.isArray(input.mediaPatch)))
    ) {
      throw Error('media')
    }
    const m = overlay(data, input.mediaPatch ?? {}, input)
    return [...library(m), trials(m.trials), clips(m.films, m.clips), attribution(m, context.full)]
  } catch (e) {
    return [2, 7, 8, 9, 10].map((id) =>
      item(id, 'blocked', '五库补录格式错误', {}, [
        (fields.includes(e.message) ? e.message + ' ' : '') + '检查数组、必填 ID 及重复记录',
      ]),
    )
  }
}
module.exports = { audit, template }
