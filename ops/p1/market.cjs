'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const clean = (s) => (typeof s === 'string' ? s.trim() : '')
const fold = (s) =>
  clean(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ')
const unique = (a) => [...new Set(a)]
const valid = (x) => Number.isFinite(x) && x > 0
const percent = (n, d) => (d > 0 ? Math.round((n / d) * 10000) / 100 : null)
const iso = (s) =>
  /^\d{4}-\d{2}-\d{2}$/.test(clean(s)) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s &&
  Date.parse(s) <= Date.now()
const keyOf = (...a) => createHash('sha256').update(JSON.stringify(a)).digest('hex').slice(0, 20)
const row = (id, status, summary, stats, issues = [], items = [], tables = []) => ({
  id,
  status,
  summary,
  stats,
  issues: issues.slice(0, 30),
  items: items.slice(0, 10000),
  tables,
})
const template = () => ({
  market: { evidence: [], searchTerms: [], searchBatches: [], rules: {}, quotes: [] },
})
function local() {
  const h = require('../../market-handoff.cjs')
  const reports = []
  // 同 P0 交接核验。读取原始低星、搜索标签和货源字段，不执行同步或采集。
  for (const a of [h.categories, h]) {
    const root = a.directory()
    const m = JSON.parse(
      fs.readFileSync(path.join(root, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''),
    )
    for (const k of a.siteKeys) {
      const meta = m.sites[k],
        report = a.ids[k],
        site = a === h ? k : 'BR'
      if (
        !m.revision ||
        meta.reportId !== report ||
        meta.json !== k + '.json' ||
        (meta.country && meta.country !== site)
      )
        throw Error('报告索引变化')
      const raw = fs.readFileSync(path.join(root, meta.json))
      if (a.hash(raw) !== meta.jsonSha256) throw Error('报告校验失败')
      const d = JSON.parse(raw.toString().replace(/^\uFEFF/, ''))
      if (
        d.products.length !== meta.products ||
        meta.schemaVersion !== d.schemaVersion ||
        (meta.poolVersion != null && meta.poolVersion !== d.poolVersion) ||
        d.products.some((p) => !clean(p.id) || (p.country && p.country !== site))
      )
        throw Error('报告版本或范围变化')
      reports.push({ report, site, d })
    }
  }
  return reports
}
// V17 extra17 的评分边界。仅取评论正文，去掉分页和没有评分的页面摘要。
function fromPanel(s) {
  const text = clean(s).replace(/\r/g, '').split('吐槽点').pop()
  const marks = [
    ...text.matchAll(
      /(?:^|\n)([1-5])\s*\/\s*5\n(?:(?!评论时间：)[^])*?评论时间：(\d{4}-\d{2}-\d{2} [\d:]+)/g,
    ),
  ]
  return marks.map((m, i) => [
    +m[1],
    m[2],
    text
      .slice(m.index + m[0].length, marks[i + 1]?.index)
      .split(/\n1\n2(?:\n|$)/)[0]
      .trim(),
  ])
}
const labels = [
  ['电池或续航', ['bateria', 'battery', 'batteries', 'charge', 'charging', 'carga']],
  [
    '动力或功能',
    ['fuerza', 'potencia', 'forca', 'power', 'weak', 'torque', 'drill', 'funciona', 'work'],
  ],
  [
    '尺寸或适配',
    ['tamanho', 'encaix', 'nao cabe', 'does not fit', 'too small', 'too big', 'no queda', 'medida'],
  ],
  [
    '损坏或耐用性',
    ['quebr', 'derret', 'defeito', 'broken', 'broke', 'damaged', 'roto', 'danado', 'quebrado'],
  ],
  [
    '配送或缺件',
    ['delivery', 'package', 'missing', 'entrega', 'faltando', 'no llego', 'incompleto', 'paquete'],
  ],
]
const evidenceHints = new Map([
  ['材质/重量宣传不符', '核材料单，裸品与整箱分别称重并拍秤读数。'],
  ['配送或缺件', '按装箱单逐件清点，对照封箱和收货记录。'],
  ['动力或功能', '同型号同工况记录使用动作与结果，注明电源条件。'],
  ['晃动/弯曲/承重安全', '核同型号检测报告与适用条件，缺证据不作承重承诺。'],
  ['发货规格/型号与宣传不符', '对照所选变体、出库条码和到货铭牌。'],
  ['损坏或耐用性', '核使用条件、破损位置和售后原因，分清运输损坏。'],
  ['电池或续航', '核电池型号、负载和起止电量，留存连续计时记录。'],
  ['锁止/收合操作问题', '记录锁止和收合动作，核说明书与收纳尺寸。'],
  ['未收货/运输延迟', '核承诺时效与物流签收时间，转履约排查。'],
  ['损坏/包装保护', '留存外箱、缓冲层与货损位置对照图。'],
  ['退货退款及售后', '核退货原因与退款时间，转售后排查。'],
  ['缺件/说明书', '逐款核配件数量和当地语言说明书。'],
  ['尺寸或适配', '用尺与目标设备同框，核尺寸、孔位和开合。'],
])
function evidence(reports, x) {
  const rows = new Map(),
    issues = [],
    tally = new Map()
  let low = 0,
    blank = 0,
    duplicates = 0,
    matched = 0,
    accepted = 0
  for (const { report, site, d } of reports) {
    const dict = (d.vocConfig?.rules || []).map((r) => [r.label, r.keywords || []]).concat(labels)
    function take(product, stars, time, body, source) {
      if (!Number.isInteger(stars) || stars < 1 || stars > 3) return
      low++
      const text = fold(body)
      if (!text) {
        blank++
        return
      }
      const review = keyOf(report, site, product, time, stars, text)
      if (rows.has(review)) {
        duplicates++
        return
      }
      const tags = unique(
        dict
          .filter(([label, words]) => label && words.some((w) => fold(w) && text.includes(fold(w))))
          .map(([label]) => label),
      )
      if (tags.length) matched++
      for (const tag of tags) tally.set(tag, (tally.get(tag) || 0) + 1)
      rows.set(review, { review, report, site, product, stars, time, source, tags, tests: [] })
    }
    for (const p of d.products)
      for (const r of p.lowStarReviews || [])
        take(p.id, +r[0], report === 3 ? r[1] : r[2], r[3], 'lowStarReviews')
    for (const p of Object.values(d.fmResearch?.records || {}))
      for (const [n, t, s] of fromPanel(p.voc?.text)) take(p.id, n, t, s, 'fmResearch.voc')
  }
  const seen = new Set()
  for (const e of x.evidence) {
    const r = rows.get(clean(e.review))
    const sku = clean(e.sku),
      claim = clean(e.claim),
      proof = clean(e.proof),
      result = clean(e.result)
    if (
      !r ||
      !sku ||
      !claim ||
      !proof ||
      !iso(e.testedAt) ||
      !['pass', 'fail', 'unclear'].includes(result) ||
      e.confirmed !== true
    ) {
      issues.push('实测未核全或评论不存在 ' + clean(e.review))
      continue
    }
    const id = keyOf(e.review, sku, claim, proof, e.testedAt, result)
    if (seen.has(id)) continue
    seen.add(id)
    r.tests.push({ sku, claim, proof, testedAt: e.testedAt, result })
    if (result === 'pass') accepted++
    else issues.push(sku + ' 试验未通过或待复测')
  }
  const items = [...rows.values()]
  const tested = items.filter((r) => r.tests.length).length
  return row(
    1,
    !items.length
      ? 'missing'
      : issues.length || tested !== items.length || !accepted
        ? 'review'
        : 'ok',
    items.length + ' 条可读低星，' + matched + ' 条有主题线索，关联实测 ' + tested + ' 条',
    {
      低星: low,
      空正文: blank,
      重复: duplicates,
      有效: items.length,
      主题命中: matched,
      待判读: items.length - matched,
      已关联实测: tested,
      实测通过: accepted,
    },
    issues,
    items,
    [
      {
        name: '低星主题候选',
        rows: [...tally]
          .map(([主题, 命中数]) => ({
            主题,
            命中数,
            建议核实: evidenceHints.get(主题) || '先回查原评价与同款实物。',
          }))
          .sort((a, b) => b.命中数 - a.命中数),
      },
    ],
  )
}
// 只提供候选，不向任何平台发起关键词请求。
const suggestions = {
  1: ['capa com suporte para tablet', 'capa protetora para notebook'],
  3: ['escada telescópica', 'escada articulada', 'escada extensível'],
  22: ['parafusadeira sem fio', 'chave de impacto a bateria', 'esmerilhadeira angular'],
  23: ['rotomartillo inalámbrico', 'pistola de impacto', 'amoladora angular'],
  24: ['cordless hammer drill', 'battery impact wrench', 'cordless angle grinder'],
}
function search(reports, x) {
  const issues = [],
    items = [],
    terms = [],
    batches = [],
    historical = [],
    plans = new Map()
  for (const { report, site, d } of reports) {
    const metric = report < 22 ? 'sales28' : 'salesMonth'
    const bands = (d.categoryConfig?.priceBands || []).map((b) => ({ ...b, sales: 0 }))
    const ids = new Set(),
      known = new Set(),
      coverage = new Map()
    for (const p of d.products) {
      if (ids.has(p.id)) continue
      ids.add(p.id)
      const hits = unique((p.matchedSearchTerms || []).map(fold).filter(Boolean))
      for (const term of hits) {
        known.add(term)
        const entry = coverage.get(term) || { report, site, term, hits: 0, exclusive: 0 }
        entry.hits++
        if (hits.length === 1) entry.exclusive++
        coverage.set(term, entry)
      }
      if (!valid(p.priceMin) || !valid(p[metric])) continue
      const band = bands.find(
        (b) =>
          p.priceMin >= b.minInclusive && (b.maxExclusive == null || p.priceMin < b.maxExclusive),
      )
      if (band) band.sales += p[metric]
    }
    historical.push(...coverage.values())
    const ranked = bands.sort((a, b) => b.sales - a.sales)
    const lead = ranked[0]?.sales && ranked[0].sales !== ranked[1]?.sales ? ranked[0] : null
    const state = {
      report,
      site,
      metric,
      knownTerms: known.size,
      leadBand: lead?.label ?? null,
      leadSales: lead?.sales ?? null,
      batches: 0,
      stop: false,
    }
    items.push(state)
    const add = (s) => {
      if (fold(s) && !known.has(fold(s))) {
        terms.push({ report, site, term: clean(s) })
        known.add(fold(s))
      }
    }
    for (const s of suggestions[report] || []) add(s)
    plans.set(report, { state, ids, lead, add, streak: 0 })
  }
  const lookup = (b) => {
    const p = plans.get(b.report)
    if (!p || p.state.site !== b.site) {
      issues.push('报告与站点不符')
      return null
    }
    return p
  }
  for (const b of x.searchTerms) lookup(b)?.add(b.term)
  const limits = x.rules
  const ready =
    limits.confirmed === true &&
    Number.isFinite(limits.newPct) &&
    limits.newPct >= 0 &&
    limits.newPct <= 100 &&
    valid(limits.leadPct) &&
    limits.leadPct <= 100 &&
    Number.isSafeInteger(limits.rounds) &&
    limits.rounds >= 1 &&
    Number.isSafeInteger(limits.minRows) &&
    limits.minRows >= 1
  const seen = new Map(),
    invalid = new Set()
  for (const b of x.searchBatches) {
    const p = lookup(b)
    if (!p) continue
    const { lead, state, ids } = p
    const fail = () => {
      invalid.add(state.report)
      issues.push(state.site + ' 批次冲突或缺字符串 ID、搜索词、有效商品行')
    }
    if (
      !clean(b.batch) ||
      !clean(b.term) ||
      !Array.isArray(b.rows) ||
      !b.rows.length ||
      b.rows.some((r) => !clean(r?.id))
    ) {
      fail()
      continue
    }
    const token = keyOf(b.report, b.site, b.batch.trim()),
      stamp = keyOf(fold(b.term), b.rows.map((r) => [r.id.trim(), r.price]).sort())
    if (seen.has(token)) {
      if (seen.get(token) !== stamp) fail()
      continue
    }
    seen.set(token, stamp)
    const prices = new Map()
    for (const r of b.rows) {
      const id = r.id.trim()
      if (prices.has(id) && prices.get(id) !== r.price) prices.set(id, null)
      else prices.set(id, r.price)
    }
    let added = 0,
      leadRows = 0,
      unknown = 0
    for (const [id, price] of prices) {
      if (!ids.has(id)) {
        added++
        ids.add(id)
      }
      if (!valid(price)) unknown++
      else if (
        lead &&
        price >= lead.minInclusive &&
        (lead.maxExclusive == null || price < lead.maxExclusive)
      )
        leadRows++
    }
    const n = prices.size
    const qualifies =
      ready &&
      lead &&
      !unknown &&
      n >= limits.minRows &&
      added * 100 <= limits.newPct * n &&
      leadRows * 100 >= limits.leadPct * n
    p.streak = qualifies ? p.streak + 1 : 0
    state.batches++
    state.stop = ready && p.streak >= limits.rounds
    batches.push({
      report: b.report,
      site: b.site,
      batch: b.batch,
      term: b.term,
      distinct: n,
      added,
      newPct: percent(added, n),
      leadRows,
      leadPct: lead ? percent(leadRows, n) : null,
      unknownPrices: unknown,
      streak: p.streak,
    })
  }
  for (const item of items) if (invalid.has(item.report)) item.stop = false
  const stops = items.filter((r) => r.stop).length
  if (!ready) issues.push('停搜阈值未确认，不作停搜判断')
  if (!batches.length) issues.push('缺连续导出批次，不以历史重叠率替代新增率')
  return row(
    4,
    issues.length || stops ? 'review' : 'ok',
    terms.length + ' 个候选词，' + batches.length + ' 个批次，' + stops + ' 份报告可考虑停搜',
    {
      主力价带: items.filter((x) => x.leadBand).length,
      历史命中词: historical.length,
      候选词: terms.length,
      有效批次: batches.length,
      停搜提示: stops,
    },
    issues,
    items,
    [
      { name: '本地词候选', rows: terms.slice(0, 10000) },
      { name: '新增率与主力价带', rows: batches.slice(-10000) },
      { name: '历史词覆盖', rows: historical.slice(0, 10000) },
    ],
  )
}

function procurement(reports, x) {
  const issues = [],
    items = [],
    catalog = new Map(),
    conflicts = new Set()
  const whole = (n) => Number.isSafeInteger(n) && n > 0
  const qKey = (r) => JSON.stringify([r.report, r.site, clean(r.sku)])
  let linked = 0,
    orders = 0,
    outer = 0,
    passed = 0,
    changed = 0
  for (const { report, site, d } of reports)
    for (const p of Object.values(d.financeV318?.products || {})) {
      if (!clean(p.sku)) continue
      const s = p.sourcing1688 || {}
      const offer = clean(s.id)
      const pack =
        /^整箱图/.test(clean(s.packBasis)) &&
        whole(p.unitsPerCarton) &&
        [p.grossKg, p.cartonLengthCm, p.cartonWidthCm, p.cartonHeightCm].every(valid)
      if (offer) linked++
      if (pack) outer++
      if (valid(s.orderTotal)) orders++
      const base = {
        report,
        site,
        sku: p.sku,
        offer,
        model: clean(s.model),
        quotedQty: whole(s.quantity) ? s.quantity : null,
        listedCNY: valid(s.unitPrice) ? s.unitPrice : null,
        packBasis: clean(s.packBasis),
        outerEvidence: pack,
        orderPreview: valid(s.orderTotal),
        comparisonOnly: !!s.comparisonOnly,
        missing: ['同款实付', '外箱与毛重'],
      }
      const key = qKey(base)
      if (catalog.has(key)) conflicts.add(key)
      catalog.set(key, base)
    }
  const changes = new Map()
  for (const q of x.quotes) {
    const key = qKey(q)
    if (!catalog.has(key)) {
      issues.push('报价未关联财务主档 ' + clean(q.sku))
      continue
    }
    if (changes.has(key) && JSON.stringify(changes.get(key)) !== JSON.stringify(q))
      conflicts.add(key)
    changes.set(key, q)
  }
  for (const [key, r] of catalog) {
    items.push(r)
    const q = changes.get(key)
    if (conflicts.has(key)) {
      r.missing = ['多条冲突记录']
      issues.push(r.sku + ' 存在多条冲突记录')
      continue
    }
    if (!q) continue
    const missing = []
    if (!/^\d+$/.test(clean(q.offer)) || (r.offer && r.offer !== clean(q.offer)))
      missing.push('1688 货号')
    if (!clean(q.model) || (r.model && fold(q.model) !== fold(r.model)) || q.sameVariant !== true)
      missing.push('同款规格')
    const cost =
      whole(q.qty) &&
      valid(q.paidCNY) &&
      Math.abs(q.paidCNY * 100 - Math.round(q.paidCNY * 100)) < 1e-6
    if (!cost || !clean(q.proof) || !iso(q.paidAt)) missing.push('实付凭证或数量')
    if (
      q.packKind !== 'outer' ||
      !whole(q.unitsPerCarton) ||
      !Array.isArray(q.boxCm) ||
      q.boxCm.length !== 3 ||
      !q.boxCm.every(valid) ||
      !valid(q.grossKg) ||
      !clean(q.packProof)
    )
      missing.push('整箱长宽高、箱装数、毛重及凭证')
    if (q.confirmed !== true) missing.push('人工确认')
    if (cost) {
      const unit = q.paidCNY / q.qty
      r.paidUnitCNY = Number(unit.toFixed(6))
      r.qty = q.qty
      const diff =
        (r.listedCNY != null &&
          Math.abs(Math.round(q.paidCNY * 100) - Math.round(r.listedCNY * 100 * q.qty)) > 0) ||
        (r.quotedQty != null && r.quotedQty !== q.qty) ||
        r.comparisonOnly
      if (diff) {
        changed++
        if (q.differenceConfirmed !== true) missing.push('报价差异确认')
      }
    }
    r.missing = missing
    if (missing.length) issues.push(r.sku + ' 待核 ' + missing.join('、'))
    else {
      passed++
      r.confirmation = {
        offer: q.offer,
        model: q.model,
        proof: q.proof,
        paidAt: q.paidAt,
        packProof: q.packProof,
        boxCm: q.boxCm,
        grossKg: q.grossKg,
        unitsPerCarton: q.unitsPerCarton,
      }
    }
  }
  return row(
    5,
    !items.length ? 'missing' : passed !== items.length || issues.length ? 'review' : 'ok',
    items.length + ' 款财务 SKU，' + linked + ' 款有 1688 货号，' + passed + ' 款凭证填齐',
    {
      财务SKU: items.length,
      有货号: linked,
      缺货号: items.length - linked,
      订单预估: orders,
      整箱线索: outer,
      报价差异: changed,
      填齐: passed,
      待核: items.length - passed,
    },
    issues,
    items,
  )
}
function audit(input = {}, context = {}) {
  const x = { ...template().market, ...input.market }
  let reports
  try {
    reports = context.marketReports ?? local()
  } catch {
    return [1, 4, 5].map((id) =>
      row(id, 'blocked', '本地报告核验失败', {}, ['核对交接文件、版本及哈希']),
    )
  }
  return [
    [1, evidence, ['evidence']],
    [4, search, ['searchTerms', 'searchBatches']],
    [5, procurement, ['quotes']],
  ].map(([id, run, fields]) => {
    if (
      fields.some(
        (k) =>
          !Array.isArray(x[k]) || x[k].some((v) => !v || typeof v !== 'object' || Array.isArray(v)),
      ) ||
      (id === 4 && (!x.rules || typeof x.rules !== 'object' || Array.isArray(x.rules)))
    )
      return row(id, 'blocked', '填报格式错误', {}, ['核对 ' + fields.join('、')])
    return run(reports, x)
  })
}
module.exports = { audit, template }
