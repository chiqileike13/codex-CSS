'use strict'
const test = require('node:test'),
  assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { cost, audit } = require('./content.cjs')
const { initialize, run, loadInput, template } = require('./run.cjs')
const { sign, has } = require('./previews.cjs')
const dir = (t) => {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'ops-qa-'))
  t.after(() => fs.rmSync(p, { recursive: true, force: true }))
  return p
}
const batch = () => ({
  id: 'b',
  currency: 'CNY',
  standard: '确认版',
  assets: ['A', 'B', 'C'],
  films: [
    { id: '1', accepted: true },
    { id: '2', accepted: true },
    { id: '3', accepted: false },
  ],
  posts: [{ id: '0001', film: '1' }],
  expenses: [
    { id: 'a', amount: 102.11, kind: '制作' },
    { id: 'b', amount: 1.14, kind: '返工' },
  ],
})
test('02 成本含返工，三种数量不混用，按分取整', () => {
  const r = cost([batch()])
  assert.equal(r.status, 'ok')
  assert.deepEqual(r.items[0], {
    批次: 'b',
    币种: 'CNY',
    素材: 3,
    送审: 3,
    合格片: 2,
    发布量: 1,
    含返工总成本: 103.25,
    单条成本: 51.63,
  })
})
test('02 合格片为零不出金额，缺资料、重复、币种不一致及未验收的发布暂停核算', () => {
  const a = batch()
  a.posts = []
  for (const f of a.films) f.accepted = false
  assert.equal(cost([a]).items[0].单条成本, null)
  assert.equal(cost([]).status, 'missing')
  for (const change of [
    (x) => x.expenses.pop(),
    (x) => (x.expenses[0].currency = 'BRL'),
    (x) => (x.expenses[0].amount = -20),
    (x) => (x.posts[0].film = '3'),
    (x) => x.assets.push('A'),
    (x) => x.expenses.push({ ...x.expenses[0] }),
    (x) => (x.standard = ''),
  ]) {
    const x = batch()
    change(x)
    assert.equal(cost([x]).stats.核算批次, 0)
  }
})
function mock(t) {
  const cache = dir(t),
    token = sign('one') + '.mp4'
  fs.writeFileSync(path.join(cache, token), 'stub')
  const frames = [0, 90, 180].map((angle, n) => ({ angle, n, token: sign(n) + '.jpg' }))
  for (const f of frames) fs.writeFileSync(path.join(cache, f.token), 'jpg')
  return {
    cache,
    library: {
      assets: 1,
      films: [
        { id: '1', token, sec: 3 },
        { id: '2', sec: 60, long: true },
      ],
    },
    scenes: [{ scene: 'x', hasProject: true, frames, contacts: 0, samples: 360 }],
  }
}
test('06 只核短片，未判读不记通过，换版后旧标记失效', (t) => {
  const ctx = mock(t),
    id = sign('one')
  const input = { content: { openings: [{ version: id, verdict: '看得懂' }] } }
  assert.equal(audit({}, ctx)[1].items.length, 1)
  assert.equal(audit({}, ctx)[1].status, 'review')
  assert.equal(audit(input, ctx)[1].status, 'ok')
  input.content.openings[0].version = sign('past')
  assert.equal(audit(input, ctx)[1].stats.失效记录, 1)
  assert.equal(audit(input, ctx)[1].status, 'review')
})
test('11 要三帧完整、人工复核且无历史预警，冲突即拦截', (t) => {
  const ctx = mock(t),
    version = audit({}, ctx)[2].items[0].版本
  const input = { content: { folds: [{ version, verdict: '接触正常' }] } }
  assert.equal(audit(input, ctx)[2].status, 'ok')
  ctx.scenes[0].contacts = 1
  assert.equal(audit(input, ctx)[2].status, 'blocked')
  ctx.scenes[0].contacts = 0
  ctx.scenes[0].frames.pop()
  assert.equal(audit(input, ctx)[2].status, 'missing')
})
test('预览只允许完整哈希和既定后缀', (t) => {
  const c = mock(t),
    token = c.library.films[0].token
  assert.ok(has(c.cache, token))
  for (const v of ['../' + token, token + '.txt', 'x.mp4', sign('other') + '.mp4'])
    assert.equal(has(c.cache, v), false)
})
test('空输入模板、无覆盖重跑、畸形输入拒绝', (t) => {
  const f = path.join(dir(t), 'a.json')
  assert.equal(initialize(f), true)
  assert.deepEqual(loadInput(f), template())
  fs.writeFileSync(f, '{"content":{"batches":false}}')
  assert.equal(initialize(f), false)
  assert.throws(() => loadInput(f))
  for (const s of ['{"content":{"path":"fake"}}', '{"oops":{}}', '[]', 'bad']) {
    fs.writeFileSync(f, s)
    assert.throws(() => loadInput(f))
  }
})
test('独立模块失败返回 12 条，重复 ID 不可直接通过', async () => {
  const r = await run({}, 'test', (name) => ({
    audit() {
      if (name === 'store') throw Error('hidden')
      return [1, 1, 9].map((id) => ({ id, summary: '检查结果', status: 'ok' }))
    },
  }))
  assert.deepEqual(
    r.rows.map((x) => x.id),
    Array.from({ length: 12 }, (_, i) => i + 1),
  )
  assert.deepEqual(r.errors, ['store'])
  assert.equal(r.rows[0].status, 'missing')
  assert.equal(r.rows[8].status, 'ok')
  assert.equal(r.rows[9].status, 'missing')
  assert.ok(!JSON.stringify(r).includes('hidden'))
})
