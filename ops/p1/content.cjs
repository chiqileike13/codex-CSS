'use strict'
const path = require('node:path'),
  { execFileSync } = require('node:child_process')
const { library, cache, has, sign, prepare } = require('./previews.cjs')
const valid = (x) => typeof x === 'string' && x.trim() === x && !!x
function cost(batches, lib) {
  const stats = {
    入库素材: lib?.assets ?? '未读到',
    入库成片: lib?.films.length ?? '未读到',
    核算批次: 0,
  }
  const items = [],
    issues = []
  const seen = new Set()
  const ids = (xs) => Array.isArray(xs) && xs.every(valid) && xs.length === new Set(xs).size
  const money = (x) =>
    Number.isFinite(x) &&
    x >= 0 &&
    Number.isSafeInteger(Math.round(x * 100)) &&
    Math.abs(Math.round(x * 100) - x * 100) < 1e-6
  for (const r of batches) {
    const { id, currency, standard, assets, films, posts, expenses } = r || {}
    const bad = []
    if (!valid(id) || seen.has(id)) bad.push('批号')
    seen.add(id)
    if (!/^[A-Z]{3}$/.test(currency) || !valid(standard)) bad.push('币种或验收标准')
    if (!ids(assets)) bad.push('素材编号')
    if (
      !Array.isArray(films) ||
      !films.length ||
      !ids(films.map((x) => x?.id)) ||
      !films.every((x) => typeof x.accepted === 'boolean')
    )
      bad.push('成片编号或验收')
    if (
      !Array.isArray(posts) ||
      !ids(posts.map((x) => x?.id)) ||
      !posts.every(
        (p) => Array.isArray(films) && films.some((f) => f?.id === p.film && f?.accepted === true),
      )
    )
      bad.push('发布编号或合格片关联')
    if (
      !Array.isArray(expenses) ||
      !ids(expenses.map((x) => x?.id)) ||
      !expenses.every(
        (e) =>
          ['制作', '返工'].includes(e?.kind) &&
          money(e?.amount) &&
          (!Object.hasOwn(e, 'currency') || e.currency === currency),
      ) ||
      !['制作', '返工'].every((k) => expenses.some((e) => e?.kind === k))
    )
      bad.push('制作与返工费用')
    const total = bad.length ? null : expenses.reduce((n, e) => n + Math.round(e.amount * 100), 0)
    if (total !== null && !Number.isSafeInteger(total)) bad.push('金额过大')
    if (bad.length) {
      issues.push((id || '未填批号') + ' 核对' + bad.join('、'))
      items.push({ 批次: id, 异常: bad.join('、') })
      continue
    }
    const count = films.filter((f) => f.accepted).length
    if (!count) issues.push(id + ' 无合格片，不计算单条成本')
    items.push({
      批次: id,
      币种: currency,
      素材: assets.length,
      送审: films.length,
      合格片: count,
      发布量: posts.length,
      含返工总成本: total / 100,
      单条成本: count ? Math.round(total / count) / 100 : null,
    })
    stats.核算批次++
  }
  return {
    id: 2,
    status: !batches.length ? 'missing' : issues.length ? 'review' : 'ok',
    stats,
    items,
    issues: issues.slice(0, 12),
    summary: !batches.length
      ? '缺批次验收和实际费用，库存量不作合格数'
      : '已核算 ' + stats.核算批次 + ' 批，待核 ' + issues.length + ' 项',
  }
}
function scan(copy = false) {
  const args = ['-I', '-B', path.join(__dirname, 'frames.py')]
  if (copy) args.push('--prepare')
  return JSON.parse(
    execFileSync('python', args, {
      windowsHide: true,
      timeout: 60000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  )
}
function mergeChecks(r, checks) {
  const validStates = r.id === 6 ? ['看得懂', '需改开头'] : ['接触正常', '需改动作']
  const state = new Map(),
    bad = new Set()
  for (const c of checks) {
    if (!valid(c?.version) || !validStates.includes(c?.verdict) || state.has(c.version))
      bad.add(c?.version)
    else state.set(c.version, c.verdict)
  }
  const keys = new Set()
  for (const item of r.items) {
    const k = item.版本
    if (k) keys.add(k)
    item.人工结论 = k && !bad.has(k) ? state.get(k) || '待看' : '待核'
  }
  r.stats.已核 = r.items.filter((t) => validStates.includes(t.人工结论)).length
  r.stats.需改 = r.items.filter((t) => t.人工结论 === validStates[1]).length
  r.stats.失效记录 = [
    ...new Set([...bad, ...state.keys()].filter((k) => bad.has(k) || !keys.has(k))),
  ].length
  if (r.stats.失效记录) r.issues.push('有过期、冲突或无效审片记录，需按本版重核')
  if (
    r.status === 'review' &&
    r.items.length &&
    r.stats.已核 === r.items.length &&
    !r.stats.需改 &&
    !r.stats.失效记录 &&
    !r.issues.length
  )
    r.status = 'ok'
  return r
}
function intros(lib, checks, dir = cache) {
  const items = (lib?.films || [])
    .filter((f) => !f.long)
    .map((f) => {
      const token = has(dir, f.token) ? f.token : null
      return {
        成片: f.id,
        秒数: f.sec,
        预览: token ? '已静音' : f.reason || '待生成',
        版本: token?.split('.')[0] || null,
      }
    })
  const n = items.filter((i) => i.版本).length
  return mergeChecks(
    {
      id: 6,
      status: n ? 'review' : 'missing',
      items,
      stats: { 待检短片: items.length, 静音预览: n, 预览缺口: items.length - n },
      issues: !lib
        ? ['五库成片不可读']
        : n < items.length
          ? ['更新审片缓存，检查时长或源文件']
          : [],
      summary: '不足 60 秒的开头已备 ' + n + '/' + items.length + ' 条，静音遮字后复核',
    },
    checks,
  )
}
function folds(rows, checks, dir = cache) {
  const items = rows.map((r) => {
    const ready = r.frames?.length === 3 && r.frames.every((f) => has(dir, f.token))
    return {
      场景: r.scene,
      工程: r.hasProject ? '已找到' : '缺工程',
      抽帧: ready ? 3 : 0,
      书脊角度: r.frames?.map((f) => f.angle + '°').join(' / '),
      触碰预警帧: r.contacts ?? null,
      历史检查帧: r.samples ?? 0,
      版本: ready ? sign([r.scene, r.frames]) : null,
      frames: ready ? r.frames : [],
    }
  })
  const n = items.filter((i) => i.版本).length,
    flags = items.filter((i) => i.触碰预警帧 > 0).length
  return mergeChecks(
    {
      id: 11,
      items,
      status: flags ? 'blocked' : n ? 'review' : 'missing',
      stats: {
        工程: items.filter((i) => i.工程 === '已找到').length,
        三帧组: n,
        历史检查帧: items.reduce((a, b) => a + b.历史检查帧, 0),
        预警组: flags,
      },
      issues: !rows.length
        ? ['缺已校验的工程帧和时间轴']
        : items.some((i) => !i.版本 || i.触碰预警帧 !== 0 || i.工程 !== '已找到')
          ? ['核对缺失的三帧、工程或碰撞记录']
          : [],
      summary: n + ' 组三帧，' + flags + ' 组历史碰撞预警，接触与遮挡需目检',
    },
    checks,
  )
}
function template() {
  return { content: { batches: [], openings: [], folds: [] } }
}
function audit(input = {}, ctx = {}) {
  const data = input.content || {}
  let lib = ctx.library,
    scenes = ctx.scenes
  if (lib === undefined)
    try {
      lib = library()
    } catch {
      lib = null
    }
  if (scenes === undefined)
    try {
      scenes = scan()
    } catch {
      scenes = []
    }
  return [
    cost(data.batches || [], lib),
    intros(lib, data.openings || [], ctx.cache),
    folds(scenes, data.folds || [], ctx.cache),
  ]
}
async function build() {
  const result = {}
  try {
    result.clips = await prepare()
  } catch {
    result.clips = null
  }
  try {
    result.scenes = scan(true).filter(
      (x) => x.frames.length === 3 && x.frames.every((f) => f.token),
    ).length
  } catch {
    result.scenes = null
  }
  if (!result.clips && result.scenes === null) throw Error('预览源不可读')
  return result
}
if (require.main === module && process.argv[2] === '--prepare')
  build()
    .then((r) => console.log(JSON.stringify(r)))
    .catch(() => {
      process.exitCode = 1
    })
module.exports = { audit, build, template, cost, mergeChecks }
