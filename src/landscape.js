import * as T from 'three'
import { random } from './world.js'
import { resources, wonders } from './simulation.js'

const palette = {
  grass: ['#79b553', '#90bf5c', '#a3c865', '#7fb952'],
  forest: ['#4c9c59', '#56a75c', '#68a752', '#3e9658'],
  sand: ['#e4cb82', '#eed896', '#d7c680'],
  snow: ['#eaf8ff', '#ccdfeb', '#abcddd'],
  desert: ['#e4b563', '#dba155', '#f3ca78', '#edbf6b'],
  mountain: ['#85896a', '#8b957d', '#a1a089']
}
const paint = hex => new T.Color(hex).convertLinearToSRGB()
const scaled = (v, n) => v.clone().multiplyScalar(n)
const brightness = (color, factor) => color.clone().multiplyScalar(factor)
const up = new T.Vector3(0, 1, 0)

// Merge static scenery into one draw call. Colors are authored in display space.
class Batch {
  vertices = []
  colors = []
  tri(a, b, c, col) {
    this.vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    for (let i = 0; i < 3; i++) this.colors.push(col.r, col.g, col.b)
  }
  quad(a, b, c, d, col) {
    this.tri(a, b, c, col)
    this.tri(a, c, d, col)
  }
  mesh(uniforms, overlay = false) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    return new T.Mesh(geometry, new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexColors: true,
      uniforms: { ...uniforms, overlay: { value: overlay } },
      vertexShader: `
        varying vec3 tint;
        varying vec3 surface;
        varying float sea;
        uniform float night;
        uniform bool overlay;
        void main(){
          vec3 n = normalize(normalMatrix * position);
          surface = position;
          sea = 1. - step(1.0003, length(position));
          float sun = dot(n,normalize(vec3(-.58,.7,.57)));
          float light = .72 + .42 * sun;
          float edge = pow(1. - clamp(n.z,0.,1.), 3.5);
          vec3 day = color * light * vec3(1.04,1.,.96) + vec3(.015,.027,.066);
          day += vec3(.2,.26,.22)*sea*pow(max(0.,dot(n,normalize(vec3(-.4,.45,1.)))),20.);
          vec3 dusk = color * vec3(.13,.21,.38) + vec3(.01,.024,.075);
          if(overlay) dusk = color * .83;
          tint = mix(mix(day,dusk,night), vec3(.38,.78,1.), edge*.75);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec3 tint;
        varying vec3 surface;
        varying float sea;
        uniform float clock;
        uniform float night;
        void main(){
          vec3 finalColor = tint;
          if(sea > .99){
            float band = sin(surface.y*420. + 2.2*clock + sin(surface.x*52.+surface.z*24.));
            float wave = sin(surface.x*87. - clock + surface.z*38.) * band;
            finalColor += (1.-night*.82) * vec3(.25,.38,.4)*smoothstep(.81,1.,wave);
          }
          gl_FragColor=vec4(finalColor,1.);
        }`
    }))
  }
}

function localFrame(cell) {
  const x = new T.Vector3().crossVectors(up, cell.p).normalize()
  const y = new T.Vector3().crossVectors(cell.p, x)
  return (u, v, h) => scaled(cell.p, cell.radius + h).addScaledVector(x, u).addScaledVector(y, v)
}

function cone(batch, pos, x, y, z, r, h, color, sides, cap = false) {
  const top = pos(x, y, z + h)
  const point = i => {
    const a = i * 2 * Math.PI / sides
    return pos(x + r * Math.cos(a), y + r * Math.sin(a), z)
  }
  for (let i = 0; i < sides; i++) {
    const a = point(i), b = point(i + 1)
    const shade = 1 - .24 * Math.cos((i + .5) * Math.PI * 2 / sides)
    batch.tri(a, b, top, brightness(color, shade))
    if (cap) {
      const snow = v => v.lerp(top, .56).addScaledVector(top, .00065)
      batch.tri(snow(a), snow(b), top.clone().multiplyScalar(1.001), brightness(paint('#e7f4ff'), shade))
    }
  }
}

function scenery(batch, cell, rng) {
  const pos = localFrame(cell)
  if (cell.peak) {
    const h = .012 + rng() ** 2 * .052
    cone(batch, pos, 0, 0, -.005, .019, h, paint(h > .033 ? '#a5a5a3' : '#878775'), 5, h > .032)
  } else if (cell.biome === 'forest' || (cell.biome === 'grass' && rng() < .24)) {
    const count = cell.biome === 'forest' ? 2 + Math.floor(rng() * 3) : 1
    for (let i = 0; i < count; i++) {
      const x = (rng() - .5) * .022, y = (rng() - .5) * .022
      const size = .004 + rng() * .0045
      const green = paint(['#136641', '#187044', '#2e8446', '#0b5943'][Math.floor(rng() * 4)])
      cone(batch, pos, x, y, -.001, size, size * 2.9, green, 5)
      cone(batch, pos, x, y, size, size * .74, size * 2.5, brightness(green, 1.2), 5)
    }
  } else if (!cell.land && rng() < .14) {
    const x = rng() * .009
    batch.tri(pos(-.012, x, .0006), pos(.01, x, .0006), pos(.002, x + .002, .0006),
      paint(cell.coast ? '#b3f9ed' : '#469bbf'))
  }
  if (cell.resource) {
    const gem = paint(resources[cell.resource].color)
    cone(batch, pos, 0, 0, .002, .006, .012, gem, 4)
    cone(batch, pos, 0, 0, .012, .003, .008, brightness(gem, 1.25), 4)
  }
}

function faceColor(c, rng) {
  if (c.land) {
    const options = palette[c.biome]
    return paint(options[Math.floor(rng() * options.length)])
  }
  const depth = Math.min(1, -c.elevation * 5.4)
  const ocean = paint('#079ab0').lerp(paint('#082c68'), Math.sqrt(depth))
  if (c.coast) ocean.lerp(paint('#54f6d7'), .6)
  return brightness(ocean, .95 + rng() * .1)
}

function river(batch, cell, next) {
  const normal = new T.Vector3().crossVectors(cell.p, next.p).normalize()
  const bank = (c, offset) => scaled(c.p, c.radius + .002).addScaledVector(normal, offset)
  const middle = (offset, lift) => cell.p.clone().lerp(next.p, .5).normalize()
    .multiplyScalar(Math.max(cell.radius, next.radius) + .002 + lift).addScaledVector(normal, offset)
  for (const sign of [-1, 1]) {
    const side = sign * .004
    const color = paint(sign > 0 ? '#24bdd9' : '#0878ae')
    batch.quad(bank(cell, 0), bank(cell, side), middle(side, 0), middle(0, .0008), color)
    batch.quad(middle(0, .0008), middle(side, 0), bank(next, side), bank(next, 0), color)
  }
}

export function landscape(sim, uniforms) {
  const batch = new Batch(), rng = random(sim.seed + 133)
  const tiles = []
  for (const cell of sim.cells) {
    const col = faceColor(cell, rng)
    const center = scaled(cell.p, cell.radius)
    const corners = cell.corners.map(k => scaled(k, cell.radius))
    const start = batch.colors.length
    for (let j = 0; j < corners.length; j++) {
      const a = corners[j], b = corners[(j + 1) % corners.length]
      batch.tri(a, b, center, brightness(col, .97 + rng() * .06))
    }
    tiles.push({ start, end: batch.colors.length })
    for (let j = 0; j < corners.length; j++) {
      const nb = sim.cells[cell.near[j]]
      if (nb.radius >= cell.radius) continue
      const a = corners[j], b = corners[(j + 1) % corners.length]
      const bottom = v => scaled(v, nb.radius / cell.radius)
      batch.quad(a, b, bottom(b), bottom(a), nb.land ? brightness(col, .63) : paint('#b69768'))
    }
    if (cell.downstream !== undefined) river(batch, cell, sim.cells[cell.downstream])
    else if (!sim.civs.some(civ => civ.capital === cell.id)) scenery(batch, cell, rng)
  }
  const mesh = batch.mesh(uniforms)
  const attribute = mesh.geometry.attributes.color
  const original = attribute.array.slice()
  const colors = sim.civs.map(c => paint(c.color))
  let lastMode
  const update = mode => {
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
  return { mesh, update }
}

function monument(batch, cell, project) {
  const pos = localFrame(cell)
  const model = wonders[project.type], accent = paint(model.color)
  const stone = paint('#fff1c4'), gold = paint('#ffc050'), jade = paint('#2f9752')
  const stage = Math.floor(6 * project.work / model.cost)
  function tier(bottom, h, radius, roof, color, sides = 8) {
    const vertex = (i, z, r) => {
      const angle = i * Math.PI * 2 / sides + Math.PI / 4
      return pos(r * Math.cos(angle), r * Math.sin(angle), z)
    }
    for (let i = 0; i < sides; i++) {
      const a = vertex(i, bottom + h, roof), b = vertex(i + 1, bottom + h, roof)
      batch.quad(vertex(i, bottom, radius), vertex(i + 1, bottom, radius), b, a,
        brightness(color, .73 - .31 * Math.cos(i * Math.PI * 2 / sides)))
      batch.tri(a, b, pos(0, 0, bottom + h), color)
    }
  }
  tier(-.003, .015, .043, .042, stone)
  if (!project.finished) {
    for (let i = 0; i < stage; i++) tier(.012 + i * .009, .009, .037 - .004 * i, .034 - .004 * i, accent, 4)
    return
  }
  switch (project.type) {
    case 0:
      for (let i = 0; i < 6; i++) tier(.012 + .011 * i, .011, .044 - i * .006, .041 - i * .006, i % 2 ? gold : stone, 4)
      cone(batch, pos, 0, 0, .078, .011, .02, gold, 4)
      break
    case 1:
      for (let i = 0; i < 3; i++) {
        const r = .04 - .009 * i, base = .012 + .025 * i
        tier(base, .019, r * .69, r * .69, stone, 4)
        tier(base + .019, .006, r, r, jade, 4)
        for (const x of [-1, 1]) cone(batch, pos, x * r * .6, 0, base + .025, .009, .025, accent, 5)
      }
      break
    case 2:
      tier(.012, .035, .03, .02, accent)
      tier(.047, .009, .032, .032, stone)
      for (const tilt of [-.7, .7]) {
        const ring = (i, r) => {
          const a = i * Math.PI / 14
          return pos(r * Math.cos(a), r * Math.sin(a) * tilt, .083 + r * Math.sin(a) * .714)
        }
        for (let i = 0; i < 28; i++) batch.quad(ring(i, .029), ring(i + 1, .029), ring(i + 1, .034), ring(i, .034), gold)
      }
      tier(.072, .011, .001, .013, accent)
      tier(.083, .011, .013, .001, accent)
      break
    case 3:
      tier(.012, .077, .029, .012, stone)
      tier(.089, .009, .021, .021, gold)
      tier(.098, .017, .012, .012, accent)
      cone(batch, pos, 0, 0, .115, .019, .023, gold, 8)
      break
    case 4:
      tier(.012, .063, .006, .03, accent, 6)
      tier(.075, .062, .03, .001, accent, 6)
      tier(.064, .006, .035, .036, gold)
  }
}

export function settlements(sim, mode, uniforms) {
  const batch = new Batch()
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
          batch.quad(band(a, 0), band(b, 0), scaled(b, nb.radius), scaled(a, nb.radius), color)
        })
      }
    }
    for (const [index, id] of civ.cities.entries()) {
      const pos = localFrame(sim.cells[id])
      const scale = index === 0 ? 1.6 : .82
      const count = index === 0 ? 7 : 3
      for (let j = 0; j < count; j++) {
        const a = j * 2 * Math.PI / (count - 1)
        const x = j ? Math.cos(a) * .014 * scale : 0, y = j ? Math.sin(a) * .014 * scale : 0
        const h = (j ? .015 : .029) * scale * (1 + civ.era * .06), r = (j ? .005 : .008) * scale
        const base = i => pos(x + (i === 1 || i === 2 ? r : -r), y + (i < 2 ? r : -r), -.003)
        const top = i => base(i).addScaledVector(sim.cells[id].p, h + .003)
        for (let k = 0; k < 4; k++) {
          const n = (k + 1) % 4
          batch.quad(base(k), base(n), top(n), top(k), paint(k % 2 ? '#d3aa71' : '#fff3d5'))
          batch.tri(top(k), top(n), pos(x, y, h + r * (civ.era >= 5 ? .25 : 1.65)), brightness(color, k % 2 ? .7 : 1.1))
        }
      }
      if (index === 0) {
        const h = .065 + civ.era * .003
        cone(batch, pos, 0, 0, h - .02, .002, .05, paint('#ffe79d'), 5)
        batch.tri(pos(0, 0, h + .029), pos(0, 0, h + .009), pos(.033, .006, h + .019), color)
      }
    }
  }
  for (const p of sim.projects) monument(batch, sim.cells[p.site], p)
  return batch.mesh(uniforms, true)
}
