'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { audit } = require('./inbox.cjs')
const collection = {
  summary: {
    pending: 3,
    hold: 1,
    rejected: 0,
    unresolved: 0,
    pendingBlocksExcludingHold: { sku: 2, ratings: 1 },
  },
  exceptions: { blocked: ['private'], rejected: [], unresolved: [] },
}
const checks = {
  当款待审核: true,
  实质双向交流: true,
  型号适配: true,
  '当款 Brief': true,
  具体拍法: true,
  无冲突或暂停: true,
}
const track = {
  stage: '待审核',
  pid: 'private',
  sku: 'private',
  checks,
  routes: ['private'],
  recommended: true,
}
const person = (...tracks) => [{ n: 'private', tracks }]

test('P0-05 自动剔除搁置，遇人机验证暂停，不暴露商品标识', () => {
  const [row] = audit({ collection: { ...collection, state: 'human-verification' } })
  assert.equal(row.status, 'blocked')
  assert.equal(row.stats.待核, 2)
  assert.equal(row.blocks.sku, 2)
  assert.match(row.issues[0], /人工验证/)
  assert.doesNotMatch(JSON.stringify(row), /private/)
})
test('P0-05 摘要与异常明细对不上，不生成补缺清单', () => {
  const [row] = audit({
    collection: { ...collection, summary: { ...collection.summary, hold: 0 } },
  })
  assert.equal(row.status, 'missing')
  assert.equal(row.blocks, undefined)
})
test('P0-11 回执不明按账号合并，重复执行不泄露文本、不变更输入', () => {
  const input = {
    receipts: ['sent', 'pending', 'uncertain'].map((status) => ({
      handle: 'private',
      reply: 'private',
      status,
    })),
  }
  const copy = structuredClone(input)
  const [r] = audit(input)
  assert.equal(r.stats.去重账号, 1)
  assert.equal(r.status, 'blocked')
  assert.equal(r.details.length, 2)
  assert.doesNotMatch(JSON.stringify(r), /private/)
  assert.deepEqual(audit(input), [r])
  assert.deepEqual(input, copy)
})
test('P0-12 同达人逐款复核，矛盾推荐、过期和无推荐均不放行', () => {
  const [r] = audit({
    people: person(
      track,
      { ...track, sku: 'b', routes: [] },
      { ...track, sku: 'c', applicationExpired: true },
      { ...track, sku: 'd', recommended: false, checks: { ...checks, 型号适配: false } },
    ),
  })
  assert.deepEqual(r.stats, { 待审: 4, 过期: 1, 证据异常: 1, 暂缓: 0, 候选: 1 })
  assert.equal(r.missingChecks.型号适配, 1)
  assert.equal(r.details.length, 4)
  assert.doesNotMatch(JSON.stringify(r), /private/)
})
test('P0-12 不按分数自造推荐；重复款和未决回执暂停', () => {
  assert.equal(audit({ people: person({ ...track, recommended: false }) })[0].stats.候选, 0)
  assert.equal(audit({ people: person(track, track) })[0].stats.候选, 0)
  const [, r] = audit({
    receipts: [{ handle: 'private', status: 'pending' }],
    people: person(track),
  })
  assert.equal(r.stats.暂缓, 1)
  assert.equal(r.stats.候选, 0)
})
test('缺少数据不能判断正常', () => {
  for (const r of audit({ collection: null, people: [], receipts: [] }))
    assert.equal(r.status, 'missing')
})
