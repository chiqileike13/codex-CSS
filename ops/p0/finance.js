'use strict'
;((root) => {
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
        if (label === '广告倍数' ? actual < target : actual > target)
          issues.push(label + ' 未达目标')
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

  const math = { clean, unique, row, profit, policy }
  if (typeof module === 'object') module.exports = math
  else root.p0Math = math
})(globalThis)
