'use strict'
const el = (id) => document.getElementById(id)
const isP1 = location.pathname === '/p1.html'
const priority = isP1 ? 'P1' : 'P0'
if (isP1) {
  el('export').insertAdjacentHTML('beforebegin', '<button id="prepare" disabled>更新审片</button>')
  el('prepare').onclick = async () => {
    el('prepare').disabled = true
    el('refresh').disabled = true
    el('time').textContent = '只更新新增和变化的审片文件…'
    try {
      const res = await fetch('/api/update-previews', {
        method: 'POST',
        headers: { 'X-Ops-Action': 'prepare' },
      })
      if (!res.ok) throw Error()
      const v = await res.json()
      await load(true)
      el('time').textContent +=
        ' · ' +
        (v.clips
          ? '生成 ' +
            v.clips.created +
            ' 条，复用 ' +
            v.clips.cached +
            ' 条，失败 ' +
            v.clips.failed +
            ' 条'
          : '成片源缺失') +
        ' · 三帧组 ' +
        (v.scenes ?? '待核')
    } catch {
      el('time').textContent = '审片未更新，请检查 FFmpeg、Python 和本地源文件。'
    } finally {
      el('prepare').disabled = false
      el('refresh').disabled = false
    }
  }
  document.title = 'P1 核查 · TK 经营台'
  el('priority').textContent = 'P1 核查'
  el('switch').href = '/p0.html'
  el('switch').textContent = 'P0 核查'
  document.querySelector('h1').textContent = '经营效果核查'
  document.querySelector('footer').textContent =
    '本机核查 · 审片选择保存在本浏览器。点击检查项查看现有程序、待办和导出明细。批量补录使用“文档 / TK-P1 / 经营补充.json”。请勿公开导出的业务资料。'
}
const names = { all: '全部', blocked: '暂停', review: '待复核', missing: '缺资料', ok: '已通过' }
const cols = {
  id: '商品 ID',
  site: '站点',
  product: '主档',
  candidate: '候选 SKU',
  report: '报告',
  evidence: '依据',
  options: '备选',
  links: '绑定',
  title: '名称',
  model: '型号',
  size: '尺寸',
  material: '材质',
  kit: '套装',
  absent: '缺项',
  ids: '商品 ID',
  salesMonth: '月销',
  sales7: '7 天',
  sales28: '28 天',
  totalSales: '累计',
  sources: '来源',
  conflicts: '冲突',
  incompleteSources: '来源缺项',
  asset: '素材',
  reason: '原因',
  shot: '分镜',
  name: '项目',
  found: '是否发现',
  nodes: '节点',
  meshes: '网格',
  contactReport: '碰撞记录',
  missing: '缺项',
  price: '活动价',
  currency: '币种',
  goods: '货品',
  logistics: '物流',
  commission: '佣金',
  ads: '广告',
  samples: '样品',
  afterSales: '售后',
  status: '状态',
  stage: '程序',
  area: '业务',
  summary: '本批结果',
  next: '下一步',
}
const fmt = (x) =>
  x === true
    ? '是'
    : x === false
      ? '否'
      : x == null
        ? ''
        : typeof x === 'object'
          ? JSON.stringify(x)
          : String(x)
const esc = (v) =>
  fmt(v)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const digits = (x) => String(x).padStart(2, '0')
if (isP1)
  Object.assign(cols, {
    review: '评价编号',
    product: '商品 ID',
    stars: '星级',
    time: '时间',
    source: '来源',
    tags: '主题',
    tests: '实测',
    term: '搜索词',
    metric: '销量口径',
    knownTerms: '已知词',
    leadBand: '主力价带',
    leadSales: '价带销量',
    batches: '批次',
    stop: '停搜建议',
    sku: 'SKU',
    offer: '货号',
    quotedQty: '报价数量',
    listedCNY: '参考价 CNY',
    packBasis: '包装口径',
    outerEvidence: '外箱凭证',
    orderPreview: '订单预估',
    comparisonOnly: '仅供比价',
    missing: '缺项',
  })
let data,
  filter = 'all',
  exportsByIndex = [],
  open = isP1 && /^#([1-9]|1[0-2])$/.test(location.hash) ? Number(location.hash.slice(1)) : 0
function save(name, str, type) {
  const a = document.createElement('a')
  a.download = priority + '-' + name
  a.href = URL.createObjectURL(new Blob([str], { type }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function csv(name, arr) {
  const keys = [...new Set(arr.flatMap(Object.keys))]
  const cell = (x) => {
    let s = fmt(x)
    if (/^[\s]*[=+@-]/.test(s) || /^[\t\r\n]/.test(s) || /^(\d{15,}|0\d+)$/.test(s)) s = "'" + s
    return '"' + s.replaceAll('"', '""') + '"'
  }
  save(
    name + '.csv',
    '\uFEFF' +
      [keys.map((k) => cols[k] || k), ...arr.map((x) => keys.map((k) => x[k]))]
        .map((r) => r.map(cell).join(','))
        .join('\r\n'),
    'text/csv;charset=utf-8',
  )
}
function part(r, label, arr) {
  if (!arr?.length) return ''
  const idx = exportsByIndex.push([digits(r.id) + '-' + label, arr]) - 1
  const rows = arr.slice(0, isP1 ? 300 : 8),
    fields = [...new Set(rows.flatMap(Object.keys))]
  return (
    (isP1 && r.id === 7 && label === '20 条排期'
      ? '<details open><summary>'
      : '<details><summary>') +
    esc(label) +
    ' · ' +
    arr.length +
    ' 条' +
    (arr.length > rows.length ? '（预览前 ' + rows.length + ' 条）' : '') +
    '</summary><div class="scroll"><table><thead><tr>' +
    fields.map((k) => '<th>' + esc(cols[k] || k) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (x) =>
          '<tr>' +
          fields.map((k) => '<td>' + esc(fmt(x[k]).slice(0, isP1 ? 400 : 120)) + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div></details><button data-csv="' +
    idx +
    '">导出' +
    label +
    ' CSV</button>'
  )
}
function show(r) {
  const line = (k, v) => (v ? '<p><strong>' + k + '</strong>' + esc(v) + '</p>' : '')
  const pairs = (o) => Object.entries(o || {}).map(([k, v]) => ({ 字段: k, 数量: v }))
  return (
    '<div class="detail">' +
    line('已有', r.reuse) +
    line('程序', r.action) +
    line('下一步', r.next) +
    line('提示', r.issues?.slice(0, 6).join(' · ')) +
    line('快照', r.snapshot ? new Date(r.snapshot).toLocaleString() : '') +
    '<div>' +
    Object.entries(r.stats || {})
      .map(([k, v]) => '<span class="stat">' + esc(k) + '<b>' + esc(v) + '</b></span>')
      .join('') +
    '</div>' +
    (isP1 ? window.p1Review.section(r, esc) : '') +
    (isP1 ? (r.tables || []).map((t) => part(r, t.name, t.rows)).join('') : '') +
    (!isP1 && r.id === 3 ? calculator(r) + part(r, '历史参考', r.history) : '') +
    (!isP1 && r.id === 6
      ? part(
          r,
          '缺测与冲突',
          r.items.filter((i) => i.incompleteSources?.length || i.conflicts?.length),
        )
      : '') +
    part(r, '跨报告冲突', r.crossReport) +
    part(r, '待补规格', r.pending) +
    part(r, '字段缺口', pairs(r.blocks)) +
    part(r, '待核明细', r.details) +
    part(r, '报价空表', r.templates) +
    part(r, '可比组', r.groups) +
    part(
      r,
      (isP1
        ? {
            1: '低星线索',
            2: '核算批次',
            4: '主力价带',
            5: '报价核对',
            6: '开头审片',
            7: '20 条排期',
            8: '同款成交',
            9: '跟进清单',
            11: '开合审片',
            12: '发布关联',
          }
        : { 1: '规格分组', 6: '全部商品', 7: '分镜关联', 15: 'SKU 候选' })[r.id] || '检查明细',
      isP1 && r.id === 11 ? r.items.map(({ frames, ...row }) => row) : r.items,
    ) +
    '</div>'
  )
}
function draw() {
  if (!data) return
  exportsByIndex = []
  el('counts').innerHTML = Object.entries(names)
    .map(
      ([k, v]) =>
        '<button class="count ' +
        k +
        '" data-filter="' +
        k +
        '" aria-pressed="' +
        (filter === k) +
        '"><span>' +
        v +
        '</span><strong>' +
        data.rows.filter((x) => k === 'all' || k === x.status).length +
        '</strong></button>',
    )
    .join('')
  const q = el('query').value.trim().toLowerCase(),
    stage = el('stage').value
  const rows = data.rows.filter(
    (r) =>
      (!stage || r.stage === stage) &&
      (filter === 'all' || r.status === filter) &&
      [digits(r.id), r.area, r.title, r.reuse, r.summary, r.action, r.next]
        .join(' ')
        .toLowerCase()
        .includes(q),
  )
  el('total').textContent = rows.length + ' 项'
  el('result').innerHTML = !rows.length
    ? '<p class="empty">无匹配项，请切换分类或清空搜索。</p>'
    : '<div class="cols labels"><span>编号</span><span>业务</span><span>卡点</span><span>程序</span><span>本批结果</span><span>状态</span></div>' +
      rows
        .map(
          (r) =>
            '<div class="record"><button class="line cols" data-row="' +
            r.id +
            '" aria-expanded="' +
            (open === r.id) +
            '"><span class="num">' +
            digits(r.id) +
            '</span><span class="area">' +
            esc(r.area) +
            '</span><b>' +
            esc(r.title) +
            '</b><span class="stage">' +
            esc(r.stage) +
            '</span><span class="summary">' +
            esc(r.summary) +
            '</span><span class="state ' +
            r.status +
            '">' +
            names[r.status] +
            '</span><span class="chev">›</span></button>' +
            (open === r.id ? show(r) : '') +
            '</div>',
        )
        .join('')
  if (isP1) window.p1Review.bind(data, open, draw)
}
async function load(force = false) {
  if (isP1) el('prepare').disabled = true
  el('refresh').disabled = true
  el('refresh').textContent = '核查中…'
  if (data) el('time').textContent = '正在重新核查，当前显示上次结果…'
  try {
    const res = await fetch('/api/' + priority.toLowerCase() + (force ? '?refresh=1' : ''), {
      cache: 'no-store',
    })
    if (!res.ok) throw Error()
    const d = await res.json()
    if (d.rows.length !== (isP1 ? 12 : 15)) throw Error()
    if (isP1) window.p1Review.apply(d)
    data = d
    el('time').textContent =
      new Date(data.at).toLocaleString('zh-CN', { hour12: false }) +
      '  ·  ' +
      data.mode +
      (data.errors.length ? '  ·  模块异常 ' + data.errors.join('、') : '')
    draw()
    if (isP1 && open && !force)
      document.querySelector('[data-row="' + open + '"]')?.scrollIntoView()
    el('export').disabled = false
  } catch {
    el('time').textContent =
      '核查失败，请检查经营补充.json 和本地服务。' + (data ? '当前为旧结果。' : '')
    if (!data) el('result').innerHTML = '<p class="empty">暂无结果，请重新核查。</p>'
  } finally {
    if (isP1) el('prepare').disabled = false
    el('refresh').disabled = false
    el('refresh').textContent = '重新核查'
  }
}
el('stage').onchange = draw
el('query').oninput = draw
el('refresh').onclick = () => load(true)
el('export').onclick = () =>
  save('核查明细.json', JSON.stringify(data, null, 2), 'application/json')
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.filter) {
    filter = b.dataset.filter
    draw()
  }
  if (b.dataset.row) {
    open = open === +b.dataset.row ? 0 : +b.dataset.row
    draw()
    document.querySelector('[data-row="' + b.dataset.row + '"]')?.focus({ preventScroll: true })
  }
  if (b.dataset.csv != null) csv(...exportsByIndex[Number(b.dataset.csv)])
})
load()

Object.assign(cols, {
  costCNY: '历史采购价 CNY',
  listBRL: '历史标价 BRL',
  film: '成片',
  specEvidence: '补录依据',
})
function calculator(r) {
  const fields = {
    price: '活动价',
    goods: '货品',
    logistics: '物流',
    commission: '佣金',
    ads: '广告',
    samples: '样品',
    afterSales: '售后',
    other: '其他（可选）',
  }
  return (
    '<div class="calc"><b>单件利润试算 · BRL</b>　仅本页试算，不保存或改价。各项用同一币种，无费用填 0。' +
    '<div class="grid"><label>选择 SKU<select id="trial-sku"><option value="">选择历史 SKU</option>' +
    (r.history || [])
      .map((x, i) => '<option value="' + i + '">' + esc(x.sku) + '</option>')
      .join('') +
    '</select></label><div id="source-price">历史采购价和标价仅供参考</div><label>1 CNY 折合 BRL<input type="number" step="any" min="0" id="fx" placeholder="手填核准汇率"></label><button id="convert" disabled>折算并填货品</button>' +
    Object.entries(fields)
      .map(
        ([key, label]) =>
          '<label>' +
          label +
          '<input min="0" step=".01" type="number" data-cost="' +
          key +
          '" inputmode="decimal"></label>',
      )
      .join('') +
    '</div><output id="margin">请填写卖家优惠后、未扣费的单件价格和六项成本。</output></div>'
  )
}
function trial(e) {
  if (isP1) return
  const box = e.target.closest('.calc')
  if (!box) return
  const selected = el('trial-sku').value,
    row = selected === '' ? null : data.rows[2].history[Number(selected)]
  const rate = el('fx').valueAsNumber
  el('convert').disabled = !(row?.costCNY > 0 && Number.isFinite(rate) && rate > 0)
  el('source-price').textContent = row
    ? '历史采购价 ' + (row.costCNY ?? '未录') + ' CNY · 标价 ' + (row.listBRL ?? '未录') + ' BRL'
    : '历史采购价和标价仅供参考'
  const fields = [...box.querySelectorAll('[data-cost]')]
  if (e.target.id === 'trial-sku') for (const i of fields) i.value = ''
  const goods = box.querySelector('[data-cost="goods"]')
  if (e.target.id === 'fx' && goods.dataset.converted) goods.value = ''
  if (e.target === goods) delete goods.dataset.converted
  if (e.target.id === 'convert' && !el('convert').disabled) {
    goods.value = (rate * row.costCNY).toFixed(2)
    goods.dataset.converted = '1'
  }
  const offer = { sku: row?.sku || '临时测算', currency: 'BRL' }
  for (const i of fields)
    if (i.value !== '' || i.validity.badInput) offer[i.dataset.cost] = i.valueAsNumber
  const result = window.p0Math.profit([offer], []).items[0]
  const out = el('margin')
  out.textContent = result.bad
    ? '待填或核对 ' + result.bad.join('、')
    : (result.profit < 0 ? '单件亏损 ' : result.profit === 0 ? '单件保本 ' : '单件利润 ') +
      Math.abs(result.profit).toFixed(2) +
      ' BRL'
  out.classList.toggle('loss', result.profit < 0)
}
document.addEventListener('input', trial)
document.addEventListener('click', (e) => {
  if (e.target.id === 'convert') trial(e)
})
