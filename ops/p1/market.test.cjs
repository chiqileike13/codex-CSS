'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { audit, template } = require('./market.cjs')
const report = 3,
  site = 'BR'
const base = { report, site }
const d = {
  products: [
    {
      id: '001',
      priceMin: 40,
      sales28: 20,
      salesMonth: 500,
      matchedSearchTerms: ['Escada'],
      lowStarReviews: [
        ['1', '2025-06-01', 'P', 'quebrou'],
        ['1', '2025-06-01', 'P', 'quebrou'],
        ['2', '2025-06-02', 'P', ''],
        ['4', '2025-06-02', 'P', 'happy'],
      ],
    },
    { id: '002', priceMin: 55, sales28: 22, salesMonth: 0, matchedSearchTerms: ['Escada'] },
    { id: '003', priceMin: 61, sales28: 3 },
  ],
  financeV318: {
    products: [
      {
        sku: 'T01',
        sourcing1688: {
          id: '01',
          model: 'demo',
          quantity: 20,
          unitPrice: 2,
          orderTotal: 40,
          packBasis: '单件包装，未核整箱',
        },
      },
    ],
  },
  categoryConfig: {
    priceBands: [
      { label: '低', minInclusive: 0, maxExclusive: 50 },
      { label: '高', minInclusive: 50, maxExclusive: null },
    ],
  },
  vocConfig: { rules: [{ label: '样品主题', keywords: ['quebrou'] }] },
  fmResearch: {
    records: [
      {
        id: '003',
        voc: {
          text: '商品评论\n1\n/5\n吐槽点\n1\n/\n5\nblue\n评论时间：2025-06-02 12:11:00\n\nbattery issue\n\n4\n/\n5\ngrey\n评论时间：2025-06-03 12:11:00\n\nok',
        },
      },
    ],
  },
}
const ctx = { marketReports: [{ report, site, d }] }
const check = (id, market) => audit({ market }, ctx).find((r) => r.id === id)
test('空模板不改变核查，输入不变', () => {
  const before = JSON.stringify(ctx)
  assert.deepEqual(audit(template(), ctx), audit({}, ctx))
  assert.equal(JSON.stringify(ctx), before)
})
test('仅取实际低星，过滤重复与空正文，不把标题评分或高星并入', () => {
  const r = check(1)
  assert.equal(r.stats.低星, 4)
  assert.equal(r.stats.重复, 1)
  assert.equal(r.stats.空正文, 1)
  assert.equal(r.stats.有效, 2)
  assert.equal(r.stats.主题命中, 2)
  assert.equal(r.items[0].tags.includes('样品主题'), true)
  assert.equal(JSON.stringify(r).includes('battery issue'), false)
  assert.equal(r.stats.实测通过, 0)
})
test('实测按评论关联，待核、失效日期与其他评论禁止借用', () => {
  const e = {
    review: check(1).items[0].review,
    sku: 'T01',
    testedAt: '2025-04-01',
    result: 'pass',
    proof: 'proof-id',
    claim: '测试说明',
    confirmed: true,
  }
  const evidence = [
    e,
    e,
    { ...e, review: 'x' },
    { ...e, testedAt: '2025-02-30' },
    { ...e, confirmed: false },
    { ...e, result: 'fail' },
  ]
  const r = check(1, { evidence })
  assert.equal(r.stats.实测通过, 1)
  assert.equal(r.stats.已关联实测, 1)
  assert.equal(r.status, 'review')
  assert.ok(r.issues.length >= 4)
})
const rules = { confirmed: true, newPct: 10, leadPct: 65, minRows: 2, rounds: 2 }
const batch = {
  ...base,
  batch: 'A',
  term: 't',
  rows: [
    { id: '002', price: 50 },
    { id: '003', price: 60 },
    { id: '003', price: 60 },
  ],
}
test('价带采用对应销售窗口，重跑同批不重复，连续满足才提示', () => {
  const searchBatches = [batch, batch, { ...batch, batch: 'B' }]
  const r = check(4, { rules, searchBatches })
  assert.equal(r.items[0].leadBand, '高')
  assert.equal(r.stats.有效批次, 2)
  assert.equal(r.stats.停搜提示, 1)
  assert.equal(r.tables[1].rows[0].distinct, 2)
  assert.equal(check(4, { searchBatches }).stats.停搜提示, 0)
  assert.equal(check(4, { rules, searchBatches: [batch, batch] }).stats.停搜提示, 0)
})
test('缺价、冲突、错 ID 不触发停搜，新增按原池与之前批次去重', () => {
  const start = { ...batch, batch: 'base', rows: [{ id: 'X', price: 60 }] }
  const next = {
    ...batch,
    batch: 'later',
    rows: [
      { id: 'X', price: 60 },
      { id: '003', price: 50 },
    ],
  }
  const end = {
    ...batch,
    batch: 'last',
    rows: [
      { id: 'X', price: null },
      { id: '003', price: 60 },
    ],
  }
  const r = check(4, { rules, searchBatches: [start, next, end] })
  assert.deepEqual(
    r.tables[1].rows.map((x) => x.newPct),
    [100, 0, 0],
  )
  assert.equal(r.stats.停搜提示, 0)
  const bad = check(4, {
    rules,
    searchBatches: [
      batch,
      next,
      { ...next, rows: [{ id: 'X', price: 80 }] },
      { ...batch, batch: 'C', rows: [{ id: 1 }] },
    ],
  })
  assert.equal(bad.stats.停搜提示, 0)
  assert.equal(bad.issues.length, 2)
})
test('本地词忽略大小写和重音，过滤已命中词', () => {
  const r = check(4, { searchTerms: ['ESCADA', 'área', 'area'].map((term) => ({ ...base, term })) })
  assert.deepEqual(
    r.tables[0].rows.filter((r) => ['ESCADA', 'área', 'area'].includes(r.term)).map((r) => r.term),
    ['área'],
  )
})
test('历史词覆盖数量不替代新增率', () => {
  const r = check(4)
  assert.equal(r.tables[2].rows[0].hits, 2)
  assert.equal(r.tables[2].rows[0].exclusive, 2)
  assert.equal(r.stats.有效批次, 0)
})
const q = {
  ...base,
  sku: 'T01',
  offer: '01',
  model: 'demo',
  sameVariant: true,
  qty: 20,
  paidCNY: 40,
  paidAt: '2025-04-01',
  proof: 'proof-id',
  packKind: 'outer',
  unitsPerCarton: 10,
  boxCm: [1, 2, 3],
  grossKg: 2,
  packProof: 'case-id',
  confirmed: true,
}
test('预估金额与单件包装不作凭证，人工确认同款实付与整箱才通过', () => {
  const r = check(5)
  assert.equal(r.stats.订单预估, 1)
  assert.equal(r.stats.整箱线索, 0)
  assert.equal(r.stats.填齐, 0)
  assert.equal(check(5, { quotes: [q, q] }).status, 'ok')
  for (const diff of [
    { model: 'other' },
    { offer: '02' },
    { packKind: 'piece' },
    { qty: 0 },
    { paidCNY: null },
    { grossKg: null },
    { unitsPerCarton: 0 },
    { proof: '' },
    { boxCm: [2, 3] },
    { confirmed: false },
  ])
    assert.equal(check(5, { quotes: [{ ...q, ...diff }] }).stats.填齐, 0)
})
test('实付与参考差异需单独确认，多条冲突不采用最后值', () => {
  const adjusted = { ...q, paidCNY: 37 }
  assert.equal(check(5, { quotes: [adjusted] }).stats.报价差异, 1)
  assert.equal(check(5, { quotes: [adjusted] }).stats.填齐, 0)
  assert.equal(check(5, { quotes: [{ ...adjusted, differenceConfirmed: true }] }).stats.填齐, 1)
  assert.equal(check(5, { quotes: [q, adjusted] }).stats.填齐, 0)
})
test('错误格式仅阻断对应任务', () => {
  assert.deepEqual(
    audit({ market: { evidence: [null], quotes: 1 } }, ctx).map((r) => r.status),
    ['blocked', 'review', 'blocked'],
  )
})
