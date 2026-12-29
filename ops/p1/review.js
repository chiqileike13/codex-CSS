'use strict'
;(() => {
  const q = (s) => document.querySelector(s)
  const cursor = { 6: 0, 11: 0 }
  const labels = { 6: ['看得懂', '需改开头'], 11: ['接触正常', '需改动作'] }
  const key = (t) => 'tk.review.v1.' + t.版本
  const baseline = new WeakMap()
  function apply(data) {
    for (const r of data.rows.filter((t) => labels[t.id])) {
      if (!baseline.has(r))
        baseline.set(r, {
          status: r.status,
          summary: r.summary,
          values: r.items.map((t) => t.人工结论),
        })
      const start = baseline.get(r)
      let seen = 0,
        failed = 0
      r.items.forEach((t, i) => {
        let v = null
        try {
          if (t.版本) v = localStorage.getItem(key(t))
        } catch {}
        t.人工结论 = labels[r.id].includes(v) ? v : start.values[i]
        if (labels[r.id].includes(t.人工结论)) seen++
        if (labels[r.id][1] === t.人工结论) failed++
      })
      r.stats.已核 = seen
      r.stats.需改 = failed
      r.status = start.status
      r.summary = start.summary
      if (seen && r.status !== 'blocked')
        r.status = failed || seen !== r.items.length || r.issues.length ? 'review' : 'ok'
      if (seen) r.summary = '人工已核 ' + seen + ' / ' + r.items.length + '，需改 ' + failed
    }
  }
  function costBox() {
    return (
      '<div class="calc quick"><b>单条成本试算</b>　同一批次、同币种。零返工填 0，页面试算不写库。<div class="grid">' +
      ['制作总额', '返工总额', '合格片数']
        .map(
          (n, i) =>
            '<label>' +
            n +
            '<input type="number" min="0" step="' +
            (i === 2 ? '1' : '.01') +
            '" autocomplete="off"></label>',
        )
        .join('') +
      '<output>待填三项</output></div></div>'
    )
  }
  function section(r, esc) {
    if (r.id === 2) return costBox()
    if (!labels[r.id]) return ''
    const list = r.items.filter((i) => i.版本)
    if (!list.length) return ''
    const intro = r.id === 6
    const n = (cursor[r.id] = Math.min(list.length - 1, cursor[r.id]))
    const t = list[n],
      current = t.人工结论
    const display = intro
      ? '<div class="silent"><div id="screen"><video autoplay muted playsinline loop preload="auto" src="/preview/' +
        esc(t.版本) +
        '.mp4"></video><i id="cover"></i></div><div class="masks"><b>静音看前三秒</b><p>用下方滑块遮住字幕。能说清谁做了什么、发生了什么变化吗？</p><label>遮挡高度<input type="range" id="size" min="0" max="60" value="24"></label><label>遮挡位置<input type="range" id="offset" min="0" max="100" value="94"></label><button id="toggle-play">暂停</button></div></div>'
      : '<div class="phase">' +
        t.frames
          .map(
            (f, i) =>
              '<figure><a target="_blank" rel="noopener" href="/preview/' +
              esc(f.token) +
              '"><img loading="eager" src="/preview/' +
              esc(f.token) +
              '" alt="' +
              ['闭合', '半开', '全开'][i] +
              '"></a><figcaption>' +
              ['闭合', '半开', '全开'][i] +
              ' · ' +
              esc(f.angle) +
              '°　F' +
              esc(f.n) +
              '</figcaption></figure>',
          )
          .join('') +
        '</div>'
    return (
      '<div class="watch"><div class="watchbar"><button id="prev-frame" aria-label="上一条">‹</button><select id="film-list" aria-label="选择审片项目">' +
      list
        .map(
          (x, i) =>
            '<option value="' +
            i +
            '" ' +
            (i === n ? 'selected' : '') +
            '>' +
            (i + 1) +
            ' / ' +
            list.length +
            '　' +
            (intro ? esc(x.成片) : '场景 ' + esc(x.场景)) +
            ' · ' +
            esc(x.人工结论) +
            '</option>',
        )
        .join('') +
      '</select><button id="next-frame" aria-label="下一条">›</button><span>仅本浏览器记录，随明细导出</span></div>' +
      display +
      '<div class="verdict">' +
      [...labels[r.id], '撤回本机标记']
        .map(
          (v, i) =>
            '<button data-mark="' +
            i +
            '" aria-pressed="' +
            (v === current) +
            '">' +
            v +
            '</button>',
        )
        .join('') +
      '<span role="status">' +
      esc(current) +
      '</span></div></div>'
    )
  }
  function bind(data, id, draw) {
    const quick = q('.quick')
    if (quick)
      quick.oninput = () => {
        const fields = [...quick.querySelectorAll('input')],
          [a, b, n] = fields.map((i) => i.valueAsNumber)
        quick.querySelector('output').textContent =
          fields.some((i) => i.value === '' || !i.validity.valid) ||
          ![a, b, n].every(Number.isFinite)
            ? '请填有效数字'
            : !n
              ? '零合格片，暂不计'
              : '单条 ' +
                (Math.round((Math.round(a * 100) + Math.round(b * 100)) / n) / 100).toFixed(2)
      }
    if (!q('.watch')) return
    const list = data.rows.find((r) => r.id === id).items.filter((t) => t.版本)
    const goto = (n) => {
      cursor[id] = (n + list.length) % list.length
      draw()
    }
    q('#prev-frame').onclick = () => goto(cursor[id] - 1)
    q('#next-frame').onclick = () => goto(cursor[id] + 1)
    q('#film-list').onchange = (e) => goto(Number(e.currentTarget.value))
    if (q('#cover')) {
      const mask = () => {
        const h = Number(q('#size').value)
        q('#cover').style.height = h + '%'
        q('#cover').style.top = ((100 - h) * Number(q('#offset').value)) / 100 + '%'
      }
      mask()
      q('#offset').oninput = mask
      q('#size').oninput = mask
      const v = q('.silent video')
      const label = () => {
        q('#toggle-play').textContent = v.paused ? '播放' : '暂停'
      }
      v.onplaying = v.onpause = () => {
        if (v === q('.silent video')) label()
      }
      q('#toggle-play').onclick = () => (v.paused ? v.play() : v.pause())
      label()
    }
    for (const b of document.querySelectorAll('[data-mark]'))
      b.onclick = () => {
        const t = list[cursor[id]],
          value = labels[id][Number(b.dataset.mark)]
        try {
          if (value) localStorage.setItem(key(t), value)
          else localStorage.removeItem(key(t))
        } catch {
          q('.verdict span').textContent = '本机存储不可用，未保存'
          return
        }
        apply(data)
        draw()
      }
  }
  window.p1Review = { section, apply, bind }
})()
