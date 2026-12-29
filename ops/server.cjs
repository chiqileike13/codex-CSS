'use strict'
const http = require('node:http'),
  fs = require('node:fs'),
  path = require('node:path')
const crypto = require('node:crypto'),
  os = require('node:os')
const root = path.join(os.homedir(), 'Documents', 'TK-Market')
const host = '127.0.0.1',
  port = 17860
const load = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'))
const str = (v) => (typeof v === 'string' ? v.slice(0, 240) : '')
const num = (v) => (Number.isFinite(v) ? v : null)
const pages = new Map(),
  cache = new Map()
const exists = (p) => fs.existsSync(path.join(root, p))
function market() {
  const entries = load('catalog.json').map(([group, id, title]) => ({
    group,
    id,
    title,
    file: 'source/' + id + '.html',
  }))
  const reports = entries.concat(
    load('reports.json').filter((x) => x.id !== 30),
  )
  const summaries = [],
    rows = [],
    trends = {}
  pages.clear()
  for (const { id, title, group, file, country } of reports) {
    if (
      !Number.isInteger(id) ||
      !file ||
      !file.endsWith('.html') ||
      !exists(file) ||
      !path.resolve(root, file).startsWith(root + path.sep)
    )
      continue
    const site =
      country ||
      { 巴西: 'BR', 美国: 'US', 墨西哥: 'MX', 英国: 'UK' }[
        group.split(' · ').at(-1)
      ] ||
      ''
    const report = { id, title, group, site }
    const jf = file.replace(/html$/, 'json'),
      dir = path.dirname(file)
    if (exists(jf)) {
      let meta
      if ([1, 3, 22, 23, 24].includes(id)) {
        const man = load(path.join(dir, 'manifest.json'))
        meta = man.sites[id] || man.sites[site]
        if (!meta || meta.reportId !== id) throw Error('市场编号不匹配')
        report.version = man.htmlVersion
        report.updated = man.updatedAt
      }
      const stat = fs.statSync(path.join(root, jf))
      const key = [file, stat.mtimeMs, stat.size, meta?.jsonSha256].join(':')
      if (cache.get(id)?.key !== key) {
        const raw = fs.readFileSync(path.join(root, jf))
        if (
          meta &&
          crypto.createHash('sha256').update(raw).digest('hex') !==
            meta.jsonSha256
        )
          throw Error('市场文件待校验')
        const j = JSON.parse(raw),
          months = {},
          monthly = [22, 23, 24].includes(id)
        const items = (j.products || []).map((p) => {
          const m = str(p.listingDate).slice(0, 7)
          if (/^\d{4}-\d\d$/.test(m)) months[m] = (months[m] || 0) + 1
          return {
            report: id,
            id: String(p.id),
            name: str(p.name),
            store: str(p.store),
            category: str(p.categoryL3) || str(p.category),
            site,
            price: num(p.priceMin),
            currency: str(p.currency),
            sales: num(monthly ? p.salesMonth : p.sales28),
            period: monthly ? '月销' : '近 28 天',
            date: str(p.listingDate),
          }
        })
        cache.set(id, { key, items, months })
      }
      const { items, months } = cache.get(id)
      report.count = items.length
      rows.push(...items)
      if ([22, 23, 24].includes(id)) trends[site] = months
    }
    summaries.push(report)
    pages.set(id, {
      file,
      hash: report.version
        ? load(path.join(dir, 'manifest.json')).sites[
            [1, 3].includes(id) ? id : site
          ].htmlSha256
        : null,
    })
  }
  return { reports: summaries, rows, trends }
}
async function local(port, route) {
  const r = await fetch('http://127.0.0.1:' + port + route, {
    signal: AbortSignal.timeout(100000),
    redirect: 'error',
  })
  if (!r.ok) throw Error('offline')
  return r.json()
}
async function library() {
  const { base, state } = await local(17369, '/data')
  const groups = {}
  for (const k of [
    'products',
    'points',
    'refs',
    'assets',
    'shots',
    'films',
    'versions',
    'tests',
  ]) {
    groups[k] = Object.values(base[k] || state[k] || {}).map((r) => {
      const entry = typeof r.entry === 'object' ? r.entry : r
      const patch = state.notes?.find(
        (n) => n.tab === k && n.id === r.id,
      )?.entry
      const x = { ...entry, ...(typeof patch === 'object' ? patch : {}) }
      return {
        id: str(x.id),
        title: str(x.title) || str(x.post) || str(x.name) || str(x.id),
        group: str(x.group) || str(x.kind) || str(x.method) || str(x.scene),
        sku: str(x.sku),
        poster: str(x.poster),
        file: str(x.file),
        note:
          str(x.note) ||
          str(x.evidence) ||
          str(x.usage) ||
          str(x.action) ||
          str(x.role),
        sec: num(x.sec),
      }
    })
  }
  return groups
}
async function creators() {
  const d = await local(17836, '/local-data')
  const stages = ['待审核', '待发货', '已发货', '处理中', '已完成']
  return {
    readAt: Date.now(),
    at: d.at,
    pendingAt: d.pendingAt,
    total: d.people.length,
    stages: stages.map((label) => ({
      label,
      n: d.people.filter((p) => p.stages.includes(label)).length,
    })),
    people: d.people.map((p) => ({
      name: str(p.n),
      stages: p.stages.filter((s) => stages.includes(s)),
      fans: num(p.fans),
      works: Array.isArray(p.topVideos) ? p.topVideos.length : null,
      tracks: Array.isArray(p.tracks) ? p.tracks.length : null,
    })),
  }
}
const latestChecks = new Map()
let preparing
function updatePreviews() {
  if (!preparing) {
    const exec = require('node:util').promisify(
      require('node:child_process').execFile,
    )
    preparing = exec(
      process.execPath,
      ['--no-warnings', path.join(__dirname, 'p1', 'content.cjs'), '--prepare'],
      {
        windowsHide: true,
        timeout: 600000,
        cwd: __dirname,
        encoding: 'utf8',
      },
    )
      .then(({ stdout }) => {
        latestChecks.delete('p1')
        return JSON.parse(stdout)
      })
      .finally(() => {
        preparing = null
      })
  }
  return preparing
}
async function check(priority, force) {
  const latestCheck = latestChecks.get(priority)
  if (!force && latestCheck && Date.now() - latestCheck.time < 90000)
    return latestCheck.data
  const exec = require('node:util').promisify(
    require('node:child_process').execFile,
  )
  const { stdout } = await exec(
    process.execPath,
    ['--no-warnings', path.join(__dirname, priority, 'run.cjs'), '--full'],
    {
      encoding: 'utf8',
      cwd: __dirname,
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
      timeout: 90000,
    },
  )
  const data = JSON.parse(stdout)
  latestChecks.set(priority, { data, time: Date.now() })
  return data
}
const loaders = {
    market,
    library,
    creators,
    p0: (force) => check('p0', force),
    p1: (force) => check('p1', force),
  },
  waiting = {}
let previous
function getData(k, force) {
  if (
    k === 'creators' &&
    !force &&
    previous &&
    Date.now() - previous.readAt < 300000
  )
    return previous
  return (waiting[k] ??= Promise.resolve()
    .then(() => loaders[k](force))
    .then((x) => {
      if (k === 'creators') previous = x
      return x
    })
    .finally(() => delete waiting[k]))
}
const files = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/ui.js': 'ui.js',
  '/ui.css': 'ui.css',
  '/p0.html': 'p0/index.html',
  '/p0.css': 'p0/panel.css',
  '/p0.js': 'p0/panel.js',
  '/p0-finance.js': 'p0/finance.js',
  '/p1.html': 'p0/index.html',
  '/p1.js': 'p1/review.js',
  '/p1.css': 'p1/review.css',
}
function makeServer(report) {
  const p = port + Number(report)
  return http
    .createServer(async (req, res) => {
      const prepare =
        !report &&
        req.method === 'POST' &&
        req.url === '/api/update-previews' &&
        req.headers.origin === 'http://' + host + ':' + p &&
        req.headers['x-ops-action'] === 'prepare' &&
        req.headers['content-length'] === '0' &&
        !req.headers['transfer-encoding']
      const send = (n, body, type = 'application/json') => {
        res.writeHead(n, {
          'Content-Type': type + '; charset=utf-8',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          'Content-Security-Policy': report
            ? "frame-ancestors 'none'; base-uri 'self'; form-action 'none'"
            : "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' http://127.0.0.1:17369; media-src 'self' http://127.0.0.1:17369; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        })
        res.end(body)
      }
      if (
        req.headers.host !== host + ':' + p ||
        (req.method !== 'GET' && !prepare) ||
        (req.headers.origin &&
          req.headers.origin !== 'http://' + host + ':' + p)
      )
        return send(403, '{}')
      const u = req.url.split('?')[0]
      try {
        if (prepare) return send(200, JSON.stringify(await updatePreviews()))
        if (report) {
          const m = /^\/(\d+)\.html$/.exec(
            {
              '/BR.html': '/22.html',
              '/MX.html': '/23.html',
              '/US.html': '/24.html',
              '/index.html': '/26.html',
            }[u] || u,
          )
          if (!m) return send(404, '{}')
          if (!pages.size) market()
          const item = pages.get(+m[1])
          if (!item) return send(404, '{}')
          const buf = fs.readFileSync(path.join(root, item.file))
          if (
            item.hash &&
            crypto.createHash('sha256').update(buf).digest('hex') !== item.hash
          )
            return send(409, '报告版本有变化，请刷新经营台。', 'text/plain')
          return send(200, buf, 'text/html')
        }
        if (u === '/favicon.ico') return send(204, '')
        if (u === '/ping') return send(200, '{"app":"tk-ops"}')
        const clip = /^\/preview\/([a-f0-9]{64}\.(mp4|jpg))$/.exec(u)
        if (clip) {
          const { cache, has } = require('./p1/previews.cjs')
          if (!has(cache, clip[1])) return send(404, '{}')
          const file = path.join(cache, clip[1])
          if (fs.statSync(file).size > 12 * 1024 * 1024) return send(413, '{}')
          return send(
            200,
            fs.readFileSync(file),
            clip[2] === 'mp4' ? 'video/mp4' : 'image/jpeg',
          )
        }
        if (Object.hasOwn(files, u))
          return send(
            200,
            fs.readFileSync(path.join(__dirname, files[u])),
            u.endsWith('js')
              ? 'text/javascript'
              : u.endsWith('css')
                ? 'text/css'
                : 'text/html',
          )
        const k = u.slice(5)
        if (u.startsWith('/api/') && Object.hasOwn(loaders, k)) {
          return send(
            200,
            JSON.stringify(await getData(k, req.url.endsWith('?refresh=1'))),
          )
        }
      } catch {
        return send(503, '{"error":"source unavailable"}')
      }
      send(404, '{}')
    })
    .listen(p, host)
}
makeServer(false)
makeServer(true)
getData('creators', false).catch(() => {})
