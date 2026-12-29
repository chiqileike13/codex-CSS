'use strict'
const fs = require('node:fs')
const path = require('node:path')
const clean = (x) => (typeof x === 'string' ? x.trim() : '')
const unique = (a) => [...new Set(a)]
const row = (id, status, summary, stats, issues = [], items = []) => ({
  id,
  status,
  summary,
  stats,
  issues: issues.slice(0, 20),
  items,
})
const finite = (x) => Number.isFinite(x) && x >= 0
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
function localMarket() {
  const h = require('../../market-handoff.cjs')
  const marketRows = [],
    skuCatalog = [],
    versions = []
  for (const area of [h.categories, h]) {
    const dir = area.directory(),
      m = readJson(path.join(dir, 'manifest.json'))
    for (const key of area.siteKeys) {
      const report = area.ids[key],
        site = area === h ? key : 'BR',
        meta = m.sites[key]
      if (
        !m.revision ||
        report !== meta.reportId ||
        meta.json !== key + '.json' ||
        (meta.country && meta.country !== site)
      )
        throw Error('报告索引不符')
      const raw = fs.readFileSync(path.join(dir, meta.json))
      if (area.hash(raw) !== meta.jsonSha256) throw Error('报告校验失败')
      const d = JSON.parse(raw.toString().replace(/^\uFEFF/, ''))
      if (
        d.products.length !== meta.products ||
        d.schemaVersion !== meta.schemaVersion ||
        (meta.poolVersion != null && meta.poolVersion !== d.poolVersion)
      )
        throw Error('报告版本或数量不符')
      versions.push({
        report,
        site,
        revision: m.revision,
        poolVersion: meta.poolVersion ?? null,
        sha256: meta.jsonSha256,
      })
      for (const p of d.products) {
        const t = p.tagGroups || {}
        const pick = (a) => (Array.isArray(a) && a.length === 1 ? a[0] : null)
        const isLadder = report === 3
        marketRows.push({
          report,
          site: p.country || site,
          id: p.id,
          source: '报告' + report,
          sources: [p.sourceUrl, p.fastmoss, p.tiktok].map(clean).filter(Boolean),
          model: isLadder ? p.structure : report === 1 ? pick(t.fit) : p.modelName,
          size: isLadder
            ? p.heightMin > 0 && p.heightMin === p.heightMax
              ? p.heightMin + 'm'
              : null
            : report === 1
              ? pick(t.size)
              : !p.hasMultiplePrimarySpecs && p.primarySpecValue != null
                ? String(p.primarySpecValue)
                : null,
          material: p.material || pick(t.material),
          kit:
            p.kit ||
            p.attributes?.kit ||
            unique(t.accessories || t['配件'] || t.dimension_4 || [])
              .sort()
              .join(' + '),
          sales7: p.sales7,
          sales28: p.sales28,
          totalSales: p.totalSales,
          salesMonth: p.salesMonth,
        })
      }
      for (const p of Object.values(d.financeV318?.products || {}))
        if (clean(p.sku))
          skuCatalog.push({
            report,
            site,
            sku: p.sku,
            name: p.name,
            spec: p.spec,
            material: p.material,
          })
    }
  }
  return { marketRows, skuCatalog, versions }
}
function localProducts() {
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(
    path.resolve(__dirname, '../../../AI_Video_Workflow/五库管理/创作管理.sqlite3'),
    { readOnly: true },
  )
  try {
    return db
      .prepare(
        "SELECT c.entry, n.entry AS notes FROM catalog c LEFT JOIN notes n ON c.tab=n.tab AND c.id=n.id WHERE c.tab='products' ORDER BY c.id",
      )
      .all()
      .map((x) => ({ ...JSON.parse(x.entry), ...JSON.parse(x.notes) }))
  } finally {
    db.close()
  }
}
const windows = { 1: 'BR', 3: 'BR', 22: 'BR', 23: 'MX', 24: 'US' }
const dimensions = ['model', 'size', 'material', 'kit']
function normalize(x) {
  const s = clean(x).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
  return /未知|待核|待复核|冲突|待分|未明确|未说明|多规格|^(-|n\/a|unknown|其他)$/.test(s) ? '' : s
}
function market(rows, full, versions = [], additions = []) {
  const map = new Map(),
    groups = new Map(),
    issues = [],
    missing = [],
    partial = []
  let invalid = 0,
    conflicts = 0,
    duplicates = 0
  for (const [i, p] of rows.entries()) {
    const id = clean(p.id),
      site = clean(p.site).toUpperCase(),
      report = Number(p.report)
    if (!id || windows[report] !== site) {
      invalid++
      issues.push('第' + (i + 1) + '行缺字符串商品 ID 或报告与站点不符')
      continue
    }
    const key = JSON.stringify([report, site, id])
    const metrics = report <= 3 ? ['sales7', 'sales28', 'totalSales'] : ['salesMonth']
    const record = map.get(key) || {
      report,
      site,
      id,
      sources: [],
      conflicts: [],
      incompleteSources: [],
      alternatives: {},
    }
    if (map.has(key)) duplicates++
    const source = clean(p.source) || '第' + (i + 1) + '行'
    const sources = Array.isArray(p.sources) ? p.sources.map(clean).filter(Boolean) : []
    record.sources = unique([...record.sources, source, ...sources])
    const fields = []
    for (const k of [...metrics, ...dimensions]) {
      const isMetric = metrics.includes(k)
      const v = isMetric
        ? Number.isSafeInteger(p[k]) && p[k] >= 0
          ? p[k]
          : null
        : normalize(p[k]) || null
      if (v === null && isMetric) fields.push(k)
      if (record.conflicts.includes(k)) {
        if (v !== null && !record.alternatives[k].includes(v)) record.alternatives[k].push(v)
        continue
      }
      if (v !== null && record[k] != null && v !== record[k]) {
        record.conflicts.push(k)
        record.alternatives[k] = [record[k], v]
        record[k] = null
      } else record[k] ??= v
    }
    if (fields.length) record.incompleteSources.push({ source, fields })
    map.set(key, record)
  }
  const edits=new Set(), patchIssues=[]
  for(const a of additions){
    const key=JSON.stringify([a.report,clean(a.site).toUpperCase(),clean(a.id)])
    const r=map.get(key), supplied=dimensions.filter(k=>normalize(a[k]))
    if(!r||edits.has(key)||a.confirmed!==true||!clean(a.source)||!supplied.length||
      supplied.some(k=>r.conflicts.includes(k)||(r[k]&&r[k]!==normalize(a[k])))){
      patchIssues.push((clean(a.id)||'未标 ID')+' 未匹配、重复、无复核依据或与原规格冲突')
      continue
    }
    edits.add(key)
    for(const k of supplied)r[k]=normalize(a[k])
    r.specEvidence=clean(a.source)
  }
  for (const r of map.values()) {
    if (r.conflicts.length) {
      conflicts++
      issues.push(r.site + ' ' + r.id + ' 冲突 ' + r.conflicts.join('/'))
    }
    if (r.incompleteSources.length) missing.push(r)
    const absent = dimensions.filter((k) => !r[k])
    if (absent.length) {
      partial.push({ id: r.id, site: r.site, report: r.report, absent })
      continue
    }
    const key = JSON.stringify([r.report, r.site, ...dimensions.map((k) => r[k])])
    if (!groups.has(key))
      groups.set(key, {
        site: r.site,
        report: r.report,
        model: r.model,
        size: r.size,
        material: r.material,
        kit: r.kit,
        ids: [],
      })
    groups.get(key).ids.push(r.id)
  }
  const samples = (a) => (full ? a : a.slice(0, 12))
  const grouped = row(
    1,
    !map.size ? 'missing' : partial.length || invalid ? 'review' : 'ok',
    groups.size + ' 组候选，' + partial.length + ' 款规格未齐，待验样比价',
    {
      规格组: groups.size,
      缺规格: partial.length,
      缺套装: partial.filter((p) => p.absent.includes('kit')).length,
    },
    [],
    samples([...groups.values()]),
  )
  grouped.pending = samples(partial)
  grouped.stats.已补规格=edits.size
  if(patchIssues.length){
    grouped.status='blocked'
    grouped.issues=patchIssues.slice(0,20)
    grouped.summary+='，补录异常 '+patchIssues.length
  }
  // 站点 + 商品 ID 用于预警。报告间统计窗口和分类独立，不跨报告合并销量。
  const byProduct = Map.groupBy(map.values(), (r) => JSON.stringify([r.site, r.id]))
  const crossReport = []
  for (const records of byProduct.values()) {
    if (records.length < 2) continue
    const { site, id } = records[0]
    const reports = records.map((r) => r.report).sort((a, b) => a - b)
    crossReport.push({ site, id, reports, records })
    issues.push(site + ' ' + id + ' 同时见于报告 ' + reports.join('/') + '，核对分类')
  }
  const dedup = row(
    6,
    !rows.length
      ? 'missing'
      : invalid || conflicts || missing.length || crossReport.length
        ? 'review'
        : 'ok',
    map.size +
      ' 条，合并 ' +
      duplicates +
      ' 条，跨报告重复 ' +
      crossReport.length +
      ' 款，' +
      missing.length +
      ' 条来源缺测',
    {
      原始: rows.length,
      去重后: map.size,
      重复: duplicates,
      跨报告重复: crossReport.length,
      站点商品数: byProduct.size,
      无效: invalid,
      冲突: conflicts,
      来源缺测: missing.length,
      缺月销: missing.filter((p) => p.report >= 22).length,
      壳梯缺测: missing.filter((p) => p.report <= 3).length,
    },
    issues,
    full ? [...map.values()] : samples(missing),
  )
  dedup.versions = versions
  dedup.crossReport = samples(crossReport)
  return [grouped, dedup]
}
const expenses = {
  goods: '货品',
  logistics: '物流',
  commission: '佣金',
  ads: '广告',
  samples: '样品',
  afterSales: '售后',
  other: '其他',
}
const cents = (x) =>
  finite(x) &&
  Number.isSafeInteger(Math.round(x * 100)) &&
  Math.abs(Math.round(x * 100) - x * 100) < 1e-6
    ? Math.round(x * 100)
    : null
function profit(offers, catalog) {
  const issues = [],
    items = []
  const templates = unique(catalog.map((c) => clean(c.sku)).filter(Boolean))
    .sort()
    .map((sku) => ({
      sku,
      currency: '',
      price: null,
      goods: null,
      logistics: null,
      commission: null,
      ads: null,
      samples: null,
      afterSales: null,
    }))
  let losses = 0,
    pending = 0
  for (const o of offers) {
    const sku = clean(o.sku),
      currency = clean(o.currency).toUpperCase(),
      bad = []
    const deducted = Array.isArray(o.alreadyDeducted) ? o.alreadyDeducted : []
    if (!sku) bad.push('SKU')
    if (!/^[A-Z]{3}$/.test(currency)) bad.push('币种')
    if (cents(o.price) == null) bad.push('活动价')
    if (
      (o.alreadyDeducted !== undefined && !Array.isArray(o.alreadyDeducted)) ||
      deducted.some((k) => !Object.hasOwn(expenses, k)) ||
      unique(deducted).length !== deducted.length
    )
      bad.push('已扣项')
    let cost = 0
    for (const [key, label] of Object.entries(expenses)) {
      if (deducted.includes(key) || (key === 'other' && o.other === undefined)) continue
      const amount = cents(o[key])
      if (amount == null) bad.push(label)
      else cost += amount
    }
    if (!Number.isSafeInteger(cost)) bad.push('金额溢出')
    if (bad.length) {
      pending++
      issues.push((sku || '缺SKU') + ' 待核 ' + bad.join('/'))
      items.push({ sku, currency, profit: null, bad })
      continue
    }
    const net = cents(o.price) - cost
    items.push({
      sku,
      currency,
      price: o.price,
      profit: net / 100,
      breakEven: cost / 100,
      alreadyDeducted: deducted,
    })
    if (net < 0) {
      losses++
      issues.push(sku + ' 活动亏损 ' + -net / 100 + ' ' + currency)
    }
  }
  const result = row(
    3,
    !items.length ? 'missing' : pending || losses ? 'review' : 'ok',
    items.length
      ? '试算 ' + (items.length - pending) + ' 款，亏损 ' + losses + '，未算 ' + pending
      : '待填活动价与同币单件成本，未套用演示折扣',
    { 财务SKU数: templates.length, 试算: items.length - pending, 亏损: losses, 待补: pending },
    issues,
    items,
  )
  result.templates = templates
  return result
}
function policy(p = {}) {
  const ad = p.adTarget === undefined ? 20 : p.adTarget,
    sample = p.sampleTargetPct === undefined ? 5 : p.sampleTargetPct
  const issues = [],
    stats = {}
  if (p.confirmed !== true) issues.push('目标和口径待人工确认')
  if (!['sales/spend', 'profit/spend'].includes(p.adBasis) || !finite(ad))
    issues.push('核广告分子与投入')
  if (!['units', 'sales'].includes(p.sampleBasis) || !finite(sample) || sample > 100)
    issues.push('核样品分母与目标')
  const valid = !issues.length
  if (valid) {
    for (const [label, n, d, target, scale] of [
      ['广告倍数', p.adBasis === 'sales/spend' ? p.sales : p.profit, p.spend, ad, 1],
      [
        '样品占比',
        p.sampleBasis === 'units' ? p.samples : p.sampleCost,
        p.sampleBasis === 'units' ? p.units : p.sales,
        sample,
        100,
      ],
    ]) {
      if (
        !(
          finite(d) &&
          d > 0 &&
          (finite(n) ||
            (label === '广告倍数' && p.adBasis === 'profit/spend' && Number.isFinite(n)))
        )
      ) {
        issues.push(label + ' 数据不全或分母无效')
        continue
      }
      const actual = (n / d) * scale
      if (!Number.isFinite(actual)) {
        issues.push(label + ' 数据超出范围')
        continue
      }
      stats[label] = Number(actual.toFixed(3))
      if (label === '广告倍数' ? actual < target : actual > target) issues.push(label + ' 未达目标')
    }
  }
  return row(
    4,
    issues.length ? 'review' : 'ok',
    valid
      ? '已确认 ' + p.adBasis + ' / ' + p.sampleBasis
      : '广告与样品口径待核，默认 20 倍、5% 不判达标',
    stats,
    issues,
  )
}

function ladderKey(p) {
  const raw = [p.title, p.name, p.spec, p.material]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
  const metals = unique(raw.match(/碳钢|不锈钢/g) || [])
  const types = unique(raw.match(/直梯|折叠梯/g) || [])
  const lengths = unique(
    [...raw.matchAll(/(\d+(?:\.\d+)?)\s*(?:m(?![a-z])|米)/g)].map((m) => Number(m[1])),
  )
  return metals.length === 1 && types.length === 1 && lengths.length === 1
    ? [metals[0], types[0], lengths[0] + 'm'].join(' ')
    : null
}
function skuCheck(products, mappings, catalog) {
  const items = [],
    issues = [],
    bindings = new Map(),
    master = new Map()
  let unresolved = 0,
    proposed = 0,
    conflicts = 0,
    unlinked = 0
  for (const p of products) {
    const id = clean(p.id)
    if (!id || master.has(id)) {
      issues.push('主档 ID 为空或重复 ' + id)
      conflicts++
      master.set(id, null)
    } else master.set(id, p)
  }
  for (const m of mappings) {
    const product = clean(m.product),
      sku = clean(m.sku),
      site = clean(m.site).toUpperCase(),
      item = clean(m.item),
      variant = clean(m.variant)
    const p = master.get(product),
      key = JSON.stringify([site, item])
    if (
      !p ||
      !sku ||
      !item ||
      !/^[A-Z]{2}$/.test(site) ||
      (m.variant != null && typeof m.variant !== 'string') ||
      [p?.sku, p?.site, p?.item, p?.variant].some(
        (x, i) => x != null && x !== '' && x !== [sku, site, item, variant][i],
      )
    ) {
      issues.push((product || '缺主档 ID') + ' 映射字段无效或与主档冲突')
      conflicts++
      continue
    }
    const group = bindings.get(key) || []
    if (
      group.some(
        (b) =>
          (b.variant === variant || !b.variant || !variant) &&
          (b.sku !== sku || b.product !== product),
      )
    ) {
      issues.push(site + ' ' + item + ' 变体映射冲突')
      conflicts++
    } else group.push({ product, sku, site, item, variant })
    bindings.set(key, group)
  }
  const byProduct = new Map()
  for (const group of bindings.values())
    for (const link of group) {
      if (!byProduct.has(link.product)) byProduct.set(link.product, [])
      byProduct.get(link.product).push(link)
    }
  for (const p of products) {
    const id = clean(p.id),
      sku = clean(p.sku),
      fingerprint = ladderKey(p)
    const hits = fingerprint
      ? catalog.filter(
          (c) =>
            c.report === 3 &&
            c.site === 'BR' &&
            (!p.site || p.site === c.site) &&
            clean(c.sku) &&
            ladderKey(c) === fingerprint,
        )
      : []
    const options = unique(hits.map((c) => c.sku))
    const candidate = options.length === 1 ? options[0] : null
    const links = byProduct.get(id) || []
    if (!links.length) unlinked++
    if (unique(links.map((x) => x.sku)).length > 1) {
      issues.push(id + ' 对应多个 SKU')
      conflicts++
    }
    if (candidate && [sku, ...links.map((x) => x.sku)].some((x) => x && x !== candidate)) {
      issues.push(id + ' 与报告 3 规格候选不一致')
      conflicts++
    }
    if (sku) continue
    unresolved++
    if (candidate) proposed++
    items.push({
      product: id,
      title: p.title,
      candidate,
      site: candidate ? 'BR' : null,
      evidence: candidate ? '报告 3 · financeV318.products · ' + fingerprint : null,
      options,
      links,
    })
  }
  const stats = {
    主档: products.length,
    缺SKU: unresolved,
    唯一候选: proposed,
    映射: mappings.length,
    未关联主档: unlinked,
    冲突: conflicts,
  }
  return row(
    15,
    !products.length ? 'missing' : conflicts || unresolved || unlinked ? 'review' : 'ok',
    '缺 SKU ' +
      unresolved +
      '，唯一候选 ' +
      proposed +
      '，映射冲突 ' +
      conflicts +
      (unlinked ? '，待核站点商品 ID' : ''),
    stats,
    issues,
    items,
  )
}
function audit(input = {}, context = {}) {
  const errors = []
  const records = (value) =>
    Array.isArray(value) && value.every((x) => x && typeof x === 'object' && !Array.isArray(x))
  let marketRows = input.marketRows,
    skuCatalog = input.skuCatalog || [],
    versions = [],
    products = input.products
  if (!marketRows)
    try {
      const local = localMarket()
      marketRows = local.marketRows
      versions = local.versions
      skuCatalog = input.skuCatalog || local.skuCatalog
    } catch (e) {
      errors.push('市场报告不可用，请核对交接清单与版本')
      marketRows = []
    }
  if (!records(marketRows)) {
    errors.push('marketRows 必须为对象数组')
    marketRows = []
  }
  const [grouped, dedup] = market(marketRows, !!input.marketRows || context.full === true, versions,input.specPatch||[])
  if (errors.length)
    for (const r of [grouped, dedup]) {
      r.status = 'blocked'
      r.summary = errors[0]
      r.issues = errors.slice()
    }
  let sku
  try {
    products ??= localProducts()
    if (!records(products) || !records(input.mappings ?? []) || !records(skuCatalog))
      throw Error('输入格式错误')
    sku = skuCheck(products, input.mappings || [], skuCatalog)
  } catch (e) {
    sku = row(15, 'blocked', '五库商品表或映射不可读', {}, ['核对五库路径和输入格式'])
  }
  const offers =
    records(input.offers ?? []) && records(skuCatalog)
      ? profit(input.offers ?? [], skuCatalog)
      : row(3, 'blocked', 'offers 或 skuCatalog 必须为对象数组', {})
  return [grouped, offers, policy(input.policy ?? {}), dedup, sku]
}
module.exports = { audit }
