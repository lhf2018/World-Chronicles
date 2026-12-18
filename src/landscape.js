import * as T from 'three'
import { surfaceMaterial } from './lighting.js'
import { random } from './world.js'
import { resources, wonders } from './simulation.js'

const palette = {
  grass: ['#8bbc54', '#96c05d', '#b0ca63', '#7cb958'],
  forest: ['#4c9c59', '#56a75c', '#68a752', '#3e9658'],
  sand: ['#e4cb82', '#eed896', '#d7c680'],
  snow: ['#eaf8ff', '#ccdfeb', '#abcddd'],
  desert: ['#e4b563', '#dba155', '#f3ca78', '#edbf6b'],
  mountain: ['#707e6a', '#768370', '#939179']
}
const paint = hex => new T.Color(hex).convertLinearToSRGB()
const scaled = (v, n) => v.clone().multiplyScalar(n)
const brightness = (color, factor) => color.clone().multiplyScalar(factor)
const up = new T.Vector3(0, 1, 0)

// Merge static scenery into one draw call. Colors are authored in display space.
class Batch {
  vertices = []
  colors = []
  lamps = []
  tri(a, b, c, col, second = col, third = col) {
    this.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    this.colors.push(col.r, col.g, col.b, second.r, second.g, second.b, third.r, third.g, third.b)
  }
  quad(a, b, c, d, col) {
    this.tri(a, b, c, col)
    this.tri(a, c, d, col)
  }
  mesh(uniforms, overlay = false) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    const mesh = new T.Mesh(geometry, surfaceMaterial(uniforms, overlay))
    mesh.layers.enable(1)
    return mesh
  }
}

// Keep moving parts in a single small mesh outside the cached shadow pass.
class WindBatch extends Batch {
  pivots = []

  anchor(point, flagWidth = 0) {
    for (let i = this.pivots.length / 4; i < this.vertices.length / 3; i++) {
      this.pivots.push(point.x, point.y, point.z, flagWidth)
    }
  }

  mesh(uniforms) {
    const mesh = super.mesh(uniforms, true)
    mesh.geometry.setAttribute('pivot', new T.Float32BufferAttribute(this.pivots, 4))
    mesh.material.defines.WIND = 1
    mesh.layers.disable(1)
    return mesh
  }
}

function localFrame(cell) {
  const x = new T.Vector3().crossVectors(up, cell.p).normalize()
  const y = new T.Vector3().crossVectors(cell.p, x)
  return (u, v, h) => scaled(cell.p, cell.radius + h).addScaledVector(x, u).addScaledVector(y, v)
}

function cone(batch, pos, x, y, z, r, h, color, sides) {
  const top = pos(x, y, z + h)
  const point = i => {
    const a = i * 2 * Math.PI / sides
    return pos(x + r * Math.cos(a), y + r * Math.sin(a), z)
  }
  for (let i = 0; i < sides; i++) {
    const a = point(i), b = point(i + 1)
    batch.tri(a, b, top, color, color, brightness(color, 1.13))
  }
}

function mountain(batch, pos, rng, snowy) {
  const height = .016 + rng() ** 1.5 * .04
  const offset = (rng() - .5) * .012
  const summit = pos(offset, .003, height)
  const rock = paint(snowy ? '#a2bdc9' : rng() < .6 ? '#96918c' : '#afa08a')
  const snow = paint('#f4fcff')
  const ridge = []
  for (let i = 0; i < 10; i++) {
    const angle = (i + rng() * .48) * Math.PI / 5
    const r = .012 + rng() * .009
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r
    const base = pos(x, y, -.004)
    const shoulder = pos(x * .66 + offset * .35, y * .66, height * (.14 + .32 * rng()))
    const line = shoulder.clone().lerp(summit, .19 + rng() * .46)
    ridge.push({ base, shoulder, line })
  }
  for (let i = 0; i < ridge.length; i++) {
    const a = ridge[i], b = ridge[(i + 1) % ridge.length]
    const stone = brightness(rock, .84 + rng() * .24)
    const foot = brightness(stone, .67)
    batch.tri(a.base, b.base, a.shoulder, foot, foot, stone)
    batch.tri(a.shoulder, b.base, b.shoulder, stone, foot, stone)
    batch.quad(a.shoulder, b.shoulder, b.line, a.line, stone)
    batch.tri(a.line, b.line, summit, snowy || height > .029 ? snow : stone)
  }
}

function tree(batch, pos, x, y, size, pine, green) {
  cone(batch, pos, x, y, -.001, size * .35, size * 2, paint('#805431'), 4)
  if (pine) {
    cone(batch, pos, x, y, size * .57, size, size * 2.34, green, 6)
    cone(batch, pos, x, y, size * 1.53, size * .77, size * 2.1, brightness(green, 1.24), 6)
  } else {
    const crown = pos(x, y, size * 2.65)
    const point = i => pos(x + Math.cos(i) * size, y + Math.sin(i) * size, size * 1.6)
    for (let i = 0; i < 6; i++) {
      const a = point(i * Math.PI / 3), b = point((i + 1) * Math.PI / 3)
      batch.tri(a, b, crown, green, green, brightness(green, 1.48))
      batch.tri(a, b, pos(x, y, size * .7), brightness(green, .74))
    }
  }
}

function dune(batch, pos, rng) {
  const crest = []
  const spin = (rng() - .5) * 1.4, scale = .62 + .45 * rng()
  const point = (x, y, h) => pos((x * Math.cos(spin) - y * Math.sin(spin)) * scale,
    (x * Math.sin(spin) + y * Math.cos(spin)) * scale, h * scale)
  for (let i = -2; i <= 2; i++) {
    const x = i * .006
    const y = .004 - .0018 * i * i
    crest.push([point(x, y - .006, -.0003), point(x, y, (.005 + rng() * .002) * (1 - i * i / 4)),
      point(x, y + .008, -.0003)])
  }
  for (let i = 1; i < crest.length; i++) {
    const [a, b, c] = crest[i - 1], [d, e, f] = crest[i]
    batch.quad(a, d, e, b, paint('#e2a253'))
    batch.quad(b, e, f, c, paint('#ffda8c'))
  }
}

function sailboat(batch, pos, rng) {
  const hull = paint('#854924'), rail = paint('#e8a753'), cloth = paint('#fff4d5')
  const stripe = paint(rng() < .5 ? '#d95338' : '#3390af')
  const bow = pos(.016, 0, .006), keel = pos(.011, 0, 0)
  for (const side of [-1, 1]) {
    const aft = pos(-.012, side * .005, .005), mid = pos(.006, side * .006, .005)
    const base = pos(.005, side * .004, -.001)
    batch.quad(aft, mid, base, pos(-.009, side * .003, -.001), hull)
    batch.quad(mid, bow, keel, base, hull)
    batch.quad(aft, mid, pos(.006, 0, .005), pos(-.012, 0, .005), rail)
    batch.tri(mid, bow, pos(.006, 0, .005), rail)
    batch.tri(pos(-.008, side * .005, .0005), pos(-.024, side * .009, .0005),
      pos(-.016, side * .005, .0005), paint('#bcf5f4'))
  }
  section(batch, pos, 0, 0, .005, .032, .001, .0006, hull)
  const top = pos(0, 0, .03), clew = pos(-.014, 0, .008), belly = pos(-.005, .005, .017)
  batch.tri(top, belly, clew, cloth)
  batch.tri(top, belly, pos(0, 0, .008), cloth)
  batch.tri(clew, belly, pos(0, 0, .008), stripe)
  batch.tri(pos(.001, 0, .024), pos(.012, 0, .008), pos(.001, 0, .008), cloth)
}

function scenery(batch, cell, rng) {
  const pos = localFrame(cell)
  if (cell.peak) {
    mountain(batch, pos, rng, cell.biome === 'snow')
  } else if (cell.biome === 'forest' || (cell.biome === 'grass' && rng() < .27)) {
    const count = cell.biome === 'forest' ? 3 + Math.floor(rng() * 3) : 1 + Math.floor(rng() * 2)
    const spin = rng() * Math.PI * 2
    const pine = Math.abs(cell.p.y) > .55 || rng() < .38
    for (let i = 0; i < count; i++) {
      const angle = spin + i * 2.4, dist = .005 * Math.sqrt(i)
      const size = .0036 + rng() * .0038
      const green = paint(pine ? (rng() < .5 ? '#18654b' : '#297f50') :
        (rng() < .5 ? '#549231' : '#38883e'))
      tree(batch, pos, Math.cos(angle) * dist, Math.sin(angle) * dist, size, pine, green)
    }
  } else if (cell.biome === 'desert' && rng() < .35) {
    dune(batch, pos, rng)
  } else if (cell.biome === 'grass' && rng() < .45) {
    const flower = paint(rng() < .5 ? '#ffdc57' : '#ffffcd')
    for (let i = 0; i < 5; i++) {
      const x = (rng() - .5) * .016, y = (rng() - .5) * .016
      batch.tri(pos(x, y, 0), pos(x + .002, y, .004), pos(x, y + .002, .003), flower)
    }
  } else if (!cell.land && !cell.coast && Math.abs(cell.lat) < 58 && rng() < .008) {
    sailboat(batch, pos, rng)
  } else if (!cell.land && cell.coast && Math.abs(cell.lat) > 58 && rng() < .48) {
    for (let i = 0; i < 3; i++) {
      cone(batch, pos, (rng() - .5) * .023, (rng() - .5) * .023, -.001,
        .003 + rng() * .005, .005 + rng() * .01, paint('#d6f6ff'), 5)
    }
  }
  if (cell.resource) {
    const gem = paint(resources[cell.resource].color)
    const h = cell.peak ? .005 : 0
    for (const x of [-.005, 0, .005]) {
      cone(batch, pos, x, -.009, h, .004, x ? .01 : .018, gem, 5)
    }
  }
}

function faceColor(c, rng) {
  if (c.land) {
    const options = palette[c.biome]
    return paint(options[Math.floor(rng() * options.length)])
  }
  const depth = Math.min(1, Math.max(0, -c.elevation * 6))
  return c.coast ? paint('#18b6bc') : paint('#057caa').lerp(paint('#08255c'), Math.sqrt(depth))
}

// The three adjacent tiles share a color at each corner. Keep the land
// and water samples separate to preserve a narrow, bright surf line.
function cornerColor(cell, j, cells, colors) {
  const prev = (j + cell.near.length - 1) % cell.near.length
  const color = colors[cell.id].clone()
  let count = 1
  for (const id of [cell.near[prev], cell.near[j]]) {
    if (cells[id].land !== cell.land) {
      if (!cell.land) return paint('#85f8e3')
      continue
    }
    color.add(colors[id])
    count++
  }
  return color.multiplyScalar(1 / count)
}

// Bend between shared edge midpoints. Adjacent tiles use the same height
// and width at the crossing, even when the river descends a cliff.
function river(batch, cell, cells) {
  const next = cells[cell.downstream]
  const inflows = cell.near.map(id => cells[id]).filter(c => c.downstream === cell.id)
  const crossing = (a, b) => a.p.clone().add(b.p).normalize()
    .multiplyScalar(Math.max(a.radius, b.radius) + .0017)
  const center = scaled(cell.p, cell.radius + .0015)
  const exit = crossing(cell, next)
  const water = paint('#139bce'), shallows = paint('#67e4e1'), bank = paint('#417963')
  function strip(points, width) {
    let previous
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      const tangent = points[Math.min(points.length - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)])
      const normal = new T.Vector3().crossVectors(p, tangent).normalize()
      const edge = offset => p.clone().addScaledVector(normal, offset * width[i])
      const row = [edge(-1.22), edge(-1), edge(.52), edge(1), edge(1.22)]
      if (previous) {
        const colors = [bank, water, shallows, bank]
        for (let j = 0; j < 4; j++) {
          batch.quad(previous[j], row[j], row[j + 1], previous[j + 1], colors[j])
        }
      }
      previous = row
    }
  }
  const width = .0029
  if (inflows.length === 0) strip([center, exit], [.001, width])
  for (const source of inflows) {
    const entry = crossing(source, cell)
    const points = [entry, entry.clone().lerp(center, .48), center, exit.clone().lerp(center, .48), exit]
    points[2] = center.clone().lerp(entry, .13).lerp(exit, .13)
    strip(points, [width, width, .0031, width, width])
  }
  if (!next.land) {
    const mouth = scaled(next.p, 1.0006)
    strip([exit, exit.clone().lerp(mouth, .57), mouth], [width, .0038, .005])
  }
}

export function landscape(sim, uniforms) {
  const batch = new Batch(), rng = random(sim.seed + 133)
  const tiles = []
  const paletteById = sim.cells.map(cell => faceColor(cell, rng))
  for (const cell of sim.cells) {
    const col = paletteById[cell.id]
    const center = scaled(cell.p, cell.radius)
    const corners = cell.corners.map(k => scaled(k, cell.radius))
    const edge = corners.map((_, j) => cornerColor(cell, j, sim.cells, paletteById))
    const start = batch.colors.length
    for (let j = 0; j < corners.length; j++) {
      const k = (j + 1) % corners.length
      batch.tri(corners[j], corners[k], center, edge[j], edge[k], col)
    }
    tiles.push({ start, end: batch.colors.length })
    for (let j = 0; j < corners.length; j++) {
      const nb = sim.cells[cell.near[j]]
      if (nb.radius >= cell.radius) continue
      const a = corners[j], b = corners[(j + 1) % corners.length]
      const bottom = v => scaled(v, nb.radius / cell.radius)
      if (nb.land) {
        batch.quad(a, b, bottom(b), bottom(a), brightness(col, .81))
      } else {
        const ice = cell.biome === 'snow'
        const ledge = v => scaled(v, (cell.radius - .003) / cell.radius)
        batch.quad(a, b, ledge(b), ledge(a), ice ? paint('#f7fbff') : paint('#ffdf9b'))
        batch.quad(ledge(a), ledge(b), bottom(b), bottom(a), ice ? paint('#8fcede') : paint('#b68059'))
      }
    }
  }
  const original = new Float32Array(batch.colors)
  for (const cell of sim.cells) {
    if (cell.downstream !== undefined) river(batch, cell, sim.cells)
    else {
      const tile = tiles[cell.id]
      tile.propStart = batch.vertices.length
      scenery(batch, cell, rng)
      tile.propEnd = batch.vertices.length
    }
  }
  const mesh = batch.mesh(uniforms)
  const attribute = mesh.geometry.attributes.color
  const positions = mesh.geometry.attributes.position
  const colors = sim.civs.map(c => paint(c.color))
  // Clear scenery under new buildings, restoring it when a capital moves.
  // Preserve the original batch and update only the affected vertex ranges.
  const cleared = new Map()
  function clearSites(sites) {
    for (const [id, data] of cleared) {
      if (sites.has(id)) continue
      const start = tiles[id].propStart
      positions.array.set(data, start)
      positions.addUpdateRange(start, data.length)
      cleared.delete(id)
      positions.needsUpdate = true
    }
    for (const id of sites) {
      const { propStart, propEnd } = tiles[id]
      if (cleared.has(id) || propStart === propEnd) continue
      cleared.set(id, positions.array.slice(propStart, propEnd))
      positions.array.fill(0, propStart, propEnd)
      positions.addUpdateRange(propStart, propEnd - propStart)
      positions.needsUpdate = true
    }
  }
  let lastMode
  const update = (mode, sites = new Set()) => {
    clearSites(sites)
    const arr = attribute.array
    const full = lastMode !== mode
    if (full) attribute.clearUpdateRanges()
    lastMode = mode
    for (const cell of sim.cells) {
      if (!cell.land) continue
      const tile = tiles[cell.id]
      if (!full && cell.owner === tile.owner) continue
      tile.owner = cell.owner
      const { start, end } = tile
      if (!full) attribute.addUpdateRange(start, end - start)
      const color = colors[cell.owner]
      const weight = mode === 'political' ? .82 : mode === 'terrain' ? 0 : .43
      if (weight === 0 || (!color && mode !== 'political')) {
        arr.set(original.subarray(start, end), start)
        continue
      }
      for (let i = start; i < end; i += 3) {
        if (color) {
          arr[i] = original[i] * (1 - weight) + color.r * weight
          arr[i + 1] = original[i + 1] * (1 - weight) + color.g * weight
          arr[i + 2] = original[i + 2] * (1 - weight) + color.b * weight
        } else {
          const lum = (original[i] + original[i + 1]) * .35
          arr[i] = lum * .82
          arr[i + 1] = lum
          arr[i + 2] = lum
        }
      }
    }
    attribute.needsUpdate = true
  }
  // Test only the tile tops and cliffs. Scenery can span multiple cells.
  const pick = ray => {
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), point = new T.Vector3()
    let hit, nearest = Infinity
    for (const cell of sim.cells) {
      if (!cell.land || ray.distanceSqToPoint(cell.p) > .005) continue
      const end = tiles[cell.id + 1]?.start ?? original.length
      for (let i = tiles[cell.id].start / 3; i < end / 3; i += 3) {
        a.fromBufferAttribute(positions, i)
        b.fromBufferAttribute(positions, i + 1)
        c.fromBufferAttribute(positions, i + 2)
        if (!ray.intersectTriangle(a, b, c, false, point)) continue
        const distance = point.distanceToSquared(ray.origin)
        if (distance < nearest && point.dot(ray.direction) < 0) {
          hit = cell
          nearest = distance
        }
      }
    }
    return hit
  }
  return { mesh, update, pick }
}

// Tapered sections form walls, plinths, eaves and tower drums.
function section(batch, pos, x, y, bottom, top, radius, roof, color, sides = 4) {
  const point = (i, z, r) => {
    const angle = (i + .5) * Math.PI * 2 / sides
    return pos(x + r * Math.cos(angle), y + r * Math.sin(angle), z)
  }
  const center = pos(x, y, top)
  const base = brightness(color, .79)
  for (let i = 0; i < sides; i++) {
    const a = point(i, bottom, radius), b = point(i + 1, bottom, radius)
    const c = point(i + 1, top, roof), d = point(i, top, roof)
    batch.tri(a, b, c, base, base, color)
    batch.tri(c, d, a, color, color, base)
    batch.tri(c, d, center, color)
  }
}

function town(batch, wind, cell, civ, color, footprint) {
  const capital = cell.id === civ.capital
  const scale = capital ? 1 : .52
  const frame = localFrame(cell)
  const pos = (x, y, z) => frame(x * footprint, y * footprint, z * scale)
  const rng = random(cell.id + 11)
  const stone = paint('#ffe9bb'), gold = paint('#ffbe54'), slate = paint('#536277')
  const roof = color.clone().lerp(paint('#b63216'), .37)
  const modern = civ.era >= 5
  const base = .009
  section(batch, pos, 0, 0, -.006, base, .043, .041, paint('#bb906b'), 12)
  section(batch, pos, 0, 0, base, base + .001, .04, .04, paint('#e8c488'), 12)

  function house(x, y, r, h, main) {
    const top = h + base
    const facade = modern ? paint('#91bcc9') : stone
    section(batch, pos, x, y, base, top, r, r, facade)
    section(batch, pos, x, y, top, top + .002, r * 1.12, r * 1.12, modern ? stone : slate)
    const floors = modern ? 5 : main ? 3 : 1
    const width = r * .72
    for (let i = 0; i < floors; i++) {
      const z = top - .005 - i * (h - .004) / floors
      const light = (main && i === 0) || rng() < .62 ? gold : slate
      const span = width * (modern ? .86 : .23)
      if (light === gold && (main || i === 0)) {
        batch.lamps.push({ p: pos(x, y - width - .0005, z + .0015), size: main ? 34 : 20 })
      }
      for (const side of [-1, 1]) {
        const wall = side * width
        batch.quad(pos(x - span, y + wall, z), pos(x + span, y + wall, z),
          pos(x + span, y + wall, z + .003), pos(x - span, y + wall, z + .003), light)
        batch.quad(pos(x + wall, y - span, z), pos(x + wall, y + span, z),
          pos(x + wall, y + span, z + .003), pos(x + wall, y - span, z + .003), light)
      }
    }
    if (modern) {
      section(batch, pos, x, y, top + .002, top + .006, r * .7, r * .7, color)
    } else {
      section(batch, pos, x, y, top + .002, top + r, r * 1.28, r * .2, main ? color : roof)
      if (main) section(batch, pos, x, y, top + r, top + r + .002, r * .23, r * .23, gold)
    }
  }

  const h = .036 + civ.era * .004
  house(0, 0, .015, h, true)
  const count = capital ? 8 : 4
  for (let i = 0; i < count; i++) {
    const angle = (i + .5) * 2 * Math.PI / count
    const height = .011 + rng() * .011 + (modern ? .021 : 0)
    house(.025 * Math.cos(angle), .025 * Math.sin(angle), .008, height, false)
  }
  if (!capital) return
  if (!modern) {
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6
      const x = .038 * Math.cos(angle), y = .038 * Math.sin(angle)
      const end = angle + Math.PI / 6
      const u = .038 * Math.cos(end), v = .038 * Math.sin(end)
      batch.quad(pos(x, y, base), pos(u, v, base), pos(u, v, .017), pos(x, y, .017), stone)
      for (const t of [.3, .5, .7]) {
        section(batch, pos, x + (u - x) * t, y + (v - y) * t, .016, .019, .0018, .0018, stone)
      }
      section(batch, pos, x, y, base, .021, .0046, .0046, stone)
      cone(batch, pos, x, y, .021, .0063, .009, color, 6)
    }
    section(batch, pos, 0, -.039, .006, .018, .008, .008, stone)
    section(batch, pos, 0, -.0415, .006, .015, .005, .005, paint('#694530'))
    section(batch, pos, 0, -.039, .018, .022, .009, .004, roof)
    for (const x of [-.0046, .0046]) {
      section(batch, pos, x, -.045, .011, .014, .0012, .0012, gold)
      batch.lamps.push({ p: pos(x, -.046, .013), size: 24 })
    }
  }
  const pole = base + h + (modern ? .006 : .014)
  section(batch, pos, 0, 0, pole, pole + .029, .0014, .0014, gold)
  const flag = (k, z) => pos(.004 * k, 0, pole + z - k * .0004)
  for (let i = 0; i < 8; i++) {
    wind.quad(flag(i, .028), flag(i + 1, .028), flag(i + 1, .013), flag(i, .013), color)
    wind.quad(flag(i, .013), flag(i + 1, .013), flag(i + 1, .011), flag(i, .011), gold)
  }
  wind.anchor(flag(0, .028), .032 * footprint)
}

function farmland(batch, wind, cell) {
  const pos = localFrame(cell)
  const angle = (cell.id % 5 - 2) * .34
  const field = (x, y, h) => pos(x * Math.cos(angle) - y * Math.sin(angle),
    x * Math.sin(angle) + y * Math.cos(angle), h)
  const crop = paint(cell.id % 2 ? '#edbf54' : '#a8bb48')
  const furrow = brightness(crop, .74)
  batch.quad(field(-.01, -.009, .0004), field(.01, -.009, .0004),
    field(.01, .009, .0004), field(-.01, .009, .0004), paint('#956837'))
  for (let i = 0; i < 6; i++) {
    const y = -.0075 + .003 * i
    const ridge = (offset, h) => [field(-.0095, y + offset, h), field(.0095, y + offset, h)]
    const [a, b] = ridge(-.0013, .0005), [c, d] = ridge(.0013, .0005)
    const [u, v] = ridge(0, .0019)
    batch.quad(a, b, v, u, furrow)
    batch.quad(c, d, v, u, crop)
  }
  if (cell.id % 4 !== 0) return
  const stone = paint('#fff0c9'), timber = paint('#74402b')
  section(batch, pos, -.006, .005, 0, .014, .0054, .0036, stone, 8)
  cone(batch, pos, -.006, .005, .014, .005, .006, paint('#b3432a'), 8)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + .52
    const blade = (r, w) => pos(-.006 + Math.cos(a) * r - Math.sin(a) * w, -.0006,
      .013 + Math.sin(a) * r + Math.cos(a) * w)
    wind.quad(blade(0, -.0005), blade(.011, -.0005), blade(.011, .0005), blade(0, .0005), timber)
    wind.quad(blade(.003, .0005), blade(.011, .0005), blade(.011, .003), blade(.003, .002), stone)
  }
  wind.anchor(pos(-.006, -.0006, .013))
}

// Use the land graph so roads stop at borders and disconnected islands.
// A shared path to the capital only needs one strip of geometry.
function roads(batch, cells, civ, sites) {
  if (civ.cities.length < 2 || civ.capital === undefined) return
  const parent = new Map([[civ.capital, null]])
  const queue = [civ.capital]
  for (const id of queue) {
    for (const next of cells[id].near) {
      const c = cells[next]
      if (c.owner !== civ.id || parent.has(next) || c.peak || c.resource) continue
      if (c.downstream === id || cells[id].downstream === next) continue
      parent.set(next, id)
      queue.push(next)
    }
  }
  const built = new Set([civ.capital])
  const paving = paint(civ.era >= 5 ? '#8b9297' : '#d5af77')
  const plank = paint('#ae6e42'), rail = paint('#ffe2a4')
  function segment(a, b) {
    const side = new T.Vector3().crossVectors(a.p, b.p).normalize()
    const mid = a.p.clone().lerp(b.p, .5).normalize()
      .multiplyScalar(Math.max(a.radius, b.radius) + .0013)
    for (const cell of [a, b]) {
      sites.add(cell.id)
      const bridge = cell.downstream !== undefined
      const center = scaled(cell.p, cell.radius + (bridge ? .006 : .0013))
      const edge = (p, sign) => p.clone().addScaledVector(side, sign * .0021)
      batch.quad(edge(center, -1), edge(center, 1), edge(mid, 1), edge(mid, -1), bridge ? plank : paving)
      if (!bridge) continue
      for (const sign of [-1, 1]) {
        const start = edge(center, sign), end = edge(mid, sign)
        batch.quad(start, end, end.clone().addScaledVector(cell.p, .0015),
          start.clone().addScaledVector(cell.p, .0015), rail)
      }
    }
  }
  for (const city of civ.cities) {
    if (!parent.has(city)) continue
    let id = city
    while (!built.has(id)) {
      const next = parent.get(id)
      segment(cells[id], cells[next])
      built.add(id)
      id = next
    }
  }
}

function monument(batch, cell, project, footprint) {
  const frame = localFrame(cell)
  const pos = (x, y, z) => frame(x * footprint, y * footprint, z)
  const model = wonders[project.type], accent = paint(model.color)
  const stone = paint('#fff1c4'), gold = paint('#ffc050'), jade = paint('#2f9752')
  const stage = Math.floor(6 * project.work / model.cost)
  function tier(bottom, h, radius, roof, color, sides = 8) {
    section(batch, pos, 0, 0, bottom, bottom + h, radius, roof, color, sides)
  }
  tier(-.014, .021, .046, .044, paint('#aa8056'))
  tier(.007, .003, .044, .044, gold)
  tier(.01, .002, .042, .042, stone)
  if (!project.finished) {
    for (let i = 0; i < stage; i++) tier(.012 + i * .009, .009, .037 - .004 * i, .034 - .004 * i, accent, 4)
    return
  }
  const heights = [.098, .093, .087, .107, .137]
  batch.lamps.push({ p: pos(0, project.type === 3 ? -.013 : 0, heights[project.type]), size: 44 })
  for (let i = 0; i < 8; i++) {
    const a = (i + .5) * Math.PI / 4
    const x = .037 * Math.cos(a), y = .037 * Math.sin(a)
    section(batch, pos, x, y, .012, .024, .0036, .0026, stone)
    cone(batch, pos, x, y, .024, .004, .007, gold, 6)
  }
  switch (project.type) {
    case 0:
      for (let i = 0; i < 6; i++) tier(.012 + .011 * i, .011, .044 - i * .006, .041 - i * .006, i % 2 ? gold : stone, 4)
      section(batch, pos, 0, 0, .078, .098, .011, .0006, gold)
      for (let i = 0; i < 12; i++) {
        const y = -.032 + i * .002
        section(batch, pos, 0, y, .012, .015 + .0055 * i, .005, .005, stone)
      }
      break
    case 1:
      for (let i = 0; i < 3; i++) {
        const r = .04 - .009 * i, base = .012 + .025 * i
        tier(base, .019, r * .69, r * .69, stone, 4)
        tier(base + .019, .006, r, r, jade, 4)
        for (const x of [-.44, -.22, 0, .22, .44]) {
          section(batch, pos, x * r, -.5 * r, base, base + .019, .0019, .0019, gold)
        }
        for (const x of [-1, 1]) {
          for (const y of [-1, 1]) {
            const h = base + .025
            const point = (u, v, z) => pos(x * r * .55 + u, y * r * .55 + v, h + z)
            tree(batch, point, 0, 0, .0054, false, accent)
          }
        }
      }
      break
    case 2:
      tier(.012, .035, .03, .02, accent)
      tier(.047, .009, .032, .032, stone)
      for (const tilt of [-.4, .62]) {
        const ring = (i, r) => {
          const a = i * Math.PI / 14
          const z = Math.sqrt(1 - tilt * tilt) * Math.sin(a)
          const x = Math.cos(a), y = Math.sin(a) * tilt
          return pos(r * (.8 * x - .6 * y), r * (.6 * x + .8 * y), .087 + r * z)
        }
        for (let i = 0; i < 28; i++) batch.quad(ring(i, .029), ring(i + 1, .029), ring(i + 1, .034), ring(i, .034), gold)
      }
      tier(.056, .018, .004, .002, gold)
      tier(.074, .013, .001, .013, accent)
      tier(.087, .013, .013, .001, accent)
      break
    case 3:
      tier(.012, .077, .029, .012, stone)
      for (let i = 0; i < 3; i++) {
        const radius = .027 - i * .005
        tier(.026 + .022 * i, .007, radius, radius - .001, paint('#db5b45'))
      }
      tier(.089, .009, .021, .021, gold)
      tier(.098, .017, .012, .012, accent)
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4
        section(batch, pos, .012 * Math.cos(a), .012 * Math.sin(a), .098, .115, .0016, .0016, stone)
        section(batch, pos, .019 * Math.cos(a), .019 * Math.sin(a), .098, .104, .001, .001, gold)
      }
      tier(.115, .002, .017, .017, stone)
      cone(batch, pos, 0, 0, .117, .019, .023, gold, 8)
      break
    case 4:
      tier(.012, .063, .006, .03, accent, 6)
      tier(.075, .062, .03, .001, accent, 6)
      tier(.064, .006, .035, .036, gold)
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3
        cone(batch, pos, .029 * Math.cos(a), .029 * Math.sin(a), .012, .009, .042, accent, 6)
      }
  }
}

export function settlements(sim, mode, uniforms) {
  const batch = new Batch()
  const wind = new WindBatch()
  const footprints = new Map()
  const sites = new Set()
  for (const civ of sim.civs) {
    for (const id of civ.cities) footprints.set(id, id === civ.capital ? 1 : .52)
  }
  for (const { site } of sim.projects) {
    footprints.set(site, 1)
    for (const [id, size] of footprints) {
      if (id === site) continue
      const distance = sim.cells[site].p.distanceTo(sim.cells[id].p)
      // Leave room for two foundations with a radius of up to .046 each.
      const limit = distance / .095
      footprints.set(site, Math.min(footprints.get(site), limit))
      footprints.set(id, Math.min(size, limit))
    }
  }
  for (const [id, size] of footprints) {
    sites.add(id)
    if (size > .52) for (const n of sim.cells[id].near) sites.add(n)
  }
  for (const civ of sim.civs) {
    const color = paint(civ.color)
    if (mode !== 'terrain') {
      for (const id of civ.land) {
        const c = sim.cells[id]
        c.near.forEach((n, j) => {
          const nb = sim.cells[n]
          if (nb.owner === civ.id) return
          const a = c.corners[j], b = c.corners[(j + 1) % c.corners.length]
          const band = (v, t) => v.clone().lerp(c.p, t).normalize().multiplyScalar(c.radius + .002)
          batch.quad(band(a, 0), band(b, 0), band(b, .53), band(a, .53), brightness(color, .61))
          batch.quad(band(a, .06).multiplyScalar(1.001), band(b, .06).multiplyScalar(1.001),
            band(b, .39).multiplyScalar(1.001), band(a, .39).multiplyScalar(1.001), brightness(color, 1.3))
          if (nb.radius < c.radius) {
            batch.quad(band(a, 0), band(b, 0), scaled(b, c.radius), scaled(a, c.radius), color)
          }
        })
      }
    }
    for (const id of civ.cities) {
      town(batch, wind, sim.cells[id], civ, color, footprints.get(id))
    }
    if (mode !== 'political') {
      roads(batch, sim.cells, civ, sites)
      for (const id of civ.land) {
        const c = sim.cells[id]
        if (c.biome === 'grass' && !c.resource && c.downstream === undefined &&
          id % 3 === 0 && !sites.has(id)) {
          sites.add(id)
          farmland(batch, wind, c)
        }
      }
    }
  }
  for (const p of sim.projects) monument(batch, sim.cells[p.site], p, footprints.get(p.site))
  const mesh = batch.mesh(uniforms, true)
  mesh.add(wind.mesh(uniforms))
  mesh.userData.sites = sites
  mesh.userData.lamps = batch.lamps
  return mesh
}
