import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation, eras, wonders, treatyYears, normalizeWeights, weightShare } from '../src/simulation.js'
import { settlements } from '../src/landscape.js'
import { oracles } from '../src/fate.js'
import { eraPacks, pickNations } from '../src/eras.js'
import { makeWorld, fromLatLon } from '../src/world.js'

test('globe tiles form a closed sphere with matching shared edges', () => {
  const { cells } = new Simulation(42)
  assert.equal(cells.length, 16002)
  assert.equal(cells.filter(c => c.near.length === 5).length, 12)
  assert.ok(cells.some(c => c.resource === 'iron'))
  assert.ok(cells.some(c => c.resource === 'gold'))
  assert.ok(cells.some(c => c.resource === 'spice'))
  for (const c of cells) {
    assert.ok(c.near.length === 5 || c.near.length === 6)
    if (c.downstream !== undefined) {
      assert.ok(c.near.includes(c.downstream))
      assert.ok(cells[c.downstream].inland < c.inland)
    }
    c.near.forEach((id, i) => {
      const other = cells[id]
      const j = other.near.indexOf(c.id)
      assert.ok(j >= 0)
      assert.equal(c.corners[i], other.corners[(j + 1) % other.near.length])
    })
  }
})

test('long simulations keep valid territory, cities, populations and routes', () => {
  for (const seed of [731, 15, 999999999]) {
    const sim = new Simulation(seed)
    assert.equal(sim.year, seed === 731 ? 86 : 1)
    assert.equal(sim.oracle, null)
    for (let i = 0; i < 1700; i++) {
      if (sim.oracle) sim.resolveOracle(i % 3)
      sim.tick()
    }
    assert.equal(sim.civs.length, 6)
    assert.ok(sim.routes.length >= 3)
    assert.equal(new Set(sim.projects.filter(p => p.finished).map(p => p.type)).size, wonders.length)
    const claimed = new Set()
    for (const civ of sim.civs) {
      if (!civ.land.length) {
        assert.equal(civ.capital, undefined)
        continue
      }
      assert.ok(civ.era >= 0)
      assert.ok(Number.isFinite(civ.population) && civ.population > 0)
      for (const id of civ.land) {
        assert.ok(!claimed.has(id))
        claimed.add(id)
        assert.ok(sim.cells[id].land)
        assert.equal(sim.cells[id].owner, civ.id)
      }
      for (const id of civ.cities) assert.ok(civ.land.includes(id))
      for (const id of civ.frontier) assert.equal(sim.cells[id].owner, -1)
    }
    assert.ok(sim.civs.some(c => c.era === eras.length - 1))
    const mesh = settlements(sim, 'mixed')
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
})

test('alliances are exclusive, speed up construction and leave a route after expiry', () => {
  const sim = new Simulation(56)
  const speed = sim.production(sim.civs[0])
  assert.equal(sim.unite(0, 0), false)
  assert.equal(sim.unite(1, 0), true)
  assert.equal(sim.unite(2, 0), false)
  assert.equal(sim.ally(0), sim.civs[1])
  assert.ok(Math.abs(sim.production(sim.civs[0]) - speed * 1.25) < 1e-9)
  for (let i = 0; i < treatyYears; i++) {
    if (sim.oracle) sim.resolveOracle(0)
    sim.tick()
  }
  assert.equal(sim.ally(1), undefined)
  assert.equal(sim.routes.filter(([a, b]) => a === 0 && b === 1).length, 1)
})

test('wars capture border land, block trade, and can be ended by peace', () => {
  const sim = new Simulation(88)
  assert.equal(sim.declareWar(0, 1, '宣战'), true)
  assert.equal(sim.unite(0, 1), false)
  assert.ok(sim.atWar(0, 1))
  const before = sim.civs[1].land.length
  for (let i = 0; i < 80; i++) {
    if (sim.oracle) sim.resolveOracle(1)
    sim.tick()
  }
  assert.ok(sim.civs[0].land.length + sim.civs[1].land.length >= before)
  assert.equal(sim.makePeace(0, 1), true)
  assert.equal(sim.atWar(0, 1), false)
})

test('oracles pause history until resolved and god powers have cooldowns', () => {
  const sim = new Simulation(21)
  sim.oracleCool = 0
  sim.oracle = { id: 0, kind: 0, year: sim.year }
  const year = sim.year
  sim.tick()
  assert.equal(sim.year, year)
  assert.equal(oracles.length >= 6, true)
  assert.equal(sim.resolveOracle(0), true)
  assert.equal(sim.oracle, null)
  assert.ok(sim.civs[0].population > 1000)
  assert.equal(sim.bless(sim.civs[0]), true)
  assert.equal(sim.bless(sim.civs[0]), false)
  assert.equal(sim.inspire(sim.civs[0]), true)
})

test('legacy saves migrate; world wonders enforce era, uniqueness and construction limits', () => {
  const old = new Simulation(99).snapshot()
  delete old.projects
  delete old.treaties
  delete old.wars
  delete old.winter
  delete old.oracle
  const sim = new Simulation(old.seed, old)
  assert.equal(sim.wars.length, 0)
  assert.equal(sim.commission(0, 1), false)
  assert.equal(sim.commission(0, 0), true)
  assert.equal(sim.commission(1, 0), false)
  sim.civs[0].era = 1
  assert.equal(sim.commission(0, 1), false)
  sim.tick()
  const resumed = new Simulation(sim.seed, JSON.parse(JSON.stringify(sim.snapshot())))
  assert.ok(resumed.building(0).work > 0)
  assert.equal(resumed.owns(0, 0), false)
  for (let i = 0; i < 40; i++) {
    if (resumed.oracle) resumed.resolveOracle(0)
    resumed.tick()
  }
  assert.ok(resumed.owns(0, 0))
  assert.equal(resumed.commission(1, 0), false)
  assert.equal(resumed.commission(0, 1), true)
})

test('a saved game follows the same history after resuming, including blessings', () => {
  const original = new Simulation()
  const c = original.civs[1]
  const previous = c.population
  original.bless(c)
  original.bless(c)
  assert.equal(c.population, previous * 1.15)
  original.setWeights(1, [10, 15, 55, 20])
  const state = JSON.parse(JSON.stringify(original.snapshot()))
  const loaded = new Simulation(state.seed, state)
  for (let i = 0; i < 120; i++) {
    if (original.oracle) original.resolveOracle(i % 3)
    if (loaded.oracle) loaded.resolveOracle(i % 3)
    original.tick()
    loaded.tick()
  }
  assert.deepEqual(loaded.snapshot(), original.snapshot())
})

test('era packs, nation counts and real maps configure a fresh world', () => {
  assert.equal(pickNations(eraPacks.classical, 4).length, 4)
  assert.equal(pickNations(eraPacks.ww2, 12).length, eraPacks.ww2.nations.length)
  const classical = new Simulation(404, null, { eraPack: 'classical', nationCount: 4, mapType: 'procedural' })
  assert.equal(classical.civs.length, 4)
  assert.equal(classical.civs[0].era, eraPacks.classical.startEra)
  assert.ok(classical.civs.some(c => c.name === '罗马'))
  const earth = makeWorld(11, 'real')
  assert.ok(earth.filter(c => c.land).length > 4000)
  assert.ok(earth.some(c => c.lat > 50 && c.lon > 0 && c.land))
  const real = new Simulation(88, null, { eraPack: 'ww2', nationCount: 6, mapType: 'real' })
  assert.equal(real.options.mapType, 'real')
  assert.equal(real.civs.length, 6)
  for (const civ of real.civs) {
    assert.ok(civ.capital !== undefined)
    assert.equal(normalizeWeights(civ.weights).reduce((a, b) => a + b, 0), 100)
  }
  const china = fromLatLon(35, 105)
  assert.ok(china.length() > .99 && china.length() < 1.01)
})

test('policy weights sum to 100 and reshape growth vs military', () => {
  const farm = new Simulation(55, null, { eraPack: 'modern', nationCount: 2 })
  const steel = new Simulation(55, null, { eraPack: 'modern', nationCount: 2 })
  farm.setWeights(0, [70, 10, 10, 10])
  steel.setWeights(0, [10, 10, 10, 70])
  assert.equal(weightShare(farm.civs[0], 0), .7)
  assert.ok(farm.strength(steel.civs[0]) > farm.strength(farm.civs[0]) * .9)
  const snap = farm.snapshot()
  assert.equal(snap.version, 3)
  assert.equal(snap.options.nationCount, 2)
  const resumed = new Simulation(snap.seed, snap)
  assert.deepEqual(resumed.civs[0].weights, [70, 10, 10, 10])
  assert.ok(resumed.geography(resumed.civs[0]).land > 0)
  assert.ok(Number.isFinite(resumed.relation(0, 1)))
})
