import { IcosahedronGeometry, Vector3 } from 'three'

export function random(seed) {
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  next.state = () => seed
  return next
}

// Dual of a subdivided icosahedron: each tile has five or six neighbours.
function grid(rng) {
  const geo = new IcosahedronGeometry(1, 39)
  const points = geo.attributes.position
  const indices = new Map(), cells = []
  function vertex(i) {
    const p = new Vector3().fromBufferAttribute(points, i)
    const key = p.toArray().map(n => Math.round(n * 1e5)).join(',')
    if (!indices.has(key)) {
      const id = cells.length
      p.add(new Vector3(rng() - .5, rng() - .5, rng() - .5).multiplyScalar(.006)).normalize()
      cells.push({ id, p, corners: [], near: [], owner: -1 })
      indices.set(key, id)
    }
    return cells[indices.get(key)]
  }
  for (let i = 0; i < points.count; i += 3) {
    const tri = [vertex(i), vertex(i + 1), vertex(i + 2)]
    const center = tri[0].p.clone().add(tri[1].p).add(tri[2].p).normalize()
    tri.forEach((c, j) => {
      const next = tri[(j + 1) % 3]
      // The shared edge with `next` starts at this triangle's center (clockwise).
      c.corners.push({ center, next: next.id, prev: tri[(j + 2) % 3].id })
    })
  }
  geo.dispose()
  for (const c of cells) {
    const ring = [c.corners[0]]
    while (ring.length < c.corners.length) {
      ring.push(c.corners.find(k => k.prev === ring.at(-1).next))
    }
    c.corners = ring.map(k => k.center)
    c.near = ring.map(k => k.next)
  }
  return cells
}

function noiseField(rng) {
  const table = Float32Array.from({ length: 32768 }, () => rng() * 2 - 1)
  const at = (x, y, z) => table[(x & 31) + ((y & 31) << 5) + ((z & 31) << 10)]
  const smooth = t => t * t * (3 - 2 * t)
  const mix = (a, b, t) => a + (b - a) * t
  return ({ x, y, z }, f, shift = 0) => {
    x = x * f + shift
    y *= f
    z *= f
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    const a = smooth(x - i), b = smooth(y - j), d = smooth(z - k)
    const row = (v, w) => mix(at(i, v, w), at(i + 1, v, w), a)
    const plane = w => mix(row(j, w), row(j + 1, w), b)
    return mix(plane(k), plane(k + 1), d)
  }
}

export const initialSeed = 731
export function direction(x, y, sign = 1) {
  return new Vector3(x, y, sign * Math.sqrt(1 - x * x - y * y))
}

/** Earth lat/lon (degrees) → unit sphere. y = north, lon 0 faces +z. */
export function fromLatLon(lat, lon) {
  const φ = lat * Math.PI / 180
  const λ = lon * Math.PI / 180
  return new Vector3(Math.cos(φ) * Math.sin(λ), Math.sin(φ), Math.cos(φ) * Math.cos(λ))
}

export function toLatLon(p) {
  const y = Math.max(-1, Math.min(1, p.y))
  return {
    lat: Math.asin(y) * 180 / Math.PI,
    lon: Math.atan2(p.x, p.z) * 180 / Math.PI
  }
}

// Soft ellipses approximating major landmasses for the "real Earth" map.
const earthLand = [
  { lat: 10, lon: 20, rx: 32, ry: 38 },      // Africa
  { lat: 48, lon: 15, rx: 28, ry: 16 },      // Europe
  { lat: 55, lon: 90, rx: 55, ry: 22 },      // Siberia
  { lat: 35, lon: 95, rx: 42, ry: 24 },      // China / East Asia
  { lat: 22, lon: 78, rx: 22, ry: 18 },      // India
  { lat: 15, lon: 105, rx: 18, ry: 14 },     // SE Asia
  { lat: 45, lon: -100, rx: 38, ry: 28 },    // North America
  { lat: 62, lon: -140, rx: 28, ry: 14 },    // Alaska / NW Canada
  { lat: 20, lon: -100, rx: 16, ry: 14 },    // Mexico / Central
  { lat: -12, lon: -58, rx: 24, ry: 38 },    // South America
  { lat: -25, lon: 134, rx: 22, ry: 17 },    // Australia
  { lat: -42, lon: 172, rx: 10, ry: 12 },    // New Zealand
  { lat: 72, lon: -40, rx: 20, ry: 12 },     // Greenland
  { lat: 65, lon: -40, rx: 12, ry: 8 },      // Iceland fringe
  { lat: 36, lon: 138, rx: 10, ry: 8 },      // Japan
  { lat: 55, lon: -4, rx: 10, ry: 9 },       // British Isles
  { lat: -2, lon: 118, rx: 18, ry: 10 },     // Indonesia
  { lat: -80, lon: 0, rx: 180, ry: 14 }      // Antarctica
]

function lonDelta(a, b) {
  let d = Math.abs(a - b) % 360
  if (d > 180) d = 360 - d
  return d
}

function earthElevation(lat, lon, noise, p) {
  let land = -0.12
  for (const c of earthLand) {
    const dx = lonDelta(lon, c.lon) / c.rx
    const dy = Math.abs(lat - c.lat) / c.ry
    const d = Math.hypot(dx, dy)
    land = Math.max(land, 0.09 - d * 0.11)
  }
  const rough = noise(p, 9) * .04 + noise(p, 19) * .022
  return land + rough + (Math.abs(lat) > 78 ? 0.08 : 0)
}

// Starting atlas has a central strait. Other seeds generate fresh continents.
const atlas = [
  [-.5, .31, .37], [-.66, .57, .32], [-.36, .67, .26], [-.71, .02, .23],
  [-.29, .2, .22], [-.22, .07, .18], [.01, -.07, .265], [.13, -.19, .17],
  [.29, .48, .31], [.58, .47, .3], [.69, .17, .21], [.11, .67, .2],
  [-.44, -.45, .325], [-.24, -.67, .23], [-.63, -.31, .17],
  [.53, -.3, .31], [.32, -.55, .22], [.78, -.42, .22], [.56, -.66, .17],
  [-.94, -.12, .21], [.96, .1, .2], [-.11, -.85, .16]
].map(([x, y, r]) => [direction(x, y), r])

// Distance to open water gives each stream a strictly descending path, even
// when the noise field contains inland depressions. Nearby streams can merge.
function rivers(cells) {
  const queue = cells.filter(c => !c.land && c.coast)
  for (const c of queue) c.inland = 0
  for (const c of queue) {
    for (const i of c.near) {
      const n = cells[i]
      if (!n.land || n.inland !== undefined) continue
      n.inland = c.inland + 1
      queue.push(n)
    }
  }
  const sources = []
  for (const source of queue.reverse()) {
    if (source.inland < 5 || source.biome === 'snow' ||
      sources.some(p => p.distanceToSquared(source.p) < .048)) continue
    sources.push(source.p)
    let c = source
    while (c.land && c.downstream === undefined) {
      const lower = c.near.map(i => cells[i]).filter(n => n.inland < c.inland)
      const next = lower.reduce((a, b) => a.radius < b.radius ? a : b)
      c.downstream = next.id
      c.fertility += .45
      c = next
    }
  }
}

export function makeWorld(seed, mapType = 'procedural') {
  const cells = grid(random(36))
  const rng = random(seed), noise = noiseField(rng)
  const real = mapType === 'real'
  const classicAtlas = !real && seed === initialSeed
  for (const c of cells) {
    const p = c.p
    const { lat, lon } = toLatLon(p)
    let e
    if (real) {
      e = earthElevation(lat, lon, noise, p)
    } else {
      e = noise(p, 2.45) * .33 + noise(p, 5.5) * .15 - .055
      if (classicAtlas && p.z > .02) {
        e = Math.max(...atlas.map(([origin, r]) => r - p.distanceTo(origin))) - .043
      }
      const rough = noise(p, 9) * .092 + noise(p, 19) * .053 + noise(p, 36) * .027
      e = Math.max(e + rough, Math.abs(p.y) - .942 + rough * .42)
    }
    c.elevation = e
    c.land = c.elevation > 0
    c.lat = lat
    c.lon = lon
    const cold = Math.abs(p.y) + noise(p, 6, 7) * .12
    const dry = noise(p, 4, 8) - Math.abs(p.y) * .24 +
      (classicAtlas && p.z > 0 && p.y < -.21 && p.x < -.12 ? .6 : 0) +
      (real && Math.abs(lat) < 25 && Math.abs(lon - 20) < 25 ? .35 : 0)
    const ridge = Math.abs(noise(p, 5, 12) + noise(p, 12) * .22)
    c.peak = c.land && c.elevation > .055 && ridge < .125 && cold < .94
    c.biome = !c.land ? 'ocean' : cold > .825 ? 'snow' : c.peak ? 'mountain' :
      c.elevation < .018 ? 'sand' : dry > .39 ? 'desert' :
        dry < -.24 || cold > .65 ? 'forest' : 'grass'
    c.fertility = { ocean: 0, snow: .2, mountain: .4, desert: .55, sand: .8, forest: 1.1, grass: 1.45 }[c.biome]
    c.radius = c.land ? 1.012 + Math.min(c.elevation, .23) * .065 + rng() * .004 +
      (c.peak ? .014 : 0) : 1
    c.resource = null
    if (c.land && !c.coast) {
      if (c.peak && rng() < .085) c.resource = 'iron'
      else if (c.biome === 'desert' && rng() < .055) c.resource = 'gold'
      else if ((c.biome === 'forest' || c.biome === 'grass') && rng() < .04) c.resource = 'spice'
    }
  }
  for (const c of cells) {
    c.coast = c.near.some(i => cells[i].land !== c.land)
  }
  rivers(cells)
  return cells
}
