'use strict'
const $ = (s) => document.querySelector(s),
  main = $('main'),
  dlg = $('dialog')
const paths = {
  home: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  market: 'M3 3v18h18M7 15l5-6 4 3 5-7M16 5h5v5',
  library: 'M3 6h7l2 2h9v12H3zM5 3h6l2 2h6',
  creators:
    'M15 21v-2a6 5 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4a4 4 0 0 1 0 7m0 4q5 0 5 6',
  profit: 'M4 4h16v16H4zM8 8h8M8 12h1m3 0h1m3 0v4M8 16h1m3 0h1',
  test: 'M8 3h8M10 3v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  stock: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10m-5-17 9 5',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
  next: 'M9 6l6 6-6 6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  external: 'M13 4h7v7m0-7L10 14M9 5H4v15h15v-5',
  refresh:
    'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6m-5 4a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
  bell: 'M4 18q2-3 2-8a6 6 0 0 1 12 0q0 5 2 8zM10 21h4',
  menu: 'M3 6h18M3 12h18M3 18h18',
  film: 'M3 4h18v16H3zM10 9l5 3-5 3z',
  close: 'M6 6l12 12M6 18 18 6',
  status: 'M3 5q9-5 18 0v14q-9 5-18 0zM3 5q9 5 18 0M3 12q9 5 18 0',
  calendar: 'M3 5h18v16H3zM7 3v5m10-5v5M3 11h18',
}
const icon = (i, n = 19) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="' +
  n +
  '" height="' +
  n +
  '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[i] +
  '"/></svg>'
const colors = ['#008e7e', '#477ce9', '#8961d9', '#e3922d', '#697b8b'],
  names = {
    home: '经营总览',
    market: '市场分析',
    library: '五库管理',
    creators: '达人管理',
    profit: '产品与利润',
    test: '发布与测试',
    stock: '店铺与库存',
    status: '数据连接',
  },
  tabs = {
    products: '产品',
    points: '卖点',
    refs: '对标视频',
    shots: '分镜',
    assets: '素材',
    films: '成片',
    versions: '脚本版本',
    tests: '视频测试',
  }
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  )
const fmt = (v) => (v == null ? '—' : v.toLocaleString('en-US')),
  when = (v) =>
    v ? new Date(v).toLocaleString('zh-CN', { hour12: false }) : '—'
const ori = {
  market: 'https://chiqileike13.github.io/codex-TK/',
  library: 'http://127.0.0.1:17369/',
  creators: 'http://127.0.0.1:17836/offline',
}
const link = (u, t, cls = 'btn') =>
  '<a class="' +
  cls +
  '" href="' +
  esc(u) +
  '" target="_blank" rel="noopener noreferrer">' +
  esc(t) +
  icon('external', 15) +
  '</a>'
const button = (k, t, cls = '') =>
  '<button class="' + cls + '" data-go="' + k + '">' + t + '</button>'
const dot = (c) => '<i class="dot" style="color:' + c + '"></i>'
const badge = (i, n) =>
  '<span class="ico" style="color:' +
  colors[n] +
  ';background:' +
  colors[n] +
  '14">' +
  icon(i) +
  '</span>'
const opt = (v, t, on) =>
  '<option value="' +
  esc(v) +
  '" ' +
  (on ? 'selected' : '') +
  '>' +
  esc(t) +
  '</option>'
const table = (hs, rows) =>
  '<div class="table"><table><thead><tr>' +
  hs.map((s) => '<th>' + s + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows
    .map((c) => '<tr>' + c.map((s) => '<td>' + s + '</td>').join('') + '</tr>')
    .join('') +
  '</tbody></table></div>'
const title = (a, b = '') =>
  '<div class="title"><h2>' + a + '</h2>' + b + '</div>'
const empty = (t) => '<div class="empty">' + t + '</div>'
const ext = (k) => link(ori[k], k === 'market' ? '线上目录' : '打开原面板')
const src = (p) =>
  'http://127.0.0.1:17369/media/' +
  p.split('/').map(encodeURIComponent).join('/')
const img = (p) =>
  p ? '<img loading="lazy" alt="" src="' + esc(src(p)) + '">' : ''
let d = {},
  page = 'home',
  sub = '',
  query = '',
  pg = 0,
  loading = false,
  time = '',
  range = 12,
  hide = new Set(),
  items = [],
  timer,
  report = '',
  snapshot = {}
const keys = Object.keys(ori)
dlg.addEventListener('close', () => {
  if (!dlg.open) document.getElementById('modal').replaceChildren()
})
function toast(s) {
  $('#toast').textContent = s
  clearTimeout(timer)
  timer = setTimeout(() => ($('#toast').textContent = ''), 2600)
}
function modal(h) {
  $('#modal').innerHTML =
    '<div class="title"><h2>' +
    h[0] +
    '</h2><button id="close" aria-label="关闭">' +
    icon('close') +
    '</button></div>' +
    h[1]
  if (!dlg.open) dlg.showModal()
  $('#close').onclick = () => dlg.close()
}
function go(k) {
  dlg.close()
  document.body.classList.remove('open')
  if (location.hash === '#' + k) route()
  else location.hash = k
}
function route() {
  ;[page, sub = ''] = location.hash.slice(1).split('/')
  if (!Object.hasOwn(names, page)) page = 'home'
  if (page === 'library' && !Object.hasOwn(tabs, sub) && sub !== 'missing')
    sub = 'products'
  pg = 0
  query = ''
  report = ''
  window.scrollTo(0, 0)
  draw()
}
window.onhashchange = route
$('#menu').innerHTML = icon('menu')
$('#reload').innerHTML = icon('refresh')
$('#tasks').innerHTML = icon('bell', 21)
$('#find').innerHTML =
  icon('search', 16) + '搜索商品、素材、达人<kbd>Ctrl K</kbd>'
const nav = (k, i) =>
  button(
    k,
    icon(k) + names[k] + (i > 3 ? '<em>原型</em>' : ''),
    page === k ? 'active' : '',
  )
function draw() {
  $('nav').innerHTML = Object.keys(names)
    .slice(0, 7)
    .map(
      (k, i) =>
        (i === 1
          ? '<small>业务管理</small>'
          : i === 4
            ? '<small>运营工具</small>'
            : '') + nav(k, i),
    )
    .join('')
  $('nav').insertAdjacentHTML(
    'afterbegin',
    '<button data-p0="true">' +
      icon('status') +
      'P0 核查</button><button data-p1="true">' +
      icon('test') +
      'P1 核查</button>',
  )
  const n = keys.filter((k) => d[k]).length
  $('#status').innerHTML =
    icon('status') +
    '数据连接 ' +
    n +
    '/3 ' +
    dot(n === 3 ? colors[0] : colors[3])
  $('#crumb').innerHTML =
    '<span>工作空间</span>' + icon('next', 14) + '<b>' + names[page] + '</b>'
  let back = keys.includes(page)
    ? ext(page)
    : page === 'home'
      ? '<span class="muted row">' +
        icon('calendar', 16) +
        new Date().toLocaleDateString('zh-CN', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
          weekday: 'short',
        }) +
        '</span>'
      : ''
  main.innerHTML =
    '<div class="heading"><div class="row"><h1>' +
    names[page] +
    '</h1>' +
    (page === 'home'
      ? '<span class="state ' +
        (n < 3 ? 'warn' : '') +
        '">' +
        (loading ? '正在读取' : n === 3 ? '本地数据' : '部分离线') +
        '</span>'
      : !keys.includes(page) && page !== 'status'
        ? '<span class="tag warn">原型 · 模拟数据</span>'
        : '') +
    '</div>' +
    back +
    '</div><div id="body"></div>'
  if (keys.includes(page) && !d[page])
    return ($('#body').innerHTML =
      '<div class="card">' +
      empty(
        loading
          ? '正在读取本地数据…'
          : '数据源未连接，请到「数据连接」检查服务。',
      ) +
      '</div>')
  if (page === 'home') home()
  else if (keys.includes(page)) list()
  else if (page === 'status') connections()
  else proto()
}
async function reload(force = false) {
  if (loading) return
  loading = true
  $('#reload').disabled = true
  draw()
  await Promise.all(
    keys.map(async (k) => {
      try {
        const r = await fetch('/api/' + k + (force ? '?refresh=1' : ''))
        if (!r.ok) throw Error()
        d[k] = await r.json()
        snapshot[k] = new Date(d[k].readAt || Date.now())
      } catch {
        delete d[k]
      }
      if (page === 'home' || page === 'status' || (page === k && !$('#q')))
        draw()
    }),
  )
  loading = false
  time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
  $('#reload').disabled = false
  if (!$('#q') || !query) draw()
}
function metrics() {
  const a = d.market,
    b = d.library,
    c = d.creators
  return (
    '<div class="kpis">' +
    [
      [
        'market',
        '市场商品记录',
        a?.rows.length,
        a ? a.reports.length + ' 份分析报告' : '',
        'market',
      ],
      [
        'library/products',
        '产品档案',
        b?.products.length,
        b ? '已填 SKU ' + b.products.filter((x) => x.sku).length + ' 款' : '',
        'stock',
      ],
      [
        'library/assets',
        '素材总量',
        b?.assets.length,
        b ? '成片 ' + b.films.length + ' 条' : '',
        'film',
      ],
      [
        'creators',
        '达人档案',
        c?.total,
        c ? '待审核 ' + c.stages[0].n + ' 人' : '',
        'creators',
      ],
    ]
      .map(([k, t, v, s, i], n) =>
        button(
          k,
          '<span class="line">' +
            t +
            badge(i, n) +
            '</span><b class="big">' +
            fmt(v) +
            '</b><small>' +
            (s || (loading ? '读取中…' : '未连接')) +
            icon('arrow', 16) +
            '</small>',
          'card metric',
        ),
      )
      .join('') +
    '</div>'
  )
}
function todos() {
  const b = d.library,
    c = d.creators,
    tasks = []
  if (c)
    tasks.push([
      'creators/0',
      '样品申请待审核',
      c.stages[0].n + ' 位达人 · 按商品核对申请',
      'creators',
      3,
    ])
  if (b)
    tasks.push(
      [
        'library/missing',
        '补全产品 SKU',
        b.products.filter((x) => !x.sku).length + ' 份档案缺少 SKU',
        'stock',
        1,
      ],
      [
        'library/tests',
        '核对发布测试',
        b.tests.length + ' 条已保存测试 · 检查版本关联',
        'test',
        2,
      ],
    )
  if (d.market)
    tasks.push([
      'market',
      '查看市场报告',
      d.market.reports.length + ' 份本地报告可打开',
      'market',
      0,
    ])
  return tasks
    .map(([k, t, s, i, n]) =>
      button(
        k,
        badge(i, n) +
          '<span>' +
          t +
          '<small>' +
          s +
          '</small></span>' +
          icon('next', 16),
        'task',
      ),
    )
    .join('')
}
function home() {
  const a = d.market,
    b = d.library
  $('#body').innerHTML =
    metrics() +
    '<div class="split"><section class="card">' +
    title(
      '商品上架趋势',
      '<select aria-label="统计月份" id="range">' +
        [12, 6].map((v) => opt(v, '近 ' + v + ' 个月', range === v)).join('') +
        '</select>',
    ) +
    '<div id="chart"></div></section><section class="card">' +
    title('五库内容分布', button('library', '查看五库 ' + icon('next', 14))) +
    '<div id="ring"></div></section></div><div class="bottom"><section class="card">' +
    title('市场报告', button('market', '全部报告 ' + icon('next', 14))) +
    (a
      ? marketTable(
          [22, 23, 24, 1, 3]
            .map((i) => a.reports.find((r) => r.id === i))
            .filter(Boolean),
        )
      : '') +
    '</section><section class="card">' +
    title('待办与跟进', '<small>按本地快照</small>') +
    todos() +
    '</section></div><small>本次读取 ' +
    (time || '…') +
    '　·　商品记录按报告分别计数，跨报告未去重。' +
    (d.creators ? '　达人快照 ' + when(d.creators.at) : '') +
    '</small>'
  $('#range').onchange = (e) => {
    range = +e.target.value
    chart()
  }
  chart()
  if (b) {
    const list = ['shots', 'refs', 'assets', 'films'],
      sum = list.reduce((x, k) => x + b[k].length, 0)
    let offset = 0
    const ring = list
      .map((k, i) => {
        const n = (b[k].length / (sum || 1)) * 100,
          s =
            '<circle cx="90" cy="90" r="75" pathLength="100" stroke="' +
            colors[i] +
            '" stroke-width="20" fill="none" stroke-dasharray="' +
            Math.max(0, n - 0.55) +
            ' 100" stroke-dashoffset="' +
            -offset +
            '" />'
        offset += n
        return s
      })
      .join('')
    $('#ring').innerHTML =
      '<div class="ring"><svg viewBox="0 0 180 180" style="transform:rotate(-90deg)">' +
      ring +
      '</svg><div><b>' +
      fmt(sum) +
      '</b><small>内容条目</small></div></div><div class="rlist">' +
      list
        .map((k, i) =>
          button(
            'library/' + k,
            dot(colors[i]) + tabs[k] + '<b>' + fmt(b[k].length) + '</b>',
          ),
        )
        .join('') +
      '</div>'
  } else $('#ring').innerHTML = empty(loading ? '读取中…' : '五库未连接')
}
function chart() {
  const a = d.market?.trends,
    box = $('#chart')
  if (!box) return
  if (!a) return (box.innerHTML = empty(loading ? '读取中…' : '市场数据未连接'))
  const sites = ['BR', 'MX', 'US'],
    labels = ['巴西', '墨西哥', '美国'],
    months = [...new Set(Object.values(a).flatMap((o) => Object.keys(o)))]
      .sort()
      .slice(-range),
    n = months.length
  if (!n) return (box.innerHTML = empty('暂无上架日期'))
  const values = sites.map((k) => months.map((m) => a[k]?.[m] || 0)),
    max = Math.max(4, Math.ceil(Math.max(...values.flat()) / 200) * 200)
  const w = Math.max(235, box.clientWidth),
    x = (i) => 36 + ((w - 55) * i) / (n - 1 || 1),
    y = (v) => 184 - (165 * v) / max
  let svg = '',
    defs = ''
  for (let i = 0; i <= 4; i++) {
    const t = (i * max) / 4
    svg +=
      '<path d="M36 ' +
      y(t) +
      'H' +
      (w - 17) +
      '" stroke="#e5eaef" stroke-dasharray="4 4"/><text x="29" y="' +
      (y(t) + 4) +
      '" text-anchor="end">' +
      fmt(t) +
      '</text>'
  }
  months.forEach((m, i) => {
    if (w > 420 || i % 2 === 0 || n === 6)
      svg +=
        '<text x="' +
        x(i) +
        '" y="207" text-anchor="middle">' +
        +m.slice(-2) +
        '月</text>'
  })
  values.forEach((v, j) => {
    if (hide.has(j)) return
    const c = colors[[0, 1, 3][j]]
    defs +=
      '<linearGradient id="g' +
      j +
      '" x2="0" y2="1"><stop stop-color="' +
      c +
      '" stop-opacity=".17"/><stop offset="1" stop-color="' +
      c +
      '" stop-opacity=".005"/></linearGradient>'
    let p = 'M' + x(0) + ' ' + y(v[0])
    for (let i = 1; i < n; i++) {
      const dx = (x(i) - x(i - 1)) * 0.38
      p +=
        ' C' +
        (x(i - 1) + dx) +
        ' ' +
        y(v[i - 1]) +
        ' ' +
        (x(i) - dx) +
        ' ' +
        y(v[i]) +
        ' ' +
        x(i) +
        ' ' +
        y(v[i])
    }
    svg +=
      '<path d="' +
      p +
      'V184H36Z" fill="url(#g' +
      j +
      ')"/><path d="' +
      p +
      '" fill="none" stroke="' +
      c +
      '" stroke-width="2.6"/>' +
      v
        .map(
          (z, i) =>
            '<circle cx="' +
            x(i) +
            '" cy="' +
            y(z) +
            '" r="3.2" fill="white" stroke="' +
            c +
            '" stroke-width="2"/>',
        )
        .join('')
  })
  box.innerHTML =
    '<div class="legend">' +
    sites
      .map(
        (k, i) =>
          '<button data-line="' +
          i +
          '" class="' +
          (hide.has(i) ? 'off' : '') +
          '">' +
          dot(colors[[0, 1, 3][i]]) +
          labels[i] +
          '</button>',
      )
      .join('') +
    '</div><div class="plot"><svg role="img" aria-label="电动工具样本上架月份分布" viewBox="0 0 ' +
    w +
    ' 215" font-size="11" fill="#718394"><defs>' +
    defs +
    '</defs>' +
    svg +
    '</svg><div class="tip" hidden></div></div><small>三站电动工具 · 按样本上架月统计，截止 ' +
    months.at(-1) +
    '</small>'
  const plot = $('.plot'),
    tip = $('.tip')
  plot.onpointermove = (e) => {
    let i = Math.max(
      0,
      Math.min(
        n - 1,
        Math.round(
          ((e.clientX - plot.getBoundingClientRect().left - 36) / (w - 55)) *
            (n - 1),
        ),
      ),
    )
    tip.hidden = false
    tip.style.left = Math.min(w - 125, x(i) + 8) + 'px'
    tip.innerHTML =
      months[i] +
      labels
        .map((l, j) =>
          hide.has(j) ? '' : '<br>' + l + '　' + fmt(values[j][i]),
        )
        .join('')
  }
  plot.onpointerleave = () => (tip.hidden = true)
}

function marketTable(rs) {
  return (
    '<div class="market-table">' +
    table(
      ['报告名称', '站点', '商品记录', '操作'],
      rs.map((r) => [
        '<b class="ellipsis">' + esc(r.title) + '</b>',
        esc(r.group),
        fmt(r.count),
        link('http://127.0.0.1:17861/' + r.id + '.html', '打开', 'more'),
      ]),
    ) +
    '</div>'
  )
}
const by = (rows, k) =>
  rows.filter((x) =>
    k.some((j) =>
      String(x[j] || '')
        .toLowerCase()
        .includes(query.toLowerCase()),
    ),
  )
function list() {
  let a = '',
    intro = '',
    select = ''
  if (page === 'market') {
    a = [
      ['', '分析报告'],
      ['goods', '商品明细'],
    ]
    if (sub === 'goods') {
      select =
        '<select id="choose" aria-label="选择市场报告">' +
        d.market.reports
          .filter((x) => x.count)
          .map((r) => opt(r.id, r.group + ' · ' + r.title, r.id == report))
          .join('') +
        '</select>'
      intro = '各报告独立统计。价格为最低报价，空值显示为 —。'
    } else intro = '打开本机报告快照。查看线上独立草稿请使用线上目录。'
  } else if (page === 'library') {
    a = Object.entries(tabs).concat([['missing', '未填 SKU']])
    if (!sub) sub = 'products'
    intro = '本地只读预览，完整资料和编辑功能保留在原面板。'
  } else {
    a = [
      ['', '全部 ' + d.creators.total],
      ...d.creators.stages.map((s, i) => [String(i), s.label + ' ' + s.n]),
    ]
    intro =
      '巴西站 · 同一达人可处于多个商品阶段，人数不累加。快照 ' +
      when(d.creators.at)
  }
  $('#body').innerHTML =
    '<div class="tabs">' +
    a
      .map(([k, t]) => button(page + '/' + k, t, k === sub ? 'active' : ''))
      .join('') +
    '</div><div class="toolbar">' +
    select +
    '<input id="q" placeholder="输入关键词筛选" aria-label="筛选记录" value="' +
    esc(query) +
    '"><small>' +
    intro +
    '</small></div><div id="results"></div>'
  $('#q').oninput = (e) => {
    query = e.target.value
    pg = 0
    result()
  }
  if ($('#choose')) {
    report = $('#choose').value
    $('#choose').onchange = (e) => {
      report = e.target.value
      pg = 0
      result()
    }
  }
  result()
}
function result() {
  let render,
    rows,
    per = 20
  if (page === 'market' && sub === 'goods') {
    rows = by(
      d.market.rows.filter((r) => r.report == report),
      ['id', 'name', 'category', 'store'],
    )
    render = (t) =>
      table(
        ['商品', '品类', '价格', t[0]?.period || '销量', '上架日期'],
        t.map((r) => [
          '<span class="ellipsis" title="' +
            esc(r.name) +
            '">' +
            esc(r.name) +
            '</span><small>' +
            esc(r.id) +
            '</small>',
          esc(r.category),
          esc(r.currency) + ' ' + fmt(r.price),
          fmt(r.sales),
          esc(r.date || '—'),
        ]),
      )
  } else if (page === 'market') {
    rows = by(d.market.reports, ['title', 'group', 'site'])
    render = marketTable
  } else if (page === 'library') {
    rows = by(
      sub === 'missing'
        ? d.library.products.filter((r) => !r.sku)
        : d.library[sub] || [],
      ['title', 'group', 'sku', 'id', 'note'],
    )
    render = (t) =>
      '<div class="gallery">' +
      t
        .map(
          (r, i) =>
            '<button class="card tile" data-item="' +
            i +
            '">' +
            (img(r.poster) || badge('film', 0)) +
            '<b>' +
            esc(r.title) +
            '</b><small>' +
            esc(r.sku || r.group || r.id || '查看详情') +
            '</small></button>',
        )
        .join('') +
      '</div>'
  } else {
    rows = by(
      d.creators.people.filter(
        (p) => sub === '' || p.stages.includes(d.creators.stages[+sub]?.label),
      ),
      ['name'],
    )
    render = (t) =>
      table(
        ['达人账号', '样品阶段', '粉丝', '跟踪项', '已录前三作品'],
        t.map((p) => [
          '@' + esc(p.name),
          p.stages
            .map((s) => '<span class="tag">' + esc(s) + '</span>')
            .join(' ') || '—',
          fmt(p.fans),
          fmt(p.tracks),
          fmt(p.works),
        ]),
      )
  }
  const pages = Math.max(1, Math.ceil(rows.length / per))
  pg = Math.max(0, Math.min(pg, pages - 1))
  items = rows.slice(pg * per, pg * per + per)
  $('#results').innerHTML =
    '<section class="' +
    (page === 'library' ? '' : 'card') +
    '">' +
    (rows.length
      ? render(items)
      : empty(query ? '没有匹配的记录' : '当前尚无记录')) +
    '<div class="line pager"><small>共 ' +
    fmt(rows.length) +
    ' 条</small><div class="row"><button data-step="-1" ' +
    (!pg ? 'disabled' : '') +
    '>上一页</button>' +
    (pg + 1) +
    ' / ' +
    pages +
    '<button data-step="1" ' +
    (pg === pages - 1 ? 'disabled' : '') +
    '>下一页</button></div></div></section>'
}
function showItem(x) {
  modal([
    esc(x.title),
    '<div class="stack">' +
      (x.file?.toLowerCase().endsWith('.mp4')
        ? '<video src="' +
          esc(src(x.file)) +
          '" controls playsinline preload="metadata"></video>'
        : img(x.poster)) +
      '<p>' +
      esc(
        [x.group, x.sku, x.sec ? x.sec + ' 秒' : '']
          .filter(Boolean)
          .join(' · '),
      ) +
      '</p><p class="muted">' +
      esc(x.note) +
      '</p>' +
      ext('library') +
      '</div>',
  ])
}
function connections() {
  $('#body').innerHTML =
    '<div class="grid">' +
    keys
      .map(
        (k) =>
          '<section class="card stack">' +
          title(
            names[k],
            '<span class="state ' +
              (d[k] ? '' : 'warn') +
              '">' +
              (d[k] ? '已连接' : loading ? '读取中' : '未连接') +
              '</span>',
          ) +
          '<p>' +
          {
            market: 'TK-Market 本地报告与商品文件',
            library: '五库管理 · 本机 17369',
            creators: '达人工作台 · 本机 17836 离线快照',
          }[k] +
          '</p><p class="muted">上次读取 ' +
          when(snapshot[k]) +
          '</p>' +
          ext(k) +
          '</section>',
      )
      .join('') +
    '</div><div class="card stack"><h2>数据范围</h2><p>刷新只读取本地记录，不启动店铺采集。达人消息、凭据及原始订单不进入总览。三项原型仅在页面内演算，离开页面后重置。</p><button class="btn" id="retry">重新读取</button></div>'
  $('#retry').onclick = reload
}
function proto() {
  const map = {
    profit: [
      ['到手价 R$', '货品和物流 R$', '平台与佣金 R$', '单件广告费 R$'],
      [119, 47, 16, 13],
      '单件贡献 R$',
      ([p, c, f, a]) => [
        (p - c - f - a).toFixed(2),
        '贡献率 ' +
          (p ? (((p - c - f - a) / p) * 100).toFixed(1) + '%' : '—') +
          ' · 暂不含退款、样品及内容成本',
      ],
    ],
    test: [
      ['A 版播放', 'A 版成交订单', 'B 版播放', 'B 版成交订单'],
      [10000, 20, 4000, 12],
      '千播订单 · A / B',
      ([p, c, f, a]) => [
        [
          p ? ((1000 * c) / p).toFixed(2) : '—',
          f ? ((1000 * a) / f).toFixed(2) : '—',
        ].join(' / '),
        '同款、同账号、同流量、同归因窗口下比较，零播放不计算。',
      ],
    ],
    stock: [
      ['可售库存', '近 7 天销量', '补货天数', '缓冲天数'],
      [160, 98, 12, 3],
      '可售天数',
      ([p, c, f, a]) => [
        c ? ((7 * p) / c).toFixed(1) : '—',
        c
          ? (7 * p) / c < f + a
            ? '建议核查补货'
            : '可覆盖补货周期'
          : '销量不足，待核查',
      ],
    ],
  }
  const [labels, vals, t, calc] = map[page]
  $('#body').innerHTML =
    '<div class="split"><div class="card stack">' +
    title('试算参数', '<button id="reset">恢复示例</button>') +
    labels
      .map(
        (x, i) =>
          '<label>' +
          x +
          '<input type="number" min="0" step="' +
          (page === 'profit' ? '0.01' : '1') +
          '" required value="' +
          vals[i] +
          '"></label>',
      )
      .join('') +
    '</div><div class="card stack"><h2>' +
    t +
    '</h2><b class="big" id="value"></b><p id="note"></p><small>仅本次演算，不写入业务数据。</small></div></div>'
  function update() {
    let ins = [...main.querySelectorAll('input')]
    const [v, s] = ins.every((i) => i.validity.valid)
      ? calc(ins.map((i) => +i.value))
      : ['—', '请填入有效的非负数值']
    $('#value').textContent = v
    $('#note').textContent = s
  }
  main.querySelectorAll('input').forEach((x) => (x.oninput = update))
  $('#reset').onclick = proto
  update()
}
function search() {
  modal([
    '全局搜索',
    '<input autofocus placeholder="搜索报告、商品、素材或达人" aria-label="搜索" id="global"><div id="hits"></div>',
  ])
  const q = $('#global')
  q.focus()
  q.oninput = () => {
    const term = q.value.trim().toLowerCase(),
      sets = [
        ['market', d.market?.reports],
        ...Object.keys(tabs).map((k) => ['library/' + k, d.library?.[k]]),
        ['creators', d.creators?.people],
        ['market/goods', d.market?.rows],
      ]
    const matches = sets
      .flatMap(([k, rs]) =>
        (rs || [])
          .filter(
            (r) =>
              !term ||
              [r.title, r.name, r.sku, r.id].some((t) =>
                String(t || '')
                  .toLowerCase()
                  .includes(term),
              ),
          )
          .slice(0, term ? 4 : 1)
          .map((x) => ({ k, x })),
      )
      .slice(0, 16)
    $('#hits').innerHTML =
      matches
        .map(
          ({ k, x }, i) =>
            '<button class="hit" data-hit="' +
            i +
            '"><span class="tag">' +
            (tabs[k.split('/')[1]] || names[k.split('/')[0]]) +
            '</span><span class="ellipsis">' +
            esc(x.title || x.name) +
            '</span></button>',
        )
        .join('') || empty('没有找到匹配记录')
    $('#hits').onclick = (e) => {
      const h = e.target.closest('[data-hit]')
      if (!h) return
      const { k, x } = matches[h.dataset.hit]
      if (k.startsWith('library/')) return showItem(x)
      dlg.close()
      history.pushState(null, '', '#' + k)
      route()
      query = x.name || x.title
      if (x.report) report = String(x.report)
      list()
    }
  }
  q.oninput()
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button')
  if (document.body.classList.contains('open') && !e.target.closest('aside')) {
    document.body.classList.remove('open')
    return
  }
  if (!b) return
  const a = b.dataset
  if (a.p0) return location.assign('/p0.html')
  if (a.p1) return location.assign('/p1.html')
  if (a.go) return go(a.go)
  if (a.step) {
    pg += +a.step
    result()
    scrollTo(0, 0)
  }
  if (a.item != null) showItem(items[+a.item])
  if (a.line != null) {
    const i = +a.line
    if (hide.has(i)) hide.delete(i)
    else if (hide.size < 2) hide.add(i)
    else toast('至少保留一个站点')
    chart()
  }
  if (b.id === 'menu') document.body.classList.add('open')
  if (b.id === 'reload') reload(true)
  if (b.id === 'tasks') modal(['待办与跟进', todos() || empty('数据源未连接')])
  if (b.id === 'find') search()
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.body.classList.remove('open')
  if (e.ctrlKey && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    search()
  }
})
window.addEventListener('resize', () => {
  if (page === 'home') chart()
})
if (location.protocol === 'file:') {
  main.innerHTML =
    '<section class="card stack"><h1>TK 经营台</h1><p>请先双击同一文件夹的「打开经营台.cmd」启动本机数据服务。</p><a href="http://127.0.0.1:17860/" class="btn primary">进入本机经营台</a></section>'
} else {
  route()
  reload()
}
