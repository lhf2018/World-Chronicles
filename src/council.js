import { eras, treatyYears, wonders } from './simulation.js'
import { crest, icon } from './icons.js'

const symbols = ['tower', 'garden', 'orrery', 'beacon', 'gem']
const percent = p => Math.floor(100 * p.work / wonders[p.type].cost)

export function overview(sim) {
  const complete = sim.projects.filter(p => p.finished && p.owner >= 0).length
  const current = sim.projects.find(p => !p.finished && p.owner >= 0)
  document.querySelector('#wonder-status').textContent = current
    ? `${wonders[current.type].name} · ${percent(current)}%` : `已落成 ${complete} / ${wonders.length} 座`
  const wars = sim.wars.length
  document.querySelector('#pact-status').textContent =
    `${sim.treaties.length} 同盟 · ${wars} 战争${sim.winter ? ' · 寒冬' : ''}`
  const pulse = document.querySelector('#oracle-pulse')
  if (pulse) {
    pulse.hidden = !sim.oracle
    if (sim.oracle) {
      const civ = sim.civs[sim.oracle.id]
      pulse.style.setProperty('--c', civ.color)
      pulse.querySelector('strong').textContent = civ.name
    }
  }
}

export function projectsAndAllies(sim, c) {
  const ally = sim.ally(c.id), current = sim.building(c.id)
  const built = sim.projects.filter(p => p.owner === c.id && p.finished).length
  const foes = sim.warOf(c.id).length
  return `<div class="affairs">
    <button data-action="wonders">${icon('wonder', 16)}奇观<span>${current ? `${wonders[current.type].name} ${percent(current)}%` : `${built} 座 · 查看`}</span>${icon('arrow', 14)}</button>
    <button data-action="diplomacy">${icon('pact', 16)}外交<span>${ally?.name ?? '议会'}${foes ? ` · ${foes} 战` : ''}</span>${icon('arrow', 14)}</button>
  </div>`
}

function selector(sim, id, view) {
  const c = sim.civs[id]
  return `<label class="chooser" style="--c:${c.color}">
    ${crest(c)}
    <select id="delegate" data-view="${view}" aria-label="选择文明">
      ${sim.civs.map(n => `<option value="${n.id}" ${n.id === id ? 'selected' : ''}>${n.name}</option>`).join('')}
    </select>
    <span>${eras[c.era]}</span></label>`
}

export function gallery(sim, id) {
  const civ = sim.civs[id], production = sim.production(civ)
  const items = wonders.map((design, type) => {
    const project = sim.projects.find(p => p.type === type)
    const owner = project && project.owner >= 0 && sim.civs[project.owner]
    const locked = civ.era < design.era
    const disabled = locked || sim.building(id)
    const eta = Math.ceil(design.cost / production)
    const action = locked ? `${eras[design.era]}解锁` : disabled ? '建造中' : `开工 · ${eta} 年`
    const status = project && (project.finished ? `第 ${project.finished} 年落成` :
      `进度 ${percent(project)}% · 还需约 ${Math.ceil((design.cost - project.work) / sim.production(owner))} 年`)
    return `<div class="option" style="--c:${design.color}">
      <div class="emblem">${icon(symbols[type], 26)}</div>
      <div><h3>${design.name}</h3><span>${design.bonus}</span>
        ${owner ? `<div class="owner" style="color:${owner.color}">${owner.name} · ${status}</div>` :
          project?.finished ? '<div class="owner">遗迹残存，无人掌控</div>' : ''}
      </div>
      ${project ? `<button data-visit="${type}">${icon('home', 16)}定位</button>` :
        `<button data-build="${type}" ${disabled ? 'disabled' : ''}>${action}</button>`}
    </div>`
  }).join('')
  return `${selector(sim, id, 'wonders')}
    <p>每座奇观全球仅一座。建造期间领土扩张减半，战争会拖慢工程。盟友可加速施工。</p>
    ${items}`
}

export function diplomacy(sim, id) {
  const civ = sim.civs[id], partner = sim.ally(id)
  const items = sim.civs.filter(c => c !== civ).map(c => {
    const ally = sim.ally(c.id)
    const trade = sim.routes.some(r => r.includes(c.id) && r.includes(id))
    const war = sim.atWar(id, c.id)
    const status = war ? `交战中 · 已持续 ${sim.year - sim.wars.find(w => w.pair.includes(id) && w.pair.includes(c.id)).since} 年`
      : ally ? `${ally === civ ? '当前盟友' : `已与${ally.name}结盟`} · 剩余 ${sim.treaty(c.id).until - sim.year} 年`
        : trade ? '贸易伙伴' : '尚未通商'
    const buttons = [`<button data-id="${c.id}">${icon('home', 16)}定位</button>`]
    if (war) buttons.push(`<button data-peace="${c.id}">议和</button>`)
    else {
      if (!partner && !ally) buttons.push(`<button data-unite="${c.id}">结盟</button>`)
      if (ally !== civ) buttons.push(`<button data-war="${c.id}" class="danger">宣战</button>`)
    }
    return `<div class="option" style="--c:${c.color}">
      ${crest(c)}<div><h3>${c.name}</h3><span>${status}</span>
      <span>军力 ${sim.strength(c).toFixed(1)} · 声望 ${sim.score(c)}</span></div>
      <div class="option-actions">${buttons.join('')}</div>
    </div>`
  }).join('')
  return `${selector(sim, id, 'diplomacy')}
    <p>同盟 ${treatyYears} 年：科研 +20%、建造 +25%、旱灾互济。宣战会切断商路；红色连线代表战场。军国权重与铁矿强化吞并。</p>
    ${items}`
}
