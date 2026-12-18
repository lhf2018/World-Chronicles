import '@fontsource-variable/noto-serif-sc'
import './style.css'
import { Globe } from './globe.js'
import {
  Simulation, eras, policies, policyHints, resources,
  normalizeWeights, policyTotal, weightShare
} from './simulation.js'
import { initialSeed } from './world.js'
import { eraPackList, eraPacks, nationCounts } from './eras.js'
import { icon, crest } from './icons.js'
import { overview, projectsAndAllies, gallery, diplomacy } from './council.js'
import { oracleHtml, oracles } from './fate.js'

const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const number = value => Math.round(value).toLocaleString('en-US')
const dialog = $('dialog')
let globe, sim, selected = null, sort = 0, timer = null, speed = 1, resume = false
let detailTab = 'overview'
const orders = [['声望', 'score'], ['人口', 'population'], ['领土', 'land'], ['军力', 'military'], ['科技', 'science']]
const saveKey = 'world-chronicles:v3'
const biomeNames = {
  ocean: '海洋', snow: '冰川', mountain: '山地', desert: '沙漠',
  sand: '沙滩', forest: '森林', grass: '草原'
}
let dirty = false, saveStatus = '本地自动存档已开启'

function save() {
  if (!sim || !dirty) return
  try {
    localStorage.setItem(saveKey, JSON.stringify(sim.snapshot()))
    dirty = false
    saveStatus = `已自动保存至第 ${sim.year} 年`
  } catch {
    saveStatus = '浏览器无法写入存档，关闭页面会丢失进度'
  }
}
window.addEventListener('pagehide', save)
document.addEventListener('visibilitychange', () => { if (document.hidden) save() })

for (const i of all('[data-icon]')) i.outerHTML = icon(i.dataset.icon)

function reset(seed, saved = null, options = {}) {
  run(false)
  sim = new Simulation(seed, saved, options)
  selected = null
  detailTab = 'overview'
  $('#markers').innerHTML = sim.civs.map(c =>
    `<button data-id="${c.id}" class="marker" style="--c:${c.color}" ${c.capital === undefined ? 'hidden' : ''}>${crest(c)}${c.name}</button>`
  ).join('')
  globe.setWorld(sim, all('.marker'))
  render()
  if (sim.oracle) showOracle()
}

function events(list) {
  return list.map(e => {
    const c = sim.civs[e.id]
    if (!c) return ''
    return `<button data-id="${c.id}" class="event" style="--c:${c.color}">
      <span class="event-icon">${icon(e.icon, 16)}</span>
      <span><time>第 ${Number(e.year)} 年</time><span><strong>${c.name}</strong>${e.text.replaceAll('<', '&lt;')}</span></span>
    </button>`
  }).join('')
}

function metric(c, field) {
  if (field === 'land') return c.land.length
  if (field === 'score') return sim.score(c)
  if (field === 'military') return Math.round(sim.strength(c) * 10)
  return Math.round(c[field])
}

function roster() {
  const [caption, field] = orders[sort]
  const sorted = [...sim.civs].sort((a, b) => metric(b, field) - metric(a, field))
  $('#sort').innerHTML = `${caption} ${icon('down', 14)}`
  $('#sort').title = '切换排行：声望 / 人口 / 领土 / 军力 / 科技'
  $('#nations').innerHTML = sorted.map(c => {
    const badges = [
      sim.warOf(c.id).length ? '战' : '',
      c.golden > sim.year ? '金' : '',
      c.dark > sim.year ? '暗' : '',
      c.unrest > 60 ? '乱' : ''
    ].filter(Boolean).map(b => `<em>${b}</em>`).join('')
    return `<button class="nation" data-id="${c.id}" style="--c:${c.color}">
      ${crest(c)}<span class="row"><span>${c.name}${badges}</span><b>${number(metric(c, field))}</b>
      <span class="track"><i style="width:${100 * metric(c, field) / (metric(sorted[0], field) || 1)}%"></i></span></span>
    </button>`
  }).join('')
}

function cool(label, until, ready) {
  const wait = Math.max(0, until - sim.year)
  return wait ? `${label}冷却 · ${wait} 年` : ready
}

function relationLabel(score) {
  if (score >= 60) return '同盟亲近'
  if (score >= 25) return '友好'
  if (score >= 5) return '和睦'
  if (score > -20) return '中立'
  if (score > -50) return '紧张'
  return '敌对'
}

function weightEditor(c) {
  const locked = sim.year < c.reform
  const wait = Math.max(0, c.reform - sim.year)
  return `
    <h3>发展权重</h3>
    <p class="hint">四点合计 ${policyTotal}。${locked ? `改革冷却中 · ${wait} 年` : '拖动滑条调整国家路线。'}</p>
    <div class="weight-bars" data-weights="${c.id}">
      ${policies.map((p, i) => `
        <label class="weight-row">
          <span>${p}<small>${policyHints[i]}</small></span>
          <input type="range" min="0" max="70" step="5" data-weight="${i}"
            value="${c.weights[i]}" ${locked ? 'disabled' : ''}>
          <b data-weight-val="${i}">${c.weights[i]}</b>
        </label>`).join('')}
      <div class="weight-preview">${policies.map((p, i) =>
        `<i style="flex:${Math.max(c.weights[i], 1)};background:color-mix(in srgb, var(--c) ${40 + i * 15}%, #6a7f9a)" title="${p}"></i>`
      ).join('')}</div>
      ${locked ? '' : `<button class="primary" data-action="apply-weights" type="button">确认改革</button>`}
    </div>`
}

function detailOverview(c) {
  const stocks = Object.keys(resources).map(k => `${resources[k].name} ${sim.stock(c.id, k)}`).join(' · ')
  const metrics = [
    ['人口', number(c.population)], ['领土', `${c.land.length} 格`], ['城市', c.cities.length],
    ['科技', number(c.science)], ['军力', sim.strength(c).toFixed(1)], ['声望', sim.score(c)],
    ['动荡', Math.round(c.unrest)], ['时代', eras[c.era]],
    ['资源', stocks || '无'], ['状态', [
      sim.warOf(c.id).length ? `交战 ${sim.warOf(c.id).length}` : '和平',
      c.golden > sim.year ? '黄金时代' : '',
      c.dark > sim.year ? '黑暗时代' : '',
      sim.winter ? '寒冬' : ''
    ].filter(Boolean).join(' · ') || '安定']
  ]
  return `
    <div class="metrics">${metrics.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('')}</div>
    ${projectsAndAllies(sim, c)}
    ${weightEditor(c)}
    <h3>天神权能</h3>
    <div class="powers">
      <button class="primary" data-action="bless" ${sim.year < c.blessing ? 'disabled' : ''}>${icon('sun', 16)}
        ${cool('丰收', c.blessing, '丰收 · 人口 +15%')}</button>
      <button class="primary" data-action="inspire" ${sim.year < c.inspire ? 'disabled' : ''}>${icon('spark', 16)}
        ${cool('天启', c.inspire, '天启 · 科研 +48')}</button>
      <button class="primary" data-action="calm" ${sim.year < c.calm || !sim.warOf(c.id).length ? 'disabled' : ''}>${icon('pact', 16)}
        ${cool('停战', c.calm, '敕令停战')}</button>
      <label class="fury-target">天罚目标
        <select id="fury-target">${sim.civs.filter(n => n.id !== c.id).map(n =>
          `<option value="${n.id}">${n.name}</option>`).join('')}</select>
      </label>
      <button class="danger" data-action="fury" ${sim.year < c.fury ? 'disabled' : ''}>${icon('storm', 16)}
        ${cool('天罚', c.fury, '降下天罚')}</button>
    </div>`
}

function detailGeo(c) {
  const g = sim.geography(c)
  const biomeList = Object.entries(g.biomes)
    .sort((a, b) => b[1] - a[1])
    .map(([k, n]) => `${biomeNames[k] || k} ${n}`)
    .join(' · ') || '无'
  const cap = g.capital
    ? `${cap.lat.toFixed(1)}°${cap.lat >= 0 ? 'N' : 'S'} · ${Math.abs(cap.lon).toFixed(1)}°${cap.lon >= 0 ? 'E' : 'W'} · ${biomeNames[cap.biome] || cap.biome}`
    : '已灭亡'
  return `
    <div class="metrics">
      <div>首都位置<b>${cap}</b></div>
      <div>海岸线<b>${g.coast} 格</b></div>
      <div>河流沿岸<b>${g.rivers} 格</b></div>
      <div>战略资源<b>铁 ${g.iron} · 金 ${g.gold} · 香料 ${g.spice}</b></div>
    </div>
    <h3>气候与地貌</h3>
    <p>${biomeList}</p>
    <h3>出生核心</h3>
    <p>历史坐标约 ${c.lat.toFixed(0)}°${c.lat >= 0 ? 'N' : 'S'}，${Math.abs(c.lon).toFixed(0)}°${c.lon >= 0 ? 'E' : 'W'}。</p>`
}

function detailDiplo(c) {
  const rows = sim.civs.filter(n => n.id !== c.id).map(n => {
    const score = sim.relation(c.id, n.id)
    return `<div class="diplo-row" style="--c:${n.color}">
      ${crest(n)}<span>${n.name}</span>
      <b>${score}</b><em>${relationLabel(score)}</em>
    </div>`
  }).join('')
  const ally = sim.ally(c.id)
  const wars = sim.warOf(c.id)
  return `
    <p>${ally ? `当前同盟：${ally.name}` : '无正式同盟'} ·
      ${wars.length ? `交战 ${wars.length} 场` : '无进行中战争'} ·
      商路 ${sim.routes.filter(r => r.includes(c.id)).length} 条</p>
    <div class="diplo-list">${rows || '<p>没有其他文明。</p>'}</div>`
}

function detailMilitary(c) {
  const wars = sim.warOf(c.id)
  const foes = wars.map(w => sim.civs[w.pair.find(i => i !== c.id)]?.name).filter(Boolean)
  const front = sim.civs.reduce((n, other) =>
    other.id === c.id ? n : n + sim.borderTiles(c.id, other.id).length, 0)
  return `
    <div class="metrics">
      <div>综合军力<b>${sim.strength(c).toFixed(1)}</b></div>
      <div>常备军指数<b>${c.military.toFixed(1)}</b></div>
      <div>前线长度<b>${front} 格</b></div>
      <div>战果<b>${c.victories} 次破都</b></div>
      <div>军国权重<b>${Math.round(weightShare(c, 3) * 100)}%</b></div>
      <div>铁矿加成<b>${sim.stock(c.id, 'iron')} 座</b></div>
    </div>
    <h3>近期战事</h3>
    <p>${foes.length ? `正与 ${foes.join('、')} 交战。` : '国境安宁，暂无战火。'}</p>`
}

function detailHistory(c) {
  const entries = sim.log.filter(e => e.id === c.id).slice(0, 12)
  if (!entries.length) return '<p>尚无本国编年记载。</p>'
  return `<div class="civ-log">${entries.map(e =>
    `<div><time>第 ${e.year} 年</time><span>${e.text.replaceAll('<', '&lt;')}</span></div>`
  ).join('')}</div>`
}

function details() {
  const c = sim.civs[selected]
  $('#roster').hidden = !!c
  $('#detail').hidden = !c
  if (!c) return
  const tabs = [
    ['overview', '概览'], ['geo', '地理'], ['diplo', '外交'],
    ['military', '军事'], ['history', '历史']
  ]
  const body = {
    overview: detailOverview,
    geo: detailGeo,
    diplo: detailDiplo,
    military: detailMilitary,
    history: detailHistory
  }[detailTab](c)
  $('#detail').style.setProperty('--c', c.color)
  $('#detail').innerHTML = `
    <div class="heading">${crest(c)}<h2>${c.name}</h2><button data-action="back" title="返回">${icon('close')}</button></div>
    <div class="detail-tabs">${tabs.map(([id, label]) =>
      `<button data-tab="${id}" class="${detailTab === id ? 'active' : ''}">${label}</button>`
    ).join('')}</div>
    <div class="detail-body">${body}</div>`
}

function render() {
  const total = fn => sim.civs.reduce((s, c) => s + fn(c), 0)
  const leader = [...sim.civs].sort((a, b) => sim.score(b) - sim.score(a))[0]
  const stats = [
    ['people', '全球人口', number(total(c => Math.round(c.population)))],
    ['sword', '进行中战争', sim.wars.length],
    ['city', '城市总数', total(c => c.cities.length)],
    ['crown', '声望第一', leader.name]
  ]
  $('#stats').innerHTML = stats.map(([key, label, value]) =>
    `<div>${icon(key, 24)}<span>${label}<b>${value}</b></span></div>`).join('')
  $('#year').textContent = sim.year
  document.body.classList.toggle('winter', !!sim.winter)
  document.body.classList.toggle('oracle-pending', !!sim.oracle)
  roster()
  details()
  overview(sim)
  $('#events').innerHTML = events(sim.log.slice(0, 4))
  for (const marker of all('.marker')) {
    const civ = sim.civs[Number(marker.dataset.id)]
    marker.classList.toggle('selected', civ.id === selected)
    marker.classList.toggle('at-war', !!sim.warOf(civ.id).length)
    marker.classList.toggle('golden', civ.golden > sim.year)
  }
}

function select(id) {
  selected = id
  if (id !== null) globe.focus(id)
  $('#roster').classList.remove('open')
  render()
}

function showOracle() {
  if (!sim.oracle) return
  const pack = oracles[sim.oracle.kind]
  resume = false
  run(false)
  modal(pack.title, oracleHtml(sim, sim.oracle))
}

function afterChange(refreshGlobe = true) {
  dirty = true
  save()
  if (refreshGlobe) globe.refresh()
  render()
  if (sim.oracle) showOracle()
}

function tick() {
  if (sim.oracle) {
    run(false)
    showOracle()
    return
  }
  const before = sim.revision
  sim.tick()
  dirty = true
  if (sim.year % 20 === 0 || !timer) save()
  if (sim.revision !== before) globe.refresh()
  if (!$('.panel button:active')) render()
  if (sim.oracle) {
    run(false)
    showOracle()
  }
}

function run(start) {
  clearInterval(timer)
  if (!start) save()
  if (start && sim.oracle) {
    showOracle()
    return
  }
  timer = start ? setInterval(tick, 1000 / speed) : null
  $('#toggle').innerHTML = icon(start ? 'pause' : 'play', 22)
  $('#toggle').setAttribute('aria-label', start ? '暂停' : '播放')
}

function modal(title, html) {
  resume = !!timer
  run(false)
  $('dialog h2').textContent = title
  $('#content').innerHTML = html
  dialog.classList.toggle('wide', !!$('#delegate') || !!$('.oracle-choices') || !!$('.wizard'))
  $('#content').scrollTop = 0
  dialog.showModal()
}

function showCouncil(view, id = selected ?? 0) {
  const isGallery = view === 'wonders'
  const html = isGallery ? gallery(sim, id) : diplomacy(sim, id)
  if (dialog.open && !$('.oracle-choices')) $('#content').innerHTML = html
  else modal(isGallery ? '世界奇观' : '外交议会', html)
}

function visit(project) {
  if (!project || project.owner < 0) return
  select(project.owner)
  globe.zoom = 2.25
  globe.layout()
  globe.lookAtCell(project.site)
}

dialog.onclose = () => {
  if (sim?.oracle) {
    showOracle()
    return
  }
  if (resume) run(true)
}
dialog.onclick = e => {
  if (sim?.oracle) return
  if (e.target === dialog && !dialog.matches(':hover')) dialog.close()
}

const actions = {
  toggle: () => run(!timer),
  step: () => { run(false); tick() },
  sort: () => { sort = (sort + 1) % orders.length; roster() },
  in: () => globe.magnify(1.2),
  out: () => globe.magnify(1 / 1.2),
  home: () => globe.home(),
  night: () => {
    const night = globe.uniforms.night
    night.value = 1 - night.value
    const btn = $('[data-action="night"]')
    btn.setAttribute('aria-pressed', String(!!night.value))
    btn.innerHTML = icon(night.value ? 'sun' : 'moon')
    document.body.classList.toggle('night', !!night.value)
    globe.draw()
  },
  wonders: () => showCouncil('wonders'),
  diplomacy: () => showCouncil('diplomacy'),
  oracle: () => showOracle(),
  close: () => { if (!sim.oracle) dialog.close() },
  back: () => select(null),
  roster: () => {
    if (selected !== null) select(null)
    $('#roster').classList.toggle('open')
  },
  bless: () => { if (sim.bless(sim.civs[selected])) afterChange(false) },
  inspire: () => { if (sim.inspire(sim.civs[selected])) afterChange(false) },
  calm: () => { if (sim.calm(sim.civs[selected])) afterChange(true) },
  fury: () => {
    const target = Number($('#fury-target').value)
    if (sim.fury(sim.civs[selected], target)) afterChange(true)
  },
  history: () => modal('世界编年史', `<div class="archive">${events(sim.log)}</div>`),
  help: () => modal('观测指南', `
    <h3>战争与外交</h3><p>文明会自主宣战、议和、结盟。红色连线是战场，青色是同盟，金色虚线是商路。你可在外交议会直接宣战或议和。</p>
    <h3>动荡与叛乱</h3><p>战争、瘟疫、黑暗时代会抬高动荡；过高时边远城市可能叛离。黄金时代与神谕可以安抚民心。</p>
    <h3>资源与方针</h3><p>地图上的尖锥矿标是铁、金、香料。军国吃铁，建造吃金，科研吃香料。发展路线改为农耕 / 开拓 / 学术 / 军国四维权重，合计 100 点。</p>
    <h3>开局选项</h3><p>新世界可选时代包（古典 / 二战 / 现代）、国家数量、程序化大陆或真实地球轮廓。</p>
    <h3>神谕与权能</h3><p>神谕出现时时间暂停，必须抉择。选中文明后可使用丰收、天启、敕令停战、天罚。按 N 切换昼夜，R 重置视角。</p>`),
  settings: () => {
    save()
    const pack = eraPacks[sim.options.eraPack] ?? eraPacks.modern
    modal('世界设置', `
    <label>文明名称<input type="checkbox" id="labels" ${globe.labels ? 'checked' : ''}></label>
    <label>商路 / 战线<input type="checkbox" id="trade" ${globe.trade ? 'checked' : ''}></label>
    <label>云层（综合 / 地形）<input type="checkbox" id="clouds" ${globe.cloudCover ? 'checked' : ''}></label>
    <label>环境动画<input type="checkbox" id="motion" ${globe.motion ? 'checked' : ''}></label>
    <p>时代包：${pack.name} · 地图：${sim.options.mapType === 'real' ? '真实地球' : '程序化'} ·
      ${sim.civs.length} 国<br>当前世界种子：${sim.seed}<br>${saveStatus}</p>`)
  },
  new: () => {
    const pack = sim?.options?.eraPack ?? 'modern'
    const mapType = sim?.options?.mapType ?? 'procedural'
    const count = sim?.options?.nationCount ?? 6
    modal('创建新世界', `
    <p>选择时代、地图与国家数量，再生成可复现的世界。种子 ${initialSeed} + 现代 + 程序化 六国可回到第 86 年的初始局面。</p>
    <form class="wizard">
      <fieldset>
        <legend>起始时代</legend>
        <div class="chip-row">${eraPackList.map(p => `
          <label class="chip"><input type="radio" name="eraPack" value="${p.id}" ${p.id === pack ? 'checked' : ''}>
            <span>${p.name}<small>${p.blurb}</small></span></label>`).join('')}
        </div>
      </fieldset>
      <fieldset>
        <legend>地图类型</legend>
        <div class="chip-row">
          <label class="chip"><input type="radio" name="mapType" value="procedural" ${mapType === 'procedural' ? 'checked' : ''}>
            <span>程序化大陆<small>种子生成，可复现</small></span></label>
          <label class="chip"><input type="radio" name="mapType" value="real" ${mapType === 'real' ? 'checked' : ''}>
            <span>真实地球<small>简化陆地轮廓</small></span></label>
        </div>
      </fieldset>
      <fieldset>
        <legend>国家数量</legend>
        <div class="chip-row counts">${nationCounts.map(n => `
          <label class="chip"><input type="radio" name="nationCount" value="${n}" ${n === count ? 'checked' : ''}>
            <span>${n}</span></label>`).join('')}
        </div>
      </fieldset>
      <label>世界种子<input id="seed" type="number" min="1" max="999999999" required
        value="${Math.floor(Math.random() * 999999999) + 1}"></label>
      <button class="primary" type="submit">${icon('globe')}生成世界</button>
    </form>`)
  },
  'apply-weights': () => {
    if (selected === null) return
    const root = $('[data-weights]')
    if (!root) return
    const next = policies.map((_, i) => Number(root.querySelector(`[data-weight="${i}"]`).value))
    if (!sim.setWeights(selected, next)) return
    afterChange(false)
  }
}

document.addEventListener('submit', e => {
  e.preventDefault()
  resume = false
  const seed = $('#seed').valueAsNumber
  const form = e.target
  const eraPack = form.eraPack?.value ?? 'modern'
  const mapType = form.mapType?.value ?? 'procedural'
  const nationCount = Number(form.nationCount?.value ?? 6)
  dialog.close()
  reset(seed, null, { eraPack, mapType, nationCount })
  dirty = true
  save()
})
document.addEventListener('input', e => {
  const input = e.target
  if (!input.matches?.('[data-weight]')) return
  const root = input.closest('[data-weights]')
  const idx = Number(input.dataset.weight)
  const current = policies.map((_, i) => Number(root.querySelector(`[data-weight="${i}"]`).value))
  let desired = Math.max(0, Math.min(70, Number(input.value)))
  const otherSum = current.reduce((sum, w, i) => sum + (i === idx ? 0 : w), 0)
  if (otherSum <= 0) desired = policyTotal
  else desired = Math.min(desired, policyTotal)
  const remaining = policyTotal - desired
  const next = current.map((w, i) => {
    if (i === idx) return desired
    return otherSum ? Math.round(w * remaining / otherSum) : 0
  })
  const fixed = normalizeWeights(next)
  // Keep the scrubbed dimension as close as possible after rounding.
  const drift = desired - fixed[idx]
  if (drift && otherSum) {
    const donor = fixed.map((w, i) => [w, i]).filter(([w, i]) => i !== idx && w > 0)
      .sort((a, b) => b[0] - a[0])[0]
    if (donor) {
      fixed[donor[1]] = Math.max(0, fixed[donor[1]] - drift)
      fixed[idx] = desired
    }
  }
  for (let i = 0; i < 4; i++) {
    root.querySelector(`[data-weight="${i}"]`).value = fixed[i]
    root.querySelector(`[data-weight-val="${i}"]`).textContent = fixed[i]
  }
  const preview = root.querySelector('.weight-preview')
  if (preview) {
    preview.innerHTML = policies.map((p, i) =>
      `<i style="flex:${Math.max(fixed[i], 1)};background:color-mix(in srgb, var(--c) ${40 + i * 15}%, #6a7f9a)" title="${p}"></i>`
    ).join('')
  }
})
document.addEventListener('change', e => {
  if (e.target.id === 'delegate') showCouncil(e.target.dataset.view, Number(e.target.value))
  if (e.target.id === 'clouds') { globe.cloudCover = e.target.checked; globe.draw() }
  if (e.target.id === 'motion') { globe.motion = e.target.checked; globe.draw() }
  if (e.target.id === 'labels') { globe.labels = e.target.checked; globe.draw() }
  if (e.target.id === 'trade') { globe.trade = e.target.checked; globe.refresh() }
})
document.addEventListener('click', e => {
  const button = e.target.closest('button')
  if (!button) return
  const { action, id, mode, speed: rate, tab, build, unite, war, peace, visit: destination, oracle: choice } = button.dataset
  if (choice !== undefined) {
    if (!sim.resolveOracle(Number(choice))) return
    resume = false
    dialog.close()
    afterChange(true)
    return
  }
  if (tab) {
    detailTab = tab
    details()
    return
  }
  if (action) actions[action]()
  if (destination !== undefined) {
    dialog.close()
    visit(sim.projects.find(p => p.type === Number(destination)))
  }
  if (build !== undefined || unite !== undefined || war !== undefined || peace !== undefined) {
    const delegate = Number($('#delegate').value)
    let approved = false
    if (build !== undefined) approved = sim.commission(delegate, Number(build))
    else if (unite !== undefined) approved = sim.unite(delegate, Number(unite))
    else if (war !== undefined) approved = sim.declareWar(delegate, Number(war), '宣战')
    else if (peace !== undefined) approved = sim.makePeace(delegate, Number(peace), '停战议和')
    if (!approved) return
    dirty = true
    save()
    globe.refresh()
    dialog.close()
    if (build !== undefined) visit(sim.building(delegate))
    else select(delegate)
  }
  if (id !== undefined) {
    if (dialog.open && !sim.oracle) dialog.close()
    detailTab = 'overview'
    select(Number(id))
  }
  if (rate || mode) {
    for (const b of button.parentElement.querySelectorAll('button')) b.classList.toggle('active', b === button)
    if (rate) {
      speed = Number(rate)
      if (timer) run(true)
    } else {
      globe.mode = mode
      globe.refresh()
    }
  }
})
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (dialog.open || sim?.oracle) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) actions.toggle()
  }
  if (e.code === 'ArrowRight') actions.step()
  if (e.code === 'KeyR') actions.home()
  if (e.code === 'KeyN' && !e.repeat) actions.night()
  if (e.code === 'Escape') select(null)
})

try {
  globe = new Globe($('#world'), select)
  try {
    const raw = localStorage.getItem(saveKey) ||
      localStorage.getItem('world-chronicles:v2') ||
      localStorage.getItem('world-chronicles:v1')
    const saved = JSON.parse(raw || 'null')
    if (saved) reset(Number(saved.seed), saved)
    else reset(initialSeed)
  } catch {
    reset(initialSeed)
    saveStatus = '无法读取存档，已载入初始世界'
  }
  $('#loading').remove()
} catch (error) {
  $('#loading').textContent = '星球加载失败，请使用支持 WebGL 2 的浏览器并开启硬件加速。'
  throw error
}
