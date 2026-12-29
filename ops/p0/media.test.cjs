'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { audit, template } = require('./media.cjs')
const pick = (id, media, mediaPatch) => audit({ media, mediaPatch }).find((r) => r.id === id)
const source = {
  assets: [
    {
      id: 'A',
      rights: '仅参考',
      suggest: [
        ['X', []],
        ['X', []],
        ['bad', []],
      ],
    },
  ],
  shots: [{ id: 'X' }],
  products: [{ id: 'P', sku: 'S' }],
  versions: [
    {
      id: 'V',
      product: 'P',
      point: 'M',
      shots: [{ id: 'X', action: '翻盖', links: [['A', '仅参考', '图', '仅参考']] }],
    },
  ],
}
const basic = {
  version: 'V',
  post: '01234567890123456789',
  platform: 'TK',
  account: 'unpublished-account',
  owner: '自营',
  traffic: '自然',
  start: '2026-01-01',
  end: '2026-01-07',
  attr: '7d',
  plays: 1000,
  orders: 5,
}
const sample = {
  sku: 'S',
  model: 'M',
  color: '红',
  ref: '图1',
  sample: '试镜1',
  rightsOk: true,
  openingsOk: true,
  movementOk: true,
  sampleOk: true,
}

test('Empty snapshot never implies success and never mixes in top-level products', () => {
  assert.ok(audit({ media: {}, ...template() }).every((r) => r.status === 'missing'))
  const x = audit({
    media: { versions: source.versions, tests: [basic] },
    products: source.products,
  })
  assert.equal(x.find((r) => r.id === 10).stats.隔离, 1)
  assert.equal(audit({ trials: [sample] }, { mediaDb: ':memory:' })[2].status, 'ok')
})
test('Candidates deduplicate, are not automatically used and do not change inputs', () => {
  const before = JSON.stringify(source)
  const result = pick(7, source)
  assert.equal(result.stats.候选对, 1)
  assert.equal(result.stats.已关联, 0)
  assert.equal(result.stats.授权候选对, 0)
  assert.equal(JSON.stringify(source), before)
  assert.deepEqual(result, pick(7, source, template().mediaPatch))
})
test('Overlay gives human approval precedence and keeps base read-only', () => {
  const patch = { links: [{ shot: 'X', asset: 'A', role: '实际使用' }] }
  assert.equal(pick(2, source, patch).status, 'blocked')
  patch.assets = [{ id: 'A', rights: '已授权' }]
  assert.equal(pick(2, source, patch).status, 'ok')
  assert.equal(pick(7, source, patch).status, 'ok')
  assert.equal(source.assets[0].rights, '仅参考')
  assert.equal(pick(7, source, { links: [['X', 'Z', '仅参考']] }).status, 'blocked')
})
test('Snapshot authorization cannot be retroactively granted by a new asset note', () => {
  const patch = {
    assets: [{ id: 'A', rights: '已授权' }],
    versions: [
      {
        id: 'V2',
        point: 'M',
        shots: [{ id: 'X', action: 'a', links: [['A', '实际使用', '图', '待核实']] }],
      },
    ],
  }
  assert.equal(pick(2, source, patch).stats.违规关联, 1)
  assert.equal(pick(2, source, { versions: source.versions }).status, 'blocked')
})
test('Trial approval requires all locks, the sample, and human confirmation', () => {
  assert.equal(pick(8, { trials: [sample] }).status, 'ok')
  assert.equal(pick(8, { trials: [{ ...sample, sample: '' }] }).status, 'review')
  assert.equal(pick(8, { trials: [{ ...sample, ref: '' }] }).status, 'blocked')
  assert.equal(pick(8, { trials: [{ ...sample, openingsOk: false }] }).status, 'blocked')
  assert.equal(pick(8, { trials: [sample, { ...sample, color: '蓝' }] }).stats.款式冲突, 2)
})
test('Claims require independent SKU-specific evidence, regardless of source', () => {
  const row = {
    source: '生成镜头',
    sku: 'S',
    evidenceSku: 'S',
    evidence: '实测单',
    evidenceOk: true,
  }
  const x = pick(9, {
    clips: [
      { ...row, source: '实拍', claim: '防摔', evidenceOk: false },
      { ...row, claim: 'suporta 100 kg', evidenceSku: 'X' },
      { ...row, claim: 'Drop-proof' },
    ],
  })
  assert.equal(x.stats.性能声明, 3)
  assert.equal(x.stats.缺实测复核, 2)
  assert.equal(x.status, 'blocked')
  assert.equal(pick(9, { clips: [{ ...row, claim: '承重' }] }).status, 'ok')
  assert.equal(
    pick(9, { films: [{ id: 'f', method: 'FFmpeg' }], clips: [{ source: '混剪' }] }).status,
    'review',
  )
})
test('Group only like-for-like tests, keep zero denominators null and hide account names', () => {
  const result = pick(10, source, {
    tests: [
      basic,
      { ...basic, post: '02', plays: 1500, orders: 15 },
      { ...basic, traffic: '付费', plays: 0, orders: 0 },
      { ...basic, owner: '达人', post: '03' },
      { ...basic, attr: '1d' },
      { ...basic, start: '2026-01-08', end: '2026-01-14' },
    ],
  })
  assert.equal(result.status, 'ok')
  assert.equal(result.groups.length, 5)
  assert.equal(result.groups.find((g) => g.rows.length === 2).per1000, 8)
  assert.equal(result.groups.find((g) => g.traffic === '付费').per1000, null)
  assert.ok(!JSON.stringify(result).includes(basic.account))
  const full = audit({ media: source, mediaPatch: { tests: [basic] } }, { full: true }).find(
    (r) => r.id === 10,
  )
  assert.equal(full.groups[0].videos[0].post, basic.post)
  assert.ok(!JSON.stringify(full).includes(basic.account))
})
test('Overlapping intervals quarantine both sides, not independent traffic', () => {
  const result = pick(10, source, {
    tests: [
      basic,
      { ...basic, start: '2026-01-07', end: '2026-01-09' },
      { ...basic, traffic: '付费' },
    ],
  })
  assert.equal(result.stats.隔离, 2)
  assert.deepEqual(
    result.groups.map((g) => g.traffic),
    ['付费'],
  )
})
test('Quarantine owner conflicts, invalid dates, mismatched SKU and mixed traffic', () => {
  const result = pick(10, source, {
    tests: [
      basic,
      { ...basic, owner: '达人' },
      { ...basic, end: '2026-02-30' },
      { ...basic, sku: 'T' },
      { ...basic, traffic: '混合未拆' },
      { ...basic, post: 1234 },
    ],
  })
  assert.equal(result.stats.隔离, 6)
  assert.deepEqual(result.groups, [])
})
test('Zero-play rows cannot inflate measured conversion', () => {
  const result = pick(10, source, {
    tests: [basic, { ...basic, post: '04', plays: 0, orders: 20 }],
  })
  assert.deepEqual(
    result.groups.map((g) => g.per1000),
    [5, null],
  )
})
test('A malformed patch or a repeated record fails without a partial merge', () => {
  for (const patch of [
    { assets: [{}] },
    {
      tests: [
        { ...basic, id: 'T' },
        { ...basic, id: 'T' },
      ],
    },
    { versions: 42 },
    [],
  ]) {
    assert.ok(audit({ media: source, mediaPatch: patch }).every((r) => r.status === 'blocked'))
  }
  assert.equal(pick(10, source, { tests: [basic] }).status, 'ok')
})
