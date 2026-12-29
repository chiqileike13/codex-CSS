'use strict'
const { test } = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { audit } = require('./design.cjs')
const { run, loadInput, initialize } = require('./run.cjs')
const variant = {
  variantId: '007',
  sku: 'A',
  stock: 7,
  priceMinor: 1089,
  imageId: 'photo',
  currency: 'BRL',
  available: true,
}
const pair = () =>
  ['mobile', 'desktop'].map((device) => ({
    ...variant,
    device,
    display: { ...variant, canAdd: true },
    cart: { sku: 'A', variantId: '007' },
  }))
const model = () => {
  const measured = {
    size: [100, 60, 10],
    opening: [5, 40, 0],
    axisStart: [0, 1, 0],
    axisEnd: [0, 1, 90],
  }
  return {
    model: 'M',
    views: { front: 'f', back: 'b', side: 's' },
    measured,
    grey: structuredClone(measured),
    toleranceMm: 0.5,
  }
}
const shop = (rows) => audit({ shop: rows, models: [] })[0]
const models = (rows) => audit({ shop: [], models: rows })[1]
test('13 完整双端快照以及字符串 ID', () => {
  assert.equal(shop(pair()).status, 'ok')
  assert.equal(shop(pair().slice(1)).status, 'blocked')
  assert.equal(shop([]).status, 'missing')
  const a = pair()
  a[0].cart.variantId = 7
  assert.equal(shop(a).status, 'blocked')
})
test('13 主图、价格、库存、币种、按钮、购物车 SKU 均单独拦截', () => {
  for (const k of ['imageId', 'priceMinor', 'stock', 'currency', 'canAdd', 'variantId']) {
    const a = pair()
    delete a[0].display[k]
    assert.equal(shop(a).status, 'blocked', k)
  }
  const b = pair()
  b[1].cart.sku = 'B'
  assert.equal(shop(b).status, 'blocked')
})
test('13 双端缺货、预售和跨端基准冲突', () => {
  const a = pair()
  for (const v of a) {
    v.available = v.display.available = v.display.canAdd = false
    v.stock = v.display.stock = 0
    v.cart = null
  }
  assert.equal(shop(a).status, 'ok')
  const b = pair()
  for (const v of b) v.stock = v.display.stock = 0
  assert.equal(shop(b).status, 'blocked')
  for (const v of b) v.backorder = true
  assert.equal(shop(b).status, 'ok')
  b[0].priceMinor = b[0].display.priceMinor = 998
  assert.equal(shop(b).status, 'blocked')
})
test('14 三面图、公差、轴向、孔位和真实三维距离', () => {
  const a = model()
  a.grey.size[0] += 0.5
  assert.equal(models([a]).status, 'ok')
  for (const change of [
    (r) => {
      r.views.side = 'f'
    },
    (r) => {
      delete r.toleranceMm
    },
    (r) => {
      r.grey.axisStart[1] += 0.6
    },
    (r) => {
      r.grey.axisEnd = r.grey.axisStart
    },
    (r) => {
      r.grey.opening = [5.4, 40.4, 0]
    },
    (r) => {
      r.grey.size[0] = 100.6
    },
    (r) => {
      r.landmarkReport = { schema: 'landmark_fit_report.v1', all_pass: true, landmarks: [] }
    },
  ]) {
    const m = model()
    change(m)
    assert.equal(models([m]).status, 'blocked')
  }
  assert.equal(models([]).status, 'missing')
})
const fixture = () => ({
  marketRows: [{ site: 'BR', report: 3, id: '0001', sales7: 0, sales28: 1, totalSales: 12 }],
  products: [],
  offers: [],
  media: {},
  receipts: [],
  collection: {},
  people: [],
  shop: pair(),
  models: [model()],
})
test('全部 15 条，缺快照不误判，单模块故障隔离', async () => {
  const one = await run(fixture())
  assert.deepEqual(
    one.rows.map((r) => r.id),
    Array.from({ length: 15 }, (_, i) => i + 1),
  )
  assert.deepEqual(one.errors, [])
  assert.equal(one.rows[11].status, 'missing')
  assert.equal(one.rows[12].status, 'ok')
  const m = Object.fromEntries(
    ['commerce', 'media', 'design', 'inbox'].map((n) => [n, require('./' + n + '.cjs')]),
  )
  m.inbox = {
    audit() {
      throw Error('private')
    },
  }
  const bad = await run(fixture(), '测试', m)
  assert.deepEqual(bad.errors, ['inbox'])
  assert.equal(bad.rows[4].status, 'missing')
  assert.equal(bad.rows[13].status, 'ok')
  assert.ok(!JSON.stringify(bad).includes('private'))
})
test('补规格只读叠加，拒绝无证据、错款或覆盖', async () => {
  const a = fixture()
  const patch = {
    site: 'BR',
    report: 3,
    id: '0001',
    model: '梯',
    size: '1m',
    material: '铝',
    kit: '单件',
    confirmed: true,
    source: '测量单',
  }
  const first = await run({ ...a, specPatch: [patch] })
  assert.equal(first.rows[0].stats.已补规格, 1)
  assert.equal(first.rows[0].stats.缺规格, 0)
  assert.equal(a.marketRows[0].model, undefined)
  for (const delta of [{ site: 'MX' }, { source: '' }, { confirmed: false }, { id: 1 }]) {
    assert.equal(
      (await run({ ...a, specPatch: [{ ...patch, ...delta }] })).rows[0].status,
      'blocked',
    )
  }
  a.marketRows[0].model = '其他型号'
  assert.equal((await run({ ...a, specPatch: [patch] })).rows[0].status, 'blocked')
})
test('09 部分补镜头不覆盖整库；按成片及镜号去重', async () => {
  const a = fixture()
  a.media = {
    films: [{ id: 'f' }, { id: 'g' }],
    clips: [{ film: 'f', shot: '01', source: '实拍' }],
  }
  assert.equal((await run(a)).rows[8].status, 'review')
  a.media.clips.push({ film: 'g', shot: '01', source: '实拍' })
  assert.equal((await run(a)).rows[8].status, 'ok')
  a.media.clips.push({ ...a.media.clips[0] })
  assert.equal((await run(a)).rows[8].status, 'review')
})
test('模板仅首次写入，空报价不算利润，拒绝自动替换数据源及坏文件', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-ops-tests-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const f = path.join(dir, '经营补充.json')
  assert.equal(initialize([{ id: 3, templates: [{ sku: 'A', price: null }] }], dir), true)
  assert.deepEqual(loadInput(f, true).offers, [])
  fs.writeFileSync(f, '{"marketRows":[]}')
  assert.equal(initialize([], dir), false)
  assert.throws(() => loadInput(f, true))
  assert.deepEqual(loadInput(f, false), { marketRows: [] })
  fs.writeFileSync(f, '{')
  assert.throws(() => loadInput(f, true))
})
