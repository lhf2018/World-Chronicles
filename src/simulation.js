import { fromLatLon, initialSeed, makeWorld, random, toLatLon } from './world.js'
import { oracles } from './fate.js'
import { eraPacks, pickNations } from './eras.js'

export const eras = ['石器时代', '青铜时代', '铁器时代', '古典时代', '航海时代', '工业时代', '信息时代']
const thresholds = [0, 85, 210, 390, 630, 940, 1350]
const discoveries = ['掌握了灌溉技术', '学会了冶炼青铜', '发明了铁制农具', '建立了第一座学堂', '绘制了远洋海图', '建成了蒸汽工厂', '接入了全球通信网']
export const policies = ['农耕', '开拓', '学术', '军国']
export const policyHints = [
  '人口增长、抗灾与粮产上限',
  '扩张速度、殖民与边境推进',
  '科研、文化同化与奇观效率',
  '军力、战争吞并与动员'
]
export const policyTotal = 100
export const reformCooldown = 15

export function defaultWeights(bias = 0) {
  const base = [25, 25, 25, 25]
  base[bias % 4] += 10
  base[(bias + 2) % 4] -= 10
  return normalizeWeights(base)
}

export function normalizeWeights(weights) {
  const raw = weights.map(w => Math.max(0, Math.round(Number(w) || 0)))
  let sum = raw.reduce((a, b) => a + b, 0)
  if (sum <= 0) return [25, 25, 25, 25]
  if (sum === policyTotal) return raw
  // Largest-remainder so UI edits always land on a clean 100.
  const scaled = raw.map(w => (w * policyTotal) / sum)
  const floors = scaled.map(Math.floor)
  let left = policyTotal - floors.reduce((a, b) => a + b, 0)
  const order = scaled.map((v, i) => [v - floors[i], i]).sort((a, b) => b[0] - a[0])
  for (let i = 0; i < left; i++) floors[order[i % order.length][1]]++
  return floors
}

export function weightShare(civ, i) {
  const w = civ.weights ?? defaultWeights(civ.id ?? 0)
  return (w[i] ?? 0) / policyTotal
}

/** @deprecated kept for older UI references; dominant weight label */
export function dominantPolicy(civ) {
  const w = civ.weights ?? defaultWeights(0)
  return w.indexOf(Math.max(...w))
}

// Legacy export used by older snapshots / docs.
export const nations = eraPacks.modern.nations.map(n => [n.name, n.color, n.lat, n.lon])
export const wonders = [
  { name: '日冕金塔', era: 0, cost: 30, bonus: '人口上限提高 25%', color: '#ffbf54' },
  { name: '云上花园', era: 1, cost: 50, bonus: '免受旱灾，人口增速提高 30%', color: '#72e5ad' },
  { name: '星轨天文台', era: 2, cost: 80, bonus: '每年科研产出提高 35%', color: '#bda1ff' },
  { name: '长明灯塔', era: 3, cost: 110, bonus: '扩张加快 50%，提前跨海拓殖', color: '#6edfff' },
  { name: '曙光晶塔', era: 5, cost: 150, bonus: '本国及盟友的科研产出提高 40%', color: '#f693be' }
]
export const treatyYears = 100
export const resources = {
  iron: { name: '铁矿', color: '#c0c6d4' },
  gold: { name: '金矿', color: '#ffd45c' },
  spice: { name: '香料', color: '#ff8f5c' }
}

export class Simulation {
  constructor(seed = initialSeed, saved = null, options = {}) {
    this.seed = seed
    this.options = saved?.options ?? {
      eraPack: options.eraPack ?? 'modern',
      nationCount: options.nationCount ?? 6,
      mapType: options.mapType ?? 'procedural'
    }
    const pack = eraPacks[this.options.eraPack] ?? eraPacks.modern
    this.pack = pack
    this.rng = random(seed + 17)
    this.cells = makeWorld(seed, this.options.mapType)
    this.revision = 0
    this.treaties = saved?.treaties ?? []
    this.projects = saved?.projects ?? []
    this.wars = saved?.wars ?? []
    this.winter = saved?.winter ?? 0
    this.oracle = saved?.oracle ?? null
    this.oracleCool = saved?.oracleCool ?? saved?.oracleCooldown ?? 0
    if (saved) {
      this.year = saved.year
      this.log = saved.log
      this.routes = saved.routes
      this.rng = random(saved.rng)
      this.civs = saved.civs.map((c, id) => this.hydrate(c, id))
      return
    }
    this.year = 1
    this.log = []
    this.routes = []
    this.civs = []
    const roster = pickNations(pack, this.options.nationCount)
    const viable = this.cells.filter(c => c.land && !c.peak && !c.coast && c.biome !== 'snow')
    const soft = this.cells.filter(c => c.land && !c.peak && c.biome !== 'snow')
    for (const nation of roster) {
      const id = this.civs.length
      const target = fromLatLon(nation.lat, nation.lon)
      const score = c => c.p.distanceTo(target) + this.civs.reduce((cost, b) =>
        cost + 4 * Math.max(0, .52 - c.p.distanceTo(this.cells[b.capital].p)), 0)
      const pool = viable.filter(c => c.owner < 0)
      const fallback = soft.filter(c => c.owner < 0)
      const candidates = pool.length ? pool : fallback
      const capital = candidates.reduce((a, b) => score(a) < score(b) ? a : b)
      const civ = this.hydrate({
        name: nation.name, color: nation.color, lat: nation.lat, lon: nation.lon,
        capital: capital.id, cities: [capital.id], land: [], frontier: [],
        population: pack.startPop + this.rng() * pack.startPop * .35,
        science: pack.startScience, era: pack.startEra,
        weights: defaultWeights(id),
        blessing: 0, expansion: 0, discovered: pack.startEra - 1
      }, id)
      this.civs.push(civ)
      this.claim(civ, capital)
      this.event(civ, 'flag', '建立了第一座城邦')
    }
    const expandRounds = Math.max(8, 22 - this.civs.length)
    for (const civ of this.civs) {
      for (let i = 0; i < expandRounds; i++) this.expand(civ)
    }
    const bootClassic = seed === initialSeed && this.options.eraPack === 'modern' &&
      this.options.mapType === 'procedural' && this.civs.length === 6
    if (bootClassic) {
      this.booting = true
      while (this.year < 86) this.tick()
      this.booting = false
      this.oracle = null
    }
  }

  hydrate(raw, id) {
    const fallback = this.pack?.nations?.[id] ?? eraPacks.modern.nations[id] ??
      { name: `文明 ${id + 1}`, color: '#8aa4c8', lat: 0, lon: 0 }
    const name = raw.name ?? fallback.name
    const color = raw.color ?? fallback.color
    for (const i of raw.land ?? []) this.cells[i].owner = id
    const land = raw.land ?? []
    let weights = raw.weights
    if (!weights && raw.policy !== undefined) weights = defaultWeights(raw.policy)
    if (!weights) weights = defaultWeights(id)
    weights = normalizeWeights(weights)
    return {
      id, name, color,
      lat: raw.lat ?? fallback.lat,
      lon: raw.lon ?? fallback.lon,
      capital: raw.capital,
      cities: [...raw.cities],
      land: [...land],
      frontier: new Set(raw.frontier ?? []),
      fertility: land.reduce((sum, i) => sum + this.cells[i].fertility, 0),
      population: raw.population,
      science: raw.science ?? 0,
      era: raw.era ?? 0,
      weights,
      policy: dominantPolicy({ weights, id }),
      reform: raw.reform ?? 0,
      blessing: raw.blessing ?? 0,
      inspire: raw.inspire ?? 0,
      fury: raw.fury ?? 0,
      calm: raw.calm ?? 0,
      expansion: raw.expansion ?? 0,
      discovered: raw.discovered ?? -1,
      unrest: raw.unrest ?? 0,
      golden: raw.golden ?? 0,
      dark: raw.dark ?? 0,
      military: raw.military ?? 0,
      prestige: raw.prestige ?? 0,
      victories: raw.victories ?? 0,
      shield: raw.shield ?? 0,
      garden: raw.garden ?? 0
    }
  }

  snapshot() {
    const { seed, year, routes, log, treaties, projects, wars, winter, oracle, oracleCool, options } = this
    const civs = this.civs.map(c => ({ ...c, frontier: [...c.frontier] }))
    return {
      version: 3, seed, year, routes, log, civs, options,
      rng: this.rng.state(), treaties, projects, wars, winter, oracle, oracleCool
    }
  }

  setWeights(id, next) {
    const civ = this.civs[id]
    if (!civ || this.year < civ.reform) return false
    civ.weights = normalizeWeights(next)
    civ.policy = dominantPolicy(civ)
    civ.reform = this.year + reformCooldown
    this.event(civ, 'flag', '调整国家发展权重')
    return true
  }

  relation(a, b) {
    if (a === b) return 100
    if (this.atWar(a, b)) return -75
    if (this.treaty(a)?.pair.includes(b)) return 80
    let score = 0
    if (this.routes.some(r => r.includes(a) && r.includes(b))) score += 28
    const borders = this.borderTiles(a, b).length + this.borderTiles(b, a).length
    score -= Math.min(25, borders * .35)
    score += Math.min(15, (this.civs[a].era + this.civs[b].era) * .8)
    return Math.max(-100, Math.min(100, Math.round(score)))
  }

  geography(civ) {
    const biomes = {}
    let coast = 0, rivers = 0
    for (const id of civ.land) {
      const c = this.cells[id]
      biomes[c.biome] = (biomes[c.biome] || 0) + 1
      if (c.coast) coast++
      if (c.downstream !== undefined) rivers++
    }
    const capital = civ.capital !== undefined ? this.cells[civ.capital] : null
    const pos = capital ? toLatLon(capital.p) : { lat: civ.lat, lon: civ.lon }
    return {
      capital: capital ? { lat: pos.lat, lon: pos.lon, biome: capital.biome } : null,
      biomes, coast, rivers,
      iron: this.stock(civ.id, 'iron'),
      gold: this.stock(civ.id, 'gold'),
      spice: this.stock(civ.id, 'spice'),
      land: civ.land.length
    }
  }

  autoWeights(civ) {
    if (this.year < civ.reform || this.year % 35 !== civ.id % 35) return
    const w = [...civ.weights]
    const wars = this.warOf(civ.id).length
    if (wars) { w[3] += 6; w[1] += 2; w[0] -= 4; w[2] -= 4 }
    else if (civ.unrest > 55) { w[0] += 5; w[3] -= 3; w[1] -= 2 }
    else if (civ.era < eras.length - 1 && civ.science < thresholds[civ.era + 1] * .7) {
      w[2] += 5; w[3] -= 2; w[1] -= 3
    } else if (civ.frontier.size > 12) { w[1] += 5; w[2] -= 3; w[0] -= 2 }
    else if (this.pack?.id === 'ww2') { w[3] += 3; w[0] -= 3 }
    civ.weights = normalizeWeights(w)
    civ.policy = dominantPolicy(civ)
  }

  stock(id, kind) {
    return this.civs[id].land.filter(i => this.cells[i].resource === kind).length
  }

  atWar(a, b) {
    return this.wars.some(w => w.pair.includes(a) && w.pair.includes(b))
  }

  warOf(id) {
    return this.wars.filter(w => w.pair.includes(id))
  }

  treaty(id) {
    return this.treaties.find(t => t.pair.includes(id))
  }

  ally(id) {
    const partner = this.treaty(id)?.pair.find(i => i !== id)
    return this.civs[partner]
  }

  strength(civ) {
    const iron = this.stock(civ.id, 'iron')
    const war = this.warOf(civ.id).length
    const military = weightShare(civ, 3)
    return (Math.sqrt(civ.population / 900) + civ.military * .08 + civ.era * 1.1 + iron * .55) *
      (1 + .45 * military) *
      (civ.golden > this.year ? 1.2 : 1) *
      (civ.dark > this.year ? .72 : 1) *
      (1 + Math.min(.35, war * .08)) *
      (this.pack?.warBias ?? 1)
  }

  culture(civ) {
    return civ.cities.length * 4 + civ.science * .04 + this.stock(civ.id, 'spice') * 3 +
      (civ.golden > this.year ? 12 : 0) + civ.prestige * .05 + weightShare(civ, 2) * 8
  }

  score(civ) {
    return Math.round(civ.prestige + civ.era * 80 + civ.cities.length * 14 + civ.land.length * .12 +
      civ.science * .04 + this.projects.filter(p => p.owner === civ.id && p.finished).length * 110 +
      civ.victories * 28 - civ.unrest * .35)
  }

  beginAge(civ, kind, years, text) {
    civ[kind] = this.year + years
    if (kind === 'golden') civ.unrest = Math.max(0, civ.unrest - 25)
    if (kind === 'dark') civ.unrest += 18
    this.event(civ, kind === 'golden' ? 'sun' : 'moon', text)
  }

  unite(i, j) {
    if (!this.civs[i] || !this.civs[j] || i === j || this.treaty(i) || this.treaty(j)) return false
    if (this.atWar(i, j)) return false
    const pair = [Math.min(i, j), Math.max(i, j)]
    if (!this.routes.some(([a, b]) => a === pair[0] && b === pair[1])) this.routes.push(pair)
    this.treaties.push({ pair, until: this.year + treatyYears })
    this.event(this.civs[i], 'pact', `与${this.civs[j].name}结为同盟`)
    this.revision++
    return true
  }

  breakTreaty(t, reason) {
    const [a, b] = t.pair
    this.treaties = this.treaties.filter(x => x !== t)
    this.event(this.civs[a], 'pact', reason.replace('盟约', `与${this.civs[b].name}的盟约`))
    this.revision++
  }

  bestPartner(id) {
    const ranked = this.routes.filter(r => r.includes(id))
      .map(r => this.civs[r.find(i => i !== id)])
      .filter(c => c && !this.treaty(c.id) && !this.atWar(id, c.id))
      .sort((a, b) => this.score(b) - this.score(a))
    return ranked[0]
  }

  weakestNeighbor(id) {
    const borders = new Map()
    for (const tile of this.civs[id].land) {
      for (const n of this.cells[tile].near) {
        const o = this.cells[n].owner
        if (o >= 0 && o !== id && !this.treaty(id)?.pair.includes(o)) {
          borders.set(o, (borders.get(o) || 0) + 1)
        }
      }
    }
    return [...borders.keys()].map(i => this.civs[i])
      .sort((a, b) => this.strength(a) - this.strength(b) || borders.get(b.id) - borders.get(a.id))[0]
  }

  declareWar(i, j, reason = '宣战') {
    if (i === j || this.atWar(i, j) || this.treaty(i)?.pair.includes(j)) return false
    const pair = [Math.min(i, j), Math.max(i, j)]
    this.wars.push({ pair, since: this.year, heat: 1 })
    this.routes = this.routes.filter(([a, b]) => !(a === pair[0] && b === pair[1]))
    this.civs[i].unrest += 8
    this.civs[j].unrest += 10
    this.event(this.civs[i], 'sword', `向${this.civs[j].name}${reason}`)
    this.revision++
    return true
  }

  makePeace(i, j, reason = '停战议和') {
    const before = this.wars.length
    this.wars = this.wars.filter(w => !(w.pair.includes(i) && w.pair.includes(j)))
    if (this.wars.length === before) return false
    this.civs[i].unrest = Math.max(0, this.civs[i].unrest - 12)
    this.civs[j].unrest = Math.max(0, this.civs[j].unrest - 12)
    this.event(this.civs[i], 'pact', `与${this.civs[j].name}${reason}`)
    this.revision++
    return true
  }

  diplomacy() {
    this.treaties = this.treaties.filter(t => {
      if (t.until > this.year) return true
      this.event(this.civs[t.pair[0]], 'pact', `与${this.civs[t.pair[1]].name}盟约期满`)
      this.revision++
      return false
    })
    if (this.year % 75 === 0) {
      const candidates = this.routes.filter(pair => pair.every(id => !this.treaty(id)) && !this.atWar(...pair))
      if (candidates.length) this.unite(...candidates[(this.seed + this.year) % candidates.length])
    }
    // Ambitious powers pick fights with weaker border neighbors.
    if (this.year % 38 === 0) {
      for (const civ of [...this.civs].sort((a, b) => this.strength(b) - this.strength(a))) {
        if (this.warOf(civ.id).length >= 2) continue
        const foe = this.weakestNeighbor(civ.id)
        if (!foe || this.atWar(civ.id, foe.id)) continue
        const aggression = .35 + weightShare(civ, 3) * .45 + ((this.pack?.warBias ?? 1) - 1) * .25
        if (this.strength(civ) > this.strength(foe) * 1.18 && this.rng() < aggression) {
          this.declareWar(civ.id, foe.id, '发动征服战争')
          break
        }
      }
    }
    if (this.year % 45 === 0) {
      for (const w of [...this.wars]) {
        const [a, b] = w.pair.map(i => this.civs[i])
        if (w.heat < 3 && this.year - w.since > 55 && this.rng() < .4) {
          this.makePeace(a.id, b.id, '双方精疲力尽，停战议和')
        }
      }
    }
  }

  building(id) {
    return this.projects.find(p => p.owner === id && !p.finished)
  }

  owns(id, type) {
    return this.projects.some(p => p.owner === id && p.type === type && p.finished && p.owner >= 0)
  }

  production(civ) {
    const gold = this.stock(civ.id, 'gold')
    return (1 + .09 * civ.cities.length + Math.min(1, civ.population / 90000) + gold * .08) *
      (this.treaty(civ.id) ? 1.25 : 1) *
      (civ.golden > this.year ? 1.2 : 1) *
      (this.winter ? .85 : 1) *
      (1 + weightShare(civ, 2) * .2)
  }

  commission(id, type) {
    const civ = this.civs[id], design = wonders[type]
    if (!civ || !design || civ.era < design.era || this.building(id) ||
      this.projects.some(p => p.type === type)) return false
    const sites = [...civ.cities, ...this.projects.map(p => p.site)]
    const space = i => Math.min(...sites.map(j => this.cells[i].p.distanceToSquared(this.cells[j].p)))
    let site = civ.capital, best = -1
    for (const i of civ.land) {
      const score = space(i) * (this.cells[i].peak ? .4 : 1)
      if (score > best) { best = score; site = i }
    }
    this.projects.push({ owner: id, type, site, work: 0, finished: null })
    this.event(civ, 'wonder', `开工建造${design.name}`)
    this.revision++
    return true
  }

  construction() {
    if (this.year % 120 === 0) {
      const candidates = this.civs.filter(c => !this.building(c.id))
        .sort((a, b) => this.production(b) - this.production(a))
      for (const c of candidates) {
        if (wonders.some((_, type) => this.commission(c.id, type))) break
      }
    }
    for (const p of this.projects) {
      if (p.finished || p.owner < 0) continue
      const civ = this.civs[p.owner], design = wonders[p.type]
      const phase = Math.floor(6 * p.work / design.cost)
      p.work = Math.min(design.cost, p.work + this.production(civ) * (this.warOf(civ.id).length ? .7 : 1))
      if (Math.floor(6 * p.work / design.cost) !== phase) this.revision++
      if (p.work === design.cost) {
        p.finished = this.year
        civ.prestige += 40
        this.event(civ, 'wonder', `落成世界奇观「${design.name}」`)
        if (this.rng() < .45) this.beginAge(civ, 'golden', 40, '奇观落成，黄金时代降临')
      }
    }
  }

  event(civ, icon, text) {
    this.log.unshift({ year: this.year, id: civ.id, icon, text })
    if (this.log.length > 300) this.log.pop()
  }

  rebuildFrontier(civ) {
    civ.frontier = new Set()
    for (const id of civ.land) {
      for (const n of this.cells[id].near) {
        if (this.cells[n].land && this.cells[n].owner === -1) civ.frontier.add(n)
      }
    }
  }

  claim(civ, cell) {
    cell.owner = civ.id
    civ.land.push(cell.id)
    civ.fertility += cell.fertility
    for (const b of this.civs) b.frontier.delete(cell.id)
    for (const i of cell.near) {
      const nb = this.cells[i]
      if (nb.land && nb.owner === -1) civ.frontier.add(i)
    }
    this.revision++
  }

  release(civ, cellId) {
    const cell = this.cells[cellId]
    const index = civ.land.indexOf(cellId)
    if (index < 0) return
    civ.land.splice(index, 1)
    civ.fertility -= cell.fertility
    cell.owner = -1
    civ.cities = civ.cities.filter(id => id !== cellId)
    if (civ.capital === cellId) civ.capital = civ.cities[0] ?? civ.land[0]
    if (!civ.land.length) {
      civ.capital = undefined
      civ.cities = []
      civ.frontier = new Set()
      civ.fertility = 0
    }
    this.projects = this.projects.filter(p => {
      if (p.site !== cellId) return true
      if (p.finished) {
        p.owner = -1
        return true
      }
      return false
    })
    this.revision++
  }

  seize(attacker, defender, cellId) {
    const wasCity = defender.cities.includes(cellId)
    const wasCapital = defender.capital === cellId
    this.release(defender, cellId)
    this.claim(attacker, this.cells[cellId])
    if (wasCity) {
      attacker.cities.push(cellId)
      this.event(attacker, 'sword', `攻占了${defender.name}的城市`)
    }
    if (wasCapital) {
      defender.capital = defender.cities[0] ?? defender.land[0]
      defender.unrest += 30
      attacker.victories++
      attacker.prestige += 18
      this.beginAge(defender, 'dark', 28, '首都陷落，陷入黑暗时代')
      if (defender.capital !== undefined) this.event(defender, 'flag', '迁都重整残局')
    }
    for (const p of this.projects) {
      if (p.site === cellId) p.owner = attacker.id
    }
    this.rebuildFrontier(defender)
  }

  expand(civ) {
    if (civ.capital === undefined) return
    let best, high = -Infinity
    for (const i of civ.frontier) {
      const c = this.cells[i]
      const adjacent = c.near.filter(j => this.cells[j].owner === civ.id).length
      const bounty = c.resource === 'iron' ? .5 : c.resource === 'gold' ? .4 : c.resource === 'spice' ? .35 : 0
      const score = adjacent * .43 + c.fertility * .35 + bounty + this.rng() * .72 -
        c.p.distanceTo(this.cells[civ.capital].p) * .8
      if (score > high) {
        high = score
        best = c
      }
    }
    if (!best && (civ.era >= 4 || this.owns(civ.id, 3))) {
      for (const c of this.cells) {
        if (c.coast && c.land && c.owner === -1) {
          const score = this.rng() * .25 - c.p.distanceTo(this.cells[civ.capital].p)
          if (score > high) {
            high = score
            best = c
          }
        }
      }
    }
    if (best) this.claim(civ, best)
  }

  borderTiles(a, b) {
    const tiles = []
    for (const id of this.civs[b].land) {
      if (this.cells[id].near.some(n => this.cells[n].owner === a)) tiles.push(id)
    }
    return tiles
  }

  combat() {
    for (const war of this.wars) {
      const [i, j] = war.pair
      const a = this.civs[i], b = this.civs[j]
      const ra = this.strength(a), rb = this.strength(b)
      const attacker = ra >= rb ? a : b
      const defender = attacker === a ? b : a
      const edge = this.borderTiles(attacker.id, defender.id)
      if (!edge.length) {
        war.heat = Math.max(0, war.heat - .2)
        continue
      }
      const rolls = 1 + Math.floor(Math.abs(ra - rb) / 4) + (weightShare(attacker, 3) > .35 ? 1 : 0)
      let took = 0
      for (let n = 0; n < rolls; n++) {
        if (this.rng() > .42 + Math.min(.35, (ra - rb) / 18)) continue
        const target = edge.sort((x, y) =>
          (defender.cities.includes(y) ? 2 : 0) - (defender.cities.includes(x) ? 2 : 0) ||
          this.cells[y].fertility - this.cells[x].fertility)[0]
        if (target === undefined || this.cells[target].owner !== defender.id) continue
        this.seize(attacker, defender, target)
        edge.splice(edge.indexOf(target), 1)
        took++
        attacker.military += 1.5
        defender.military = Math.max(0, defender.military - 1)
        defender.population *= .995
        defender.unrest += 3
      }
      if (took) {
        war.heat += took * .35
        attacker.prestige += took
      }
      if (!defender.land.length) {
        defender.capital = undefined
        defender.cities = []
        defender.frontier = new Set()
        defender.fertility = 0
        this.wars = this.wars.filter(w => !w.pair.includes(defender.id))
        this.treaties = this.treaties.filter(t => !t.pair.includes(defender.id))
        this.routes = this.routes.filter(r => !r.includes(defender.id))
        this.event(attacker, 'crown', `彻底征服了${defender.name}`)
      }
    }
  }

  assimilate() {
    for (const civ of this.civs) {
      if (this.warOf(civ.id).length || civ.dark > this.year) continue
      const soft = this.culture(civ)
      for (const id of civ.land) {
        for (const n of this.cells[id].near) {
          const cell = this.cells[n]
          if (!cell.land || cell.owner < 0 || cell.owner === civ.id) continue
          if (this.atWar(civ.id, cell.owner) || this.treaty(civ.id)?.pair.includes(cell.owner)) continue
          const other = this.civs[cell.owner]
          if (soft > this.culture(other) * 1.35 && this.rng() < .012) {
            this.seize(civ, other, cell.id)
            this.event(civ, 'leaf', `文化感化，收编${other.name}边境`)
            return
          }
        }
      }
    }
  }

  revolt(civ, forced = false) {
    if (civ.cities.length < 2) return false
    if (!forced && civ.unrest < 88) return false
    const capital = civ.capital
    const remote = [...civ.cities].filter(id => id !== capital)
      .sort((a, b) => this.cells[b].p.distanceToSquared(this.cells[capital].p) -
        this.cells[a].p.distanceToSquared(this.cells[capital].p))[0]
    if (remote === undefined) return false
    const lost = new Set([remote])
    for (const id of civ.land) {
      if (this.cells[id].p.distanceToSquared(this.cells[remote].p) < .045) lost.add(id)
    }
    for (const id of lost) this.release(civ, id)
    this.rebuildFrontier(civ)
    civ.population *= .82
    civ.unrest = Math.max(0, civ.unrest - 45)
    this.beginAge(civ, 'dark', 22, forced ? '地方势力独立，国土撕裂' : '叛军据城独立，国土撕裂')
    this.event(civ, 'sword', `失去第 ${lost.size} 片叛离疆土`)
    return true
  }

  bless(civ) {
    if (this.year < civ.blessing) return false
    civ.blessing = this.year + 50
    civ.population *= 1.15
    civ.unrest = Math.max(0, civ.unrest - 10)
    this.event(civ, 'sun', '迎来丰收，人口增长 15%')
    return true
  }

  inspire(civ) {
    if (this.year < civ.inspire) return false
    civ.inspire = this.year + 45
    civ.science += 48
    civ.prestige += 8
    this.event(civ, 'science', '天启降临，科研猛进')
    return true
  }

  fury(civ, targetId) {
    if (this.year < civ.fury || targetId === civ.id) return false
    const foe = this.civs[targetId]
    if (!foe) return false
    civ.fury = this.year + 70
    foe.population *= .9
    foe.unrest += 16
    const edge = this.borderTiles(civ.id, foe.id)
    for (const id of edge.slice(0, 3)) {
      if (this.cells[id].owner === foe.id) this.seize(civ, foe, id)
    }
    if (!this.atWar(civ.id, foe.id) && !this.treaty(civ.id)?.pair.includes(foe.id)) {
      this.declareWar(civ.id, foe.id, '借天罚之势宣战')
    }
    this.event(civ, 'sword', `降下天罚，重创${foe.name}`)
    return true
  }

  calm(civ) {
    if (this.year < civ.calm) return false
    const wars = this.warOf(civ.id)
    if (!wars.length) return false
    civ.calm = this.year + 80
    for (const w of [...wars]) this.makePeace(w.pair[0], w.pair[1], '迫于天意停战议和')
    return true
  }

  trade() {
    const pairs = []
    for (const a of this.civs.filter(c => c.land.length && c.capital !== undefined)) {
      for (const b of this.civs.slice(a.id + 1).filter(c => c.land.length && c.capital !== undefined)) {
        if (this.routes.some(([i, j]) => i === a.id && j === b.id) || this.atWar(a.id, b.id)) continue
        const d = this.cells[a.capital].p.distanceTo(this.cells[b.capital].p)
        if (d < .95 || Math.max(a.era, b.era) >= 4) pairs.push([a.id, b.id, d + this.rng() * .28])
      }
    }
    if (!pairs.length) return
    const [i, j] = pairs.sort((a, b) => a[2] - b[2])[0]
    this.routes.push([i, j])
    this.event(this.civs[i], 'trade', `与${this.civs[j].name}开通商路`)
    this.revision++
  }

  disasters() {
    if (this.winter > 0) this.winter--
    if (this.year % 95 === 0 && this.rng() < .7) {
      this.winter = Math.max(this.winter, 18 + Math.floor(this.rng() * 10))
      this.event(this.civs[this.year % this.civs.length], 'drop', '火山灰遮蔽天空，全球寒冬降临')
    }
    if (this.year % 60 === 0) {
      for (const civ of this.civs) {
        if (civ.shield > this.year) continue
        if (this.rng() < .35) {
          civ.population *= .91
          civ.unrest += 14
          this.event(civ, 'drop', '瘟疫蔓延，人口锐减')
          if (this.rng() < .4) this.beginAge(civ, 'dark', 20, '瘟疫引发黑暗时代')
        }
      }
    }
  }

  maybeOracle() {
    if (this.booting || this.oracle || this.year < this.oracleCool) return
    if (this.year < 40 || this.rng() > .045) return
    const civ = this.civs[Math.floor(this.rng() * this.civs.length)]
    this.oracle = { id: civ.id, kind: Math.floor(this.rng() * oracles.length), year: this.year }
    this.oracleCool = this.year + 28 + Math.floor(this.rng() * 18)
    this.event(civ, 'moon', '神谕显现，等待抉择')
  }

  resolveOracle(choice) {
    if (!this.oracle) return false
    const pack = oracles[this.oracle.kind]
    const option = pack.choices[choice]
    if (!option) return false
    const civ = this.civs[this.oracle.id]
    option.apply(this, civ)
    this.oracle = null
    this.revision++
    return true
  }

  tick() {
    if (this.oracle) return
    this.year++
    if (this.year % 26 === 0) this.trade()
    this.diplomacy()
    this.construction()
    this.combat()
    if (this.year % 7 === 0) this.assimilate()
    this.disasters()
    for (const civ of this.civs) {
      if (!civ.land.length) continue
      if (civ.capital === undefined || this.cells[civ.capital].owner !== civ.id) {
        civ.capital = civ.cities.find(id => this.cells[id].owner === civ.id) ?? civ.land[0]
      }
      const id = civ.id, ally = this.ally(id)
      const links = this.routes.filter(pair => pair.includes(civ.id)).length
      const iron = this.stock(id, 'iron'), gold = this.stock(id, 'gold'), spice = this.stock(id, 'spice')
      const capacity = (civ.fertility * 185 + civ.cities.length * 600 + gold * 220) *
        (1 + civ.era * .6 + links * .12) * (this.owns(id, 0) ? 1.25 : 1)
      const garden = this.owns(id, 1) || civ.garden > this.year
      const farm = weightShare(civ, 0), expand = weightShare(civ, 1)
      const scholar = weightShare(civ, 2), military = weightShare(civ, 3)
      const growth = (.028 + .012 * farm + spice * .002) *
        (garden ? 1.3 : 1) *
        (civ.golden > this.year ? 1.25 : 1) *
        (civ.dark > this.year ? .7 : 1) *
        (this.winter ? .75 : 1) *
        (this.warOf(id).length ? .92 : 1)
      const farmCap = 1 + farm * .12
      civ.population *= 1 + growth * (1 - civ.population / Math.max(capacity * farmCap, 1))
      const crystal = this.owns(id, 4) || (ally && this.owns(ally.id, 4))
      const research = .71 + this.rng() * .5 + links * .06 + spice * .05 +
        .38 * scholar - .12 * military
      civ.science += research * (ally ? 1.2 : 1) * (this.owns(id, 2) ? 1.35 : 1) *
        (crystal ? 1.4 : 1) * (civ.golden > this.year ? 1.3 : 1) * (civ.dark > this.year ? .65 : 1)
      if (civ.science >= thresholds[civ.era + 1]) {
        civ.era++
        civ.prestige += 20
        this.event(civ, 'science', `迈入${eras[civ.era]}`)
        if (this.rng() < .35) this.beginAge(civ, 'golden', 30, '时代更迭，黄金时代开启')
      }
      civ.military += .15 + iron * .05 + .25 * military + (this.warOf(id).length ? .2 : 0)
      civ.prestige += .08 + links * .02 + (civ.golden > this.year ? .15 : 0)
      civ.unrest += (this.warOf(id).length ? 1.2 : 0) + (civ.dark > this.year ? .8 : 0) +
        (civ.population > capacity * .95 ? .6 : 0) - (civ.golden > this.year ? .7 : 0) -
        farm * .2 - .15
      civ.unrest = Math.max(0, civ.unrest)
      if (civ.unrest > 88 && this.rng() < .08) this.revolt(civ)
      this.autoWeights(civ)

      const pace = .62 + this.rng() * .34 + .44 * expand + .2 * military
      civ.expansion += pace * (this.building(id) ? .5 : 1) * (this.owns(id, 3) ? 1.5 : 1) *
        (this.warOf(id).length ? .75 : 1)
      while (civ.expansion >= 1) {
        civ.expansion--
        if (civ.frontier.size || this.year % 12 === civ.id) this.expand(civ)
      }
      const count = civ.cities.length
      if (count < 24 && civ.fertility >= count * 40 && civ.population >= count * 4700) {
        let site, best = .006
        for (const id of civ.land) {
          if (this.cells[id].fertility < .8 || this.projects.some(p => p.site === id)) continue
          const distance = Math.min(...civ.cities.map(i =>
            this.cells[id].p.distanceToSquared(this.cells[i].p)))
          if (distance > best) {
            site = id
            best = distance
          }
        }
        if (site !== undefined) {
          civ.cities.push(site)
          this.event(civ, 'city', `建成第 ${civ.cities.length} 座城市`)
          this.revision++
        }
      }
      if (this.rng() < .008 && !garden) {
        civ.population *= ally ? .98 : .94
        civ.unrest += 4
        this.event(civ, 'drop', ally ? '获盟友赈济，旱灾减员 2%' : '遭遇旱灾，人口减少 6%')
      }
      if (civ.discovered < civ.era && this.rng() < .04) {
        civ.discovered = civ.era
        this.event(civ, 'leaf', discoveries[civ.era])
      }
    }
    this.maybeOracle()
  }
}
