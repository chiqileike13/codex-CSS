'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { audit, template } = require('./operations.cjs')
const id = {
  platform: 'BR',
  owner: '自营',
  account: 'hidden',
  post: 'hidden',
  sku: 'hidden',
  version: 'hidden',
  attr: '统一归因',
}
const hour = (h) => '2026-10-01T' + String(h).padStart(2, '0') + ':00:00-03:00'
const boost = { ...id, start: hour(10), end: hour(12), eventsChecked: true }
const period = (a, b, traffic, plays, orders) => ({
  ...id,
  start: hour(a),
  end: hour(b),
  traffic,
  plays,
  orders,
})
const periods = [
  period(8, 9, '自然', 100, 1),
  period(9, 10, '自然', 300, 2),
  period(10, 12, '自然', 500, 1),
  period(10, 12, '付费', 600, 3),
]
const check = (fields = {}) =>
  audit({ operations: { boosts: [boost], periods, people: [{ n: 'hidden' }], ...fields } })
test('等长自然基线、时区对齐，按汇总播放加权，付费单列', () => {
  const [r] = check()
  assert.equal(r.stats.可对照, 1)
  assert.deepEqual(
    r.tables[0].rows.map((x) => x.千播成交),
    [7.5, 2, 5],
  )
  assert.equal(r.tables[0].rows[0].开始, '2026-10-01T11:00:00.000Z')
  assert.doesNotMatch(JSON.stringify(r), /hidden/)
})
test('干扰只取实际交集，边界不重复；未结束缺货延至窗口尾', () => {
  const event = { sku: id.sku, platform: id.platform, type: '改价' }
  const [r] = check({
    events: [
      { ...event, start: hour(7), end: hour(8) },
      { ...event, start: hour(9), end: hour(11) },
      { ...event, type: '缺货', start: hour(11) },
      { ...event, start: hour(12) },
      { ...event, sku: 'another', start: hour(9) },
    ],
  })
  assert.equal(r.status, 'blocked')
  assert.equal(r.stats.受干扰, 1)
  assert.deepEqual(
    r.tables[1].rows.map((x) => x.干扰期),
    ['前后均有', '加热期'],
  )
})
test('混入基线付费、重复、归因不符、缺段、零播放和未核全均不能续推', () => {
  for (const patch of [
    { periods: periods.concat(period(8, 9, '付费', 5, 0)) },
    { periods: periods.concat(periods[0]) },
    { periods: periods.map((t, i) => (i ? t : { ...t, attr: 'changed' })) },
    { periods: periods.slice(1) },
    { periods: periods.map((t, i) => (i === 3 ? { ...t, plays: 0 } : t)) },
    { boosts: [{ ...boost, eventsChecked: false }] },
    { boosts: [boost, boost] },
    { periods: periods.map((t, i) => (i ? t : { ...t, owner: '达人' })) },
  ])
    assert.equal(check(patch)[0].stats.可对照, 0)
  assert.equal(check({ periods: periods.slice(1) })[0].tables[0].rows[0].千播成交, null)
})
test('先答来信，只问一个缺项，回执未决不追发，草稿和历史保持不变', () => {
  const p = {
    n: 'hidden',
    inbound: true,
    thread: { rows: [{ side: 'in', body: 'sensitive' }] },
    tracks: [{ stage: '待审核', checks: { 型号适配: false, 具体拍法: false } }],
  }
  const before = structuredClone(p)
  const [, r] = check({ people: [p] })
  assert.equal(r.items[0].最多一项, '确认适配')
  assert.doesNotMatch(JSON.stringify(r), /hidden|sensitive/)
  const [, held] = check({ people: [p], receipts: [{ handle: p.n, status: 'uncertain' }] })
  assert.equal(held.stats.暂缓, 1)
  assert.deepEqual(p, before)
})
test('已提醒不再催，处理状态不推断签收，橱窗和成交不能证明挂车', () => {
  const p = {
    n: 'hidden',
    workflow: { due: true, reminded: true },
    showcase: { status: '平台有添加记录' },
    tracking: [{ stage: '处理中', items: [{ type: '视频', same: 2, valid: 3 }] }],
  }
  const [, r] = check({ people: [p] })
  assert.equal(r.items.length, 0)
  assert.equal(r.tables[0].rows[0].签收, '签收待核')
  assert.equal(r.tables[1].rows[0].同商品有效订单, 2)
  assert.equal(r.stats.挂车待核, 1)
})
test('空模板无示例交易，缺加热记录不作判断', () => {
  assert.deepEqual(template().operations.boosts, [])
  assert.equal(check({ boosts: [] })[0].status, 'missing')
})
test('挂车核对只认同账号、申请与作品；冲突回待核', () => {
  const p = { n: 'hidden', tracking: [{ application: 'A', items: [{ type: '视频', id: 'P' }] }] }
  const row = {
    account: 'hidden',
    application: 'A',
    post: 'P',
    verified: true,
    evidence: 'private-proof',
  }
  const result = (cartChecks) => check({ people: [p], cartChecks })[1]
  assert.equal(result([row]).stats.挂车待核, 0)
  assert.equal(result([{ ...row, application: 'B' }]).stats.挂车待核, 1)
  assert.equal(result([row, { ...row, verified: false }]).stats.挂车待核, 1)
  assert.doesNotMatch(JSON.stringify(result([row])), /private-proof|hidden/)
})
