'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const root = path.resolve(__dirname, '../../../shop')
const read = (file) => {
  try {
    return fs.readFileSync(path.join(root, file), 'utf8')
  } catch {
    return ''
  }
}
const text = (x) => typeof x === 'string' && !!x.trim() && x === x.trim()
const yes = (x) => typeof x === 'boolean'
const same = (a, b) => text(a) && a === b
const list = (x) => (Array.isArray(x) ? x : [])
function theme() {
  const product = read('theme/sections/main-product.liquid'),
    cart = read('theme/sections/main-cart.liquid'),
    script = read('theme/assets/focus.js')
  const probes = [
    [
      '按变体取值',
      /selected_or_first_available_variant/.test(product) && /name=["']id["']/.test(product),
    ],
    ['变体切换', /data-variant/.test(script) && /searchParams\.set\(['"]variant/.test(script)],
    ['变体主图', /variant\.(featured_image|featured_media|image)/.test(product)],
    ['变体价格', /variant\.price/.test(product)],
    ['可售状态', /variant\.available/.test(product)],
    ['购物车明示 SKU', /item\.(variant\.)?sku\b/.test(cart)],
  ]
  const items = probes.map(([name, found]) => ({ name, found })),
    n = items.filter((i) => i.found).length
  return {
    id: 13,
    status: product ? 'review' : 'missing',
    summary: product ? '主题命中 ' + n + '/6 个检查点，缺双端购物车对照' : '无本地主题或变体快照',
    stats: { 模板命中: n, 模板检查: 6 },
    issues: [
      ...probes.filter((x) => !x[1]).map((x) => '模板未发现' + x[0]),
      '静态结果不代表线上结账通过',
    ],
    items,
  }
}
function shop(rows) {
  if (!list(rows).length)
    return {
      id: 13,
      status: 'missing',
      summary: '缺变体与购物车快照',
      stats: {},
      issues: [],
      items: [],
    }
  const seen = new Map(),
    items = []
  for (const r of rows) {
    const {
      variantId,
      sku,
      priceMinor,
      currency,
      imageId,
      available,
      stock,
      device,
      cart,
      display = {},
    } = r || {}
    const problems = [],
      check = (ok, msg) => {
        if (!ok) problems.push(msg)
      }
    const price = Number.isSafeInteger(priceMinor) && priceMinor >= 0 && /^[A-Z]{3}$/.test(currency)
    check(['mobile', 'desktop'].includes(device), '设备')
    check(same(variantId, display?.variantId), '所选变体')
    check(text(sku), '商品 SKU')
    check(same(imageId, display?.imageId), '主图')
    check(
      price && priceMinor === display?.priceMinor && currency === display?.currency,
      '价格或币种',
    )
    check(
      yes(available) && available === display?.available && available === display?.canAdd,
      '可售状态或加购按钮',
    )
    check(Number.isSafeInteger(stock) && stock >= 0 && stock === display?.stock, '可售库存数量')
    if (available === true && stock === 0) check(r.backorder === true, '零库存未确认预售')
    if (available === true)
      check(same(sku, cart?.sku) && same(variantId, cart?.variantId), '购物车 SKU 或变体')
    if (available === false) check(cart === null, '售罄仍可加入或未核')
    const expected = JSON.stringify([
      sku,
      priceMinor,
      currency,
      imageId,
      available,
      stock,
      r.backorder,
    ])
    const entry = seen.get(variantId) || { devices: new Set(), expected }
    check(expected === entry.expected, '双端基准冲突')
    check(!entry.devices.has(device), '重复快照')
    entry.devices.add(device)
    seen.set(variantId, entry)
    items.push({ variantId, device, sku, problems })
  }
  for (const [id, { devices }] of seen)
    for (const d of ['mobile', 'desktop'])
      if (!devices.has(d)) items.push({ variantId: id, device: d, problems: ['缺设备快照'] })
  const bad = items.filter((i) => i.problems.length)
  return {
    id: 13,
    status: bad.length ? 'blocked' : 'ok',
    summary: seen.size + ' 个变体，' + bad.length + ' 处快照待修正',
    stats: { 变体: seen.size, 已交快照: rows.length, 异常或缺失: bad.length },
    items,
    issues: bad.slice(0, 6).map((i) => [i.variantId, i.device, i.problems.join('、')].join(' · ')),
  }
}
function modelInventory() {
  const dir = path.join(root, 'ANBIUX-GLB-v11')
  let prior = {}
  try {
    prior = JSON.parse(read('studio/check-glb-results.json'))
  } catch {}
  let files = []
  try {
    files = fs.readdirSync(dir).filter((x) => /\.glb$/i.test(x))
  } catch {}
  const items = files.map((f) => {
    const model = path.parse(f).name
    let fd
    try {
      fd = fs.openSync(path.join(dir, f), 'r')
      const head = Buffer.alloc(20)
      if (
        fs.readSync(fd, head) !== 20 ||
        head.toString('ascii', 0, 4) !== 'glTF' ||
        head.readUInt32LE(4) !== 2 ||
        head.readUInt32LE(8) !== fs.fstatSync(fd).size ||
        head.toString('ascii', 16, 20) !== 'JSON'
      )
        throw Error()
      const n = head.readUInt32LE(12)
      if (!n || n > 16 * 1024 * 1024) throw Error()
      const buf = Buffer.alloc(n)
      if (fs.readSync(fd, buf) !== n) throw Error()
      const d = JSON.parse(buf.toString())
      if (!d.meshes?.length || !d.nodes?.length) throw Error()
      return {
        model,
        nodes: d.nodes.length,
        meshes: d.meshes.length,
        contactReport: Object.hasOwn(prior, model),
        missing: '正侧背、实测尺寸、开孔及轴点对照',
      }
    } catch {
      return { model, error: 'GLB 头或网格目录不可读' }
    } finally {
      if (fd !== undefined) fs.closeSync(fd)
    }
  })
  const n = items.filter((x) => x.error).length
  return {
    id: 14,
    status: n ? 'blocked' : 'missing',
    summary: files.length
      ? '已查 ' + items.length + ' 个 GLB 目录，缺实测对照'
      : '缺模型和实测对照',
    stats: {
      模型: items.length,
      有碰撞记录: items.filter((x) => x.contactReport).length,
      目录异常: n,
    },
    items,
    issues: ['历史碰撞结果不能证明毫米尺寸或转轴正确'],
  }
}
function models(rows) {
  const items = [],
    ids = new Set()
  const xyz = (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)
  for (const row of list(rows)) {
    const {
      model,
      views = {},
      measured = {},
      grey = {},
      toleranceMm: t,
      landmarkReport: report,
    } = row || {}
    const problems = [],
      diffMm = {}
    if (!text(model) || ids.has(model)) problems.push('型号缺失或重复')
    ids.add(model)
    const pics = new Set()
    for (const [k, label] of [
      ['front', '正面'],
      ['side', '侧面'],
      ['back', '背面'],
    ]) {
      const v = views?.[k]
      if (!text(v) || pics.has(v)) problems.push('补' + label + '图')
      pics.add(v)
    }
    if (!Number.isFinite(t) || t < 0) problems.push('缺毫米公差')
    for (const k of ['size', 'opening', 'axisStart', 'axisEnd']) {
      const a = measured?.[k],
        b = grey?.[k]
      if (!xyz(a) || !xyz(b) || (k === 'size' && [...a, ...b].some((x) => x <= 0))) {
        problems.push('补 ' + k)
        continue
      }
      const delta = a.map((v, i) => Math.abs(v - b[i]))
      const diff = k === 'size' ? Math.max(...delta) : Math.hypot(...delta)
      diffMm[k] = +diff.toFixed(4)
      if (diff > t + 1e-9) problems.push(k + ' 超差')
    }
    for (const m of [measured, grey])
      if (xyz(m?.axisStart) && xyz(m?.axisEnd) && m.axisStart.every((v, i) => v === m.axisEnd[i]))
        problems.push('轴长为零')
    if (
      report !== undefined &&
      (report?.schema !== 'landmark_fit_report.v1' ||
        report.all_pass !== true ||
        !list(report.landmarks).length ||
        !report.landmarks.every(
          (p) => p?.pass === true && Number.isFinite(p.distance_px) && p.distance_px >= 0,
        ))
    )
      problems.push('标志点报告未通过或缺点')
    items.push({ model, diffMm, problems })
  }
  const bad = items.filter((x) => x.problems.length)
  return {
    id: 14,
    status: !items.length ? 'missing' : bad.length ? 'blocked' : 'ok',
    summary: items.length + ' 个型号，' + bad.length + ' 个缺证或超差',
    stats: { 已交型号: items.length, 待修正: bad.length },
    items,
    issues: bad.slice(0, 6).map((i) => (i.model || '未标型号') + ' · ' + i.problems.join('、')),
  }
}
function audit(input = {}) {
  return [
    input.shop === undefined ? theme() : shop(input.shop),
    input.models === undefined ? modelInventory() : models(input.models),
  ]
}
module.exports = { audit }
