'use strict'
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const catalog = require('./catalog.cjs')
const folder = path.join(os.homedir(), 'Documents', 'TK-P0')
const inputPath = path.join(folder, '经营补充.json')
const groups = {
  commerce: [1, 3, 4, 6, 15],
  media: [2, 7, 8, 9, 10],
  inbox: [5, 11, 12],
  design: [13, 14],
}
const present = (x) => x != null && x !== ''
const validStatus = ['ok', 'review', 'missing', 'blocked']
function loadInput(file, automatic) {
  if (automatic && !fs.existsSync(file)) return {}
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('输入需为 JSON 对象')
  const allowed = [
    'specPatch',
    'offers',
    'policy',
    'mappings',
    'mediaPatch',
    'trials',
    'clips',
    'shop',
    'models',
  ]
  if (!automatic)
    allowed.push(
      'products',
      'marketRows',
      'skuCatalog',
      'media',
      'collection',
      'receipts',
      'people',
    )
  if (Object.keys(data).some((k) => !allowed.includes(k)))
    throw Error('补充文件含未知字段或不可自动替换的来源')
  for (const [k, v] of Object.entries(data)) {
    if (['policy', 'mediaPatch', 'collection', 'media'].includes(k)) {
      if (!v || Array.isArray(v) || typeof v !== 'object') throw Error('字段格式错误 ' + k)
    } else if (!Array.isArray(v) || v.some((r) => !r || typeof r !== 'object' || Array.isArray(r)))
      throw Error('明细格式错误 ' + k)
  }
  if (automatic) {
    if (data.offers)
      data.offers = data.offers.filter((o) =>
        Object.keys(o).some((k) => !['sku', 'currency'].includes(k) && present(o[k])),
      )
    if (data.mappings)
      data.mappings = data.mappings.filter((m) => present(m.item) || present(m.variant))
    for (const k of ['models', 'shop']) if (!data[k]?.length) delete data[k]
  }
  return data
}
async function run(input = {}, mode = '程序调用', modules = groups) {
  return auditGroups(groups, catalog, input, mode, (name) =>
    modules === groups ? require('./' + name + '.cjs') : modules[name],
  )
}
async function auditGroups(groups, catalog, input, mode, resolveWorker) {
  const rows = [],
    errors = []
  await Promise.all(
    Object.entries(groups).map(async ([name, ids]) => {
      let out = []
      try {
        const worker = resolveWorker(name)
        out = await worker.audit(input, { full: true })
        if (!Array.isArray(out)) throw Error()
      } catch {
        errors.push(name)
        out = []
      }
      for (const id of ids) {
        const match = out.filter((x) => x?.id === id),
          entry = match[0]
        const ok =
          match.length === 1 &&
          validStatus.includes(entry.status) &&
          typeof entry.summary === 'string'
        const result = ok
          ? entry
          : { status: 'missing', summary: '未取得有效结果，请核对数据源和输入格式' }
        rows.push({ items: [], stats: {}, issues: [], ...result, ...catalog[id - 1] })
      }
    }),
  )
  rows.sort((a, b) => a.id - b.id)
  return { at: new Date().toISOString(), mode, errors, rows }
}
function template(rows) {
  return {
    mappings: (rows.find((r) => r.id === 15)?.items || [])
      .filter((r) => r.candidate)
      .map((r) => ({ product: r.product, site: r.site, item: '', variant: '', sku: r.candidate })),
    offers: rows.find((r) => r.id === 3)?.templates || [],
    policy: { confirmed: false, adBasis: '', sampleBasis: '', adTarget: 20, sampleTargetPct: 5 },
    ...require('./media.cjs').template(),
    specPatch: [],
    shop: [],
    models: [],
  }
}
function initialize(rows, dir = folder) {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, '经营补充.json')
  if (fs.existsSync(file)) return false
  fs.writeFileSync(file, JSON.stringify(template(rows), null, 2) + '\n', { flag: 'wx' })
  return true
}
async function main(args) {
  const get = (flag) => {
    const i = args.indexOf(flag)
    if (i < 0) return null
    if (!args[i + 1] || args[i + 1].startsWith('--')) throw Error('参数缺文件名')
    return args[i + 1]
  }
  const file = get('--input'),
    output = get('--output')
  if (args.includes('--init') && file) throw Error('初始化只使用实库')
  const auto = !file,
    loaded = fs.existsSync(file || inputPath)
  const input = loadInput(file || inputPath, auto)
  const report = await run(
    input,
    auto ? (loaded ? '本机数据 + 补充文件' : '本机数据') : '指定文件 + 未覆盖的本机数据',
  )
  if (args.includes('--init')) report.initialized = initialize(report.rows)
  if (output) fs.writeFileSync(output, JSON.stringify(report, null, 2), { flag: 'wx' })
  if (!args.includes('--full'))
    report.rows = report.rows.map(({ id, area, title, stage, status, summary, stats }) => ({
      id,
      area,
      title,
      stage,
      status,
      summary,
      stats,
    }))
  process.stdout.write(JSON.stringify(report, null, args.includes('--full') ? 0 : 2) + '\n')
}
if (require.main === module)
  main(process.argv.slice(2)).catch(() => {
    console.error('P0 检查失败。请核对 JSON、参数、目录权限和输出文件是否已存在。')
    process.exitCode = 1
  })
module.exports = { run, loadInput, initialize, template, auditGroups }
