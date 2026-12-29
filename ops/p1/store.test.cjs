'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { funnel, dictionary, template } = require('./store.cjs')
const source =
  "const languages=['en','es']; const table=" +
  JSON.stringify('a|Home|Inicio\nb|Item|\na|Home|Casa') +
  ".split('\\n');"
test('安全提取字典、重复键和空译文，展开 Liquid 列表', () => {
  const r = dictionary(source + "throw Error('never')", [
    "{% assign roles = 'a,b,c' | split: ',' %}{% for mode in roles %}<i data-t=\"{{ mode }}\"></i>",
  ])
  assert.equal(r.stats.缺译, 1)
  assert.equal(r.stats.冲突键, 1)
  assert.equal(r.stats.引用键, 3)
  assert.equal(r.stats.缺键, 1)
  assert.throws(() => dictionary('const table=run()'))
})
const event = (type, id, minute) => ({
  type,
  id,
  session: 'hidden',
  at: '2026-11-01T12:0' + minute + ':00Z',
})
const a = event('add_to_cart', 'a', 1),
  b = event('checkout_started', 'b', 2)
const c = {
  ...event('checkout_completed', 'c', 3),
  order: 'secret',
  currency: 'USD',
  amountMinor: 2000,
}
const check = { order: c.order, currency: 'USD', paidMinor: 2000, confirmed: true }
test('乱序事件按时间关联，同订单重复上报只记一次，不输出账号订单', () => {
  const r = funnel([c, a, b, a, { ...c, id: 'c2' }], [check])
  assert.deepEqual(
    r.rows.map((t) => t.按序到达),
    [1, 1, 1],
  )
  assert.equal(r.stats.实付已核, 1)
  assert.equal(r.stats.去重, 2)
  assert.doesNotMatch(JSON.stringify(r), /secret|hidden/)
})
test('购买不倒填加购和结账，缺凭据、跨币种、金额差和人工未核均保留', () => {
  for (const arr of [
    [],
    [{ ...check, currency: 'EUR' }],
    [{ ...check, paidMinor: 2001 }],
    [{ ...check, confirmed: false }],
    [check, check],
  ]) {
    const r = funnel([c], arr)
    assert.equal(r.stats.待核款, 1)
    assert.deepEqual(
      r.rows.map((t) => t.按序到达),
      [0, 0, 0],
    )
  }
})
test('同单不同金额隔离，不按已支付记账', () => {
  const r = funnel([c, { ...c, id: 'c2', amountMinor: 1 }], [check])
  assert.equal(r.stats.购买, 0)
  assert.equal(r.stats.实付已核, 0)
  assert.equal(template().store.events.length, 0)
})
