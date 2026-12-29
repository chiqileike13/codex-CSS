'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const { auditGroups } = require('../p0/run.cjs'),
  catalog = require('./catalog.cjs')
const { home } = require('./previews.cjs')
const groups = {
  market: [1, 4, 5],
  content: [2, 6, 11],
  operations: [3, 9],
  testing: [7, 8, 12],
  store: [10],
}
const source = path.join(home, '经营补充.json')
const resolveWorker = (name) => require('./' + name + '.cjs')
const template = () =>
  Object.assign({}, ...Object.keys(groups).map((name) => resolveWorker(name).template()))
const object = (x) => x && typeof x === 'object' && !Array.isArray(x)
function loadInput(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if (!object(data)) throw Error('JSON 根对象错误')
  const schema = template()
  for (const [key, section] of Object.entries(data)) {
    if (!Object.hasOwn(schema, key) || !object(section)) throw Error('未知模块')
    for (const [k, v] of Object.entries(section)) {
      if (!Object.hasOwn(schema[key], k)) throw Error('未知字段')
      const example = schema[key][k]
      if ((Array.isArray(example) && !Array.isArray(v)) || (object(example) && !object(v)))
        throw Error('明细格式错误')
    }
  }
  return data
}
function initialize(file = source) {
  if (fs.existsSync(file)) return false
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(template(), null, 2) + '\n', { flag: 'wx' })
  return true
}
async function run(input = {}, mode = '程序调用', resolver = resolveWorker) {
  return auditGroups(groups, catalog, input, mode, resolver)
}
async function main(args) {
  const get = (k) => {
    const i = args.indexOf(k)
    if (i < 0) return
    if (!args[i + 1] || args[i + 1].startsWith('--')) throw Error('缺文件名')
    return args[i + 1]
  }
  const file = get('--input'),
    output = get('--output')
  if (args.includes('--init') && file) throw Error('请分开初始化')
  if (args.includes('--init')) initialize()
  const input = file || fs.existsSync(source) ? loadInput(file || source) : {}
  const prep = args.includes('--prepare') ? await require('./content.cjs').build() : null
  const report = await run(
    input,
    file ? '本机数据 + 指定文件' : fs.existsSync(source) ? '本机数据 + 补充文件' : '本机数据',
  )
  if (prep) report.prepared = prep
  if (output) fs.writeFileSync(output, JSON.stringify(report, null, 2), { flag: 'wx' })
  if (!args.includes('--full'))
    report.rows = report.rows.map(({ id, area, title, status, stage, summary, stats }) => ({
      id,
      area,
      title,
      status,
      stage,
      summary,
      stats,
    }))
  process.stdout.write(JSON.stringify(report, null, args.includes('--full') ? 0 : 2) + '\n')
}
if (require.main === module)
  main(process.argv.slice(2)).catch(() => {
    console.error('P1 检查未完成，请核对补充文件、预览工具或输出路径。')
    process.exitCode = 1
  })
module.exports = { run, loadInput, initialize, template }
