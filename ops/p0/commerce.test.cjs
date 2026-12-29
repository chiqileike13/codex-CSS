'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { audit } = require('./commerce.cjs')
test('错误输入阻断所属项，其余项目可正常返回', () => {
  const r = audit({ marketRows: [null], offers: {}, mappings: 12, products: [], policy: null })
  assert.deepEqual(
    r.map((x) => x.status),
    ['blocked', 'blocked', 'review', 'blocked', 'blocked'],
  )
})
const check = (id, data) =>
  audit({ products: [], marketRows: [], ...data }).find((r) => r.id === id)
const sample = {
  report: 3,
  site: 'BR',
  id: '001',
  sales7: 0,
  sales28: 5,
  totalSales: 15,
  model: 'A',
  size: '3 m',
  material: 'Steel',
  kit: 'single',
  source: 'one',
}
test('规格齐全才分组，套装不混，不合并未知规格', () => {
  const marketRows = [
    sample,
    { ...sample, id: '002', model: 'a' },
    { ...sample, id: '003', kit: 'double' },
    { ...sample, id: '004', kit: '待核' },
  ]
  const r = check(1, { marketRows })
  assert.equal(r.stats.规格组, 2)
  assert.deepEqual(r.items[0].ids, ['001', '002'])
  assert.equal(r.stats.缺规格, 1)
})
test('报告、站点与字符串 ID，缺测留痕，不错用 28 天代替月销', () => {
  const marketRows = [
    sample,
    { ...sample, source: 'two', sales7: null },
    { ...sample, report: 22 },
    { ...sample, site: 'MX', report: 23, salesMonth: 0 },
    { ...sample, id: 1 },
    { ...sample, site: 'US' },
  ]
  const r = check(6, { marketRows })
  assert.equal(r.stats.去重后, 3)
  assert.equal(r.stats.重复, 1)
  assert.equal(r.stats.无效, 2)
  assert.equal(r.stats.缺月销, 1)
  assert.equal(r.items[0].sales7, 0)
  assert.deepEqual(r.items[0].sources, ['one', 'two'])
  assert.equal(r.items[0].incompleteSources.length, 1)
  assert.equal(r.items[1].salesMonth, null)
  assert.equal(r.items[2].salesMonth, 0)
  assert.deepEqual(r, check(6, { marketRows }))
})
test('冲突值保留复核，不以最后一条覆盖', () => {
  const r = check(6, { marketRows: [sample, { ...sample, sales7: 2 }, sample] })
  assert.equal(r.items[0].sales7, null)
  assert.equal(r.stats.冲突, 1)
})
test('同站同 ID 三份报告只提示一款，保留独立销量和来源，不混入其他站点', () => {
  const mx = { ...sample, site: 'MX', report: 23, salesMonth: 10 }
  const r = check(6, {
    marketRows: [
      sample,
      { ...sample, report: 1, sales7: 8, source: 'two' },
      { ...sample, report: 22, salesMonth: 6, source: 'three' },
      mx,
    ],
  })
  assert.equal(r.status, 'review')
  assert.equal(r.stats.跨报告重复, 1)
  assert.equal(r.stats.重复, 0)
  assert.equal(r.stats.去重后, 4)
  assert.equal(r.stats.站点商品数, 2)
  assert.deepEqual(r.crossReport[0].reports, [1, 3, 22])
  assert.deepEqual(
    r.crossReport[0].records.map((x) => [x.report, x.sales7 ?? x.salesMonth, x.sources[0]]),
    [
      [3, 0, 'one'],
      [1, 8, 'two'],
      [22, 6, 'three'],
    ],
  )
  assert.equal(check(6, { marketRows: [sample, mx] }).status, 'ok')
})
const base = {
  sku: 'S',
  currency: 'BRL',
  price: 10,
  goods: 7.2,
  logistics: 1,
  commission: 1.5,
  ads: 0.1,
  samples: 0.2,
  afterSales: 0,
}
test('同币按分试算，已扣不重扣，缺项与零区分', () => {
  const r = check(3, {
    offers: [
      base,
      { ...base, alreadyDeducted: ['commission'] },
      { ...base, afterSales: null },
      { ...base, other: 0.01 },
      { ...base, alreadyDeducted: ['typo'] },
    ],
  })
  assert.deepEqual(
    r.items.map((x) => x.profit),
    [0, 1.5, null, -0.01, null],
  )
  assert.equal(r.stats.亏损, 1)
  assert.equal(r.stats.待补, 2)
})
test('未确认口径、分母为零都不作达标判断', () => {
  const policy = {
    adBasis: 'sales/spend',
    sampleBasis: 'units',
    sales: 200,
    spend: 10,
    samples: 1,
    units: 20,
  }
  assert.deepEqual(check(4, { policy }).stats, {})
  const valid = check(4, { policy: { ...policy, confirmed: true } })
  assert.equal(valid.status, 'ok')
  assert.deepEqual(valid.stats, { 广告倍数: 20, 样品占比: 5 })
  assert.equal(check(4, { policy: { ...policy, confirmed: true, units: 0 } }).status, 'review')
})
test('唯一梯型候选不写入，材质或高度不符排除，多候选不强填', () => {
  const products = [{ id: 'A', title: '碳钢直梯 3.3 m' }]
  const c = { site: 'BR', report: 3, sku: 'S', name: '碳钢伸缩直梯3.3m' }
  const skuCatalog = [c, { ...c, sku: 'T', name: '不锈钢直梯3.3m' }, { ...c, name: '碳钢直梯3.6m' }]
  assert.equal(check(15, { products, skuCatalog }).items[0].candidate, 'S')
  assert.equal(products[0].sku, undefined)
  assert.equal(
    check(15, { products, skuCatalog: [...skuCatalog, { ...c, sku: 'X' }] }).items[0].candidate,
    null,
  )
})
test('变体允许同商品不同 SKU，冲突、数字 ID、与主档不符拦截', () => {
  const products = [
    { id: 'A', sku: 'S' },
    { id: 'B', sku: 'T' },
  ]
  const a = { site: 'BR', product: 'A', item: '001', variant: '1', sku: 'S' },
    b = { ...a, product: 'B', sku: 'T' }
  assert.equal(check(15, { products, mappings: [a, { ...b, variant: '2' }] }).status, 'ok')
  assert.equal(
    check(15, { products, mappings: [a, b, { ...a, item: 1 }, { ...a, sku: 'T' }] }).stats.冲突,
    3,
  )
})
test('空批次不可报告完成', () => {
  for (const r of audit({ marketRows: [], products: [] })) assert.notEqual(r.status, 'ok')
})
test('预填只保留去重 SKU，无演示价格及采购成本', () => {
  const skuCatalog = [
    { sku: 'S', price: 100, costCNY: 30, goods: 20 },
    { sku: 'S', price: 8 },
  ]
  const r = check(3, { skuCatalog })
  assert.deepEqual(r.templates, [
    {
      sku: 'S',
      currency: '',
      price: null,
      goods: null,
      logistics: null,
      commission: null,
      ads: null,
      samples: null,
      afterSales: null,
    },
  ])
  assert.equal(r.status, 'missing')
})
