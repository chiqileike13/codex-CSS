'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { DatabaseSync } = require('node:sqlite')
const { audit, template } = require('./testing.cjs')

const dir = path.resolve(__dirname, '../../build/p1-0034fd/testing')
fs.mkdirSync(dir, { recursive: true })
const testingRoot = fs.mkdtempSync(path.join(dir, 'fixture-'))
const location = path.join(testingRoot, '五库管理')
fs.mkdirSync(location)
const file = path.join(location, '创作管理.sqlite3')
const db = new DatabaseSync(file)
db.exec(
  'CREATE TABLE catalog(tab,id,entry);CREATE TABLE notes(tab,id,entry);CREATE TABLE versions(id,entry);CREATE TABLE tests(id,entry)',
)
const add = (tab, x) =>
  db.prepare('INSERT INTO catalog VALUES (?,?,?)').run(tab, x.id, JSON.stringify(x))
add('products', { id: 'p', sku: 'S', title: '测试甲' })
add('products', { id: 'q', sku: 'T', title: '测试乙' })
add('points', { id: 'm', product: 'p', title: '透明支架' })
for (let i = 1; i <= 6; i++)
  for (const j of ['a', 'b'])
    add('shoots', {
      id: i + j,
      product: 'p',
      point: 'm',
      audience: '人群' + i,
      scene: '场景' + i,
      lead: '开场' + i + j,
    })
for (let i = 1; i <= 3; i++) {
  fs.writeFileSync(path.join(testingRoot, i + '.mp4'), Buffer.from('0000ftyp'))
  fs.writeFileSync(path.join(testingRoot, i + '.md'), 'fixture')
  add('films', {
    id: 'f' + i,
    file: i + '.mp4',
    scriptFile: i + '.md',
    scriptKind: '成片文稿',
    feature: '支架',
    language: 'zh',
    product: i < 3 ? '测试甲' : '测试乙',
  })
}
db.close()
const original = fs.readFileSync(file)
const run = (testing) => audit({ testing }, { testingRoot })
const a = {
  film: 'f1',
  sku: 'S',
  platform: 'TK',
  shop: 'store',
  version: 'v1',
  post: '0001',
  account: 'a',
  owner: '自营',
  traffic: '自然',
  start: '2026-01-01',
  end: '2026-01-07',
  attr: '7d',
  plays: 1000,
  clicks: 25,
  r3: 56,
  scriptOk: true,
  assetsOk: true,
  ordersComplete: true,
  profit: 10,
  currency: 'BRL',
  profitRule: 'r',
}
const b = { ...a, film: 'f2', version: 'v2', post: '0002', plays: 0 }
const c = { ...a, film: 'f3', version: 'v3', sku: 'T', post: '0003', profit: -10 }
const order = {
  platform: 'TK',
  shop: 'store',
  sku: 'S',
  post: '0001',
  account: 'a',
  traffic: '自然',
  attr: '7d',
  order: '00001',
  day: '2026-01-03',
}
test('Template is inert, same product and point across all 20 slots', () => {
  const first = run()
  assert.deepEqual(first, run(template().testing))
  const [plan, metrics, reg] = first
  assert.equal(plan.items.length, 20)
  assert.equal(new Set(plan.items.map((x) => x.基准)).size, 5)
  assert.ok(plan.items.every((x) => x.SKU === 'S' && x.卖点编号 === 'm'))
  assert.equal(plan.stats.已有开场, 10)
  assert.equal(metrics.status, 'missing')
  assert.equal(reg.stats.成片候选, 2)
  assert.equal(reg.stats.补录有效, 0)
  assert.equal(reg.status, 'review')
})
test('Drafts bind to the full plan and never replace the original references', () => {
  const originalPlan = run()[0]
  const openings = originalPlan.items
    .filter((x) => !x.开场参考)
    .map((r) => ({
      slot: r.编号,
      sku: r.SKU,
      point: r.卖点编号,
      pointTitle: r.卖点,
      audience: r.人群,
      scene: r.场景,
      opening: '草稿' + r.编号,
    }))
  const [plan] = run({ openings })
  assert.equal(plan.status, 'review')
  assert.equal(plan.stats.已有开场, 10)
  assert.equal(plan.stats.补录草稿, 10)
  assert.equal(plan.stats.待拟开场, 0)
  assert.ok(plan.items.every((x) => x.开场参考))
  assert.deepEqual(plan, run({ openings: [...openings].reverse() })[0])
  assert.deepEqual(
    plan.items.filter((x) => !x.来源.includes('补录')),
    originalPlan.items.filter((x) => x.开场参考),
  )
  const stale = [...openings, { ...openings[0], slot: '01A' }]
  const [conflict] = run({ openings: stale })
  assert.equal(conflict.status, 'blocked')
  assert.deepEqual(conflict.items[0], originalPlan.items[0])
  const [again] = run({ openings, retests: [{ base: '01C', opening: '复测' }] })
  assert.equal(again.stats.复测, 1)
  assert.deepEqual(run()[0], originalPlan)
})
test('Changed context, duplicate slot and invalid patch never attach a stale draft', () => {
  const draft = {
    slot: '01C',
    sku: 'S',
    point: 'm',
    pointTitle: '透明支架',
    audience: '人群1',
    scene: '场景1',
    opening: '测试开场',
  }
  for (const field of Object.keys(draft)) {
    const [plan] = run({ openings: [{ ...draft, [field]: field === 'opening' ? '' : '不匹配' }] })
    assert.equal(plan.status, 'blocked')
    assert.equal(plan.stats.补录草稿, 0)
  }
  for (const openings of [[draft, draft], [null], { draft }, null]) {
    const [plan] = run({ openings })
    assert.equal(plan.status, 'blocked')
    assert.equal(plan.stats.补录草稿, 0)
  }
  const pairs = [...Array(5)].map((_, i) => ({
    audience: '人群' + (i + 1),
    scene: '场景' + (i + 1),
  }))
  const [changed] = run({ sku: 'S', point: 'm', pairs: pairs.reverse(), openings: [draft] })
  assert.equal(changed.stats.已有开场, 10)
  assert.equal(changed.stats.补录草稿, 0)
})
test('Retest only allows a single nonempty change on a known baseline', () => {
  const [x] = run({
    retests: [
      { base: '01A', opening: '新开场' },
      { base: '01A', opening: '另一个', scene: 'B' },
      { base: '01A', sku: 'T' },
    ],
  })
  assert.equal(x.status, 'blocked')
  assert.equal(x.tables[0].rows.length, 1)
  assert.equal(x.tables[0].rows[0].开场参考, '新开场')
})
test('Repeated rows are idempotent, retain leading zeroes, count one order only', () => {
  const input = { releases: [a, a, b], orders: [order, order], highPlays: 1000, lowPer1000: 1 }
  const [, x, y] = run(input)
  assert.deepEqual(run(input), run(input))
  assert.equal(y.status, 'ok')
  assert.equal(y.stats.关联订单, 1)
  assert.equal(y.stats.重复忽略, 2)
  assert.equal(x.stats.高播低转, 1)
  assert.equal(x.items[0].视频, '0001')
  assert.equal(x.items[0].千播订单, 1)
  assert.equal(x.items[0].商品点击率, 2.5)
  assert.equal(x.items[1].千播订单, null)
  assert.ok(!JSON.stringify(x).includes(order.order))
})
test('Same order with conflicting attribution, duplicate windows or unconfirmed media blocks import', () => {
  for (const t of [
    { releases: [a, b], orders: [order, { ...order, post: b.post }] },
    { releases: [a, { ...a, start: '2026-01-04' }], orders: [] },
    { releases: [{ ...a, assetsOk: false }] },
    { releases: [{ ...a, ordersComplete: false }] },
    { releases: [{ ...a, film: 'missing' }] },
    { releases: [{ ...a, sku: 'T' }] },
    { releases: [a], orders: [{ ...order, day: '2026-01-08' }] },
    { releases: [a], orders: [{ ...order, order: 123 }] },
  ]) {
    const [, x, y] = run(t)
    assert.equal(y.status, 'blocked')
    assert.equal(y.stats.关联订单, 0)
    assert.equal(x.items.length, 0)
  }
})
test('Same platform and order across different stores count separately', () => {
  const [, x, y] = run({
    releases: [a, { ...b, shop: 'other', plays: 2000 }],
    orders: [order, { ...order, post: b.post, shop: 'other' }],
  })
  assert.equal(y.stats.关联订单, 2)
  assert.deepEqual(
    x.items.map((r) => r.千播订单),
    [1, 0.5],
  )
})
test('Cross product requires matched currency, traffic, owner, attribution and profit rule', () => {
  assert.deepEqual(
    run({ releases: [a, c] })[1].tables[0].rows.map((x) => x.贡献利润),
    [10, -10],
  )
  for (const patch of [
    { currency: 'MXN' },
    { traffic: '付费' },
    { owner: '达人' },
    { profitRule: 'r2' },
    { attr: '1d' },
    { start: '2026-01-02' },
  ])
    assert.equal(run({ releases: [a, { ...c, ...patch }] })[1].stats.可比利润行, 0)
  assert.equal(run({ releases: [a, c, { ...b, profit: null }] })[1].stats.可比利润行, 0)
})
test('Unknown order totals and malformed input do not pass; source stays byte-identical', () => {
  assert.equal(run({ orders: [null] })[1].status, 'blocked')
  assert.deepEqual(original, fs.readFileSync(file))
})
