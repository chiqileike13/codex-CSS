'use strict'
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')
const work = require('node:util').promisify(execFile)
const root = path.resolve(__dirname, '../../../AI_Video_Workflow')
const home = path.join(os.homedir(), 'Documents', 'TK-P1')
const cache = path.join(home, 'previews')
const sign = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
const has = (dir, f) => {
  try {
    return (
      /^[a-f0-9]{64}\.(mp4|jpg)$/.test(f) &&
      fs.lstatSync(path.join(dir, f)).isFile() &&
      fs.statSync(path.join(dir, f)).size > 0
    )
  } catch {
    return false
  }
}
function library(base = root) {
  const db = new DatabaseSync(path.join(base, '五库管理', '创作管理.sqlite3'), { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    const grab = (tab) => {
      const map = new Map()
      for (const table of ['catalog', 'notes'])
        for (const { id, entry } of db
          .prepare('SELECT id,entry FROM ' + table + ' WHERE tab=? ORDER BY id')
          .iterate(tab))
          map.set(id, { ...map.get(id), ...JSON.parse(entry), id })
      return [...map.values()]
    }
    const films = grab('films'),
      assets = grab('assets').length
    const records = db
      .prepare('SELECT entry FROM tests')
      .all()
      .map((x) => JSON.parse(x.entry))
    const shots = films.map((r) => {
      const film = { id: r.id, sec: r.sec }
      if (!Number.isFinite(r.sec) || r.sec <= 0) return { ...film, reason: '缺时长' }
      if (r.sec >= 60) return { ...film, long: true }
      try {
        const folder = fs.realpathSync(path.join(base, '成片库')),
          file = fs.realpathSync(path.resolve(base, r.file))
        if (!file.startsWith(folder + path.sep) || !/\.(mp4|mov|mkv|webm)$/i.test(file))
          throw Error()
        const stat = fs.statSync(file)
        if (!stat.isFile()) throw Error()
        const token = sign(['silent-v1', r.id, r.file, stat.size, stat.mtimeMs]) + '.mp4'
        return { ...film, file, token }
      } catch {
        return { ...film, reason: '源文件待核' }
      }
    })
    return { assets, films: shots, records }
  } finally {
    db.close()
  }
}
async function call(bin, argv) {
  return (
    await work(bin, argv, {
      windowsHide: true,
      encoding: 'utf8',
      timeout: 50000,
      maxBuffer: 4 * 1024 * 1024,
    })
  ).stdout
}
async function render(r, dest = cache) {
  if (!r.file || !r.token || r.long) return 'skip'
  if (has(dest, r.token)) return 'cached'
  fs.mkdirSync(dest, { recursive: true })
  const target = path.join(dest, r.token),
    tmp = target + '.' + process.pid + '.mp4'
  try {
    const args = [
      '-hide_banner',
      '-v',
      'error',
      '-nostdin',
      '-protocol_whitelist',
      'file,pipe',
      '-threads',
      '2',
      '-i',
      r.file,
      '-map',
      '0:v:0',
      '-t',
      '3',
      '-vf',
      'fps=24,scale=432:768:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1',
      '-an',
      '-sn',
      '-dn',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '2',
      '-preset',
      'veryfast',
      '-crf',
      '21',
      '-movflags',
      '+faststart',
      '-n',
      tmp,
    ]
    await call('ffmpeg', args)
    const parsed = JSON.parse(
      await call('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,duration',
        '-of',
        'json',
        tmp,
      ]),
    )
    const v = parsed.streams[0]
    if (
      parsed.streams.length !== 1 ||
      v.codec_type !== 'video' ||
      !(+v.duration > 0) ||
      +v.duration > 3.01 ||
      Math.abs(+v.duration - Math.min(r.sec, 3)) > 0.25
    )
      throw Error('duration')
    fs.renameSync(tmp, target)
    return 'created'
  } catch {
    return 'failed'
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
  }
}
async function prepare() {
  const lib = library(),
    queue = lib.films.slice(),
    stats = { total: queue.length, failed: 0, created: 0, cached: 0, skip: 0 }
  await Promise.all(
    [0, 1].map(async () => {
      while (queue.length) {
        const r = queue.shift()
        stats[await render(r)]++
      }
    }),
  )
  return stats
}
if (require.main === module)
  prepare()
    .then((stats) => {
      console.log(JSON.stringify(stats))
      if (stats.failed) process.exitCode = 1
    })
    .catch(() => {
      console.error('无法准备五库预览')
      process.exitCode = 1
    })
module.exports = { library, prepare, render, has, home, cache, root, sign }
