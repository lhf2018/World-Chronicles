import * as T from 'three'
import { landscape, settlements } from './landscape.js'
import { nebula, clouds, beacons } from './atmosphere.js'
import { random } from './world.js'

function sky(canvas, width, height) {
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  nebula(ctx, width, height)
  const rng = random(968)
  for (let i = 0; i < width * height / 410; i++) {
    const x = rng() * width, y = rng() * height
    const r = .25 + rng() ** 7 * 1.1
    ctx.fillStyle = rng() > .76 ? '#ffe5bc' : '#c5e3ff'
    ctx.globalAlpha = .19 + rng() * .69
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
    if (r > 1.17) {
      ctx.globalAlpha = .32
      ctx.fillRect(x - 4, y, 8, .65)
      ctx.fillRect(x, y - 4, .65, 8)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 12)
      glow.addColorStop(0, '#8cbaff')
      glow.addColorStop(1, 'transparent')
      ctx.fillStyle = glow
      ctx.fillRect(x - 12, y - 12, 24, 24)
    }
  }
}

function clear(group) {
  group.traverse(o => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
  group.clear()
}

export class Globe {
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 8)
  planet = new T.Group()
  overlays = new T.Group()
  mode = 'mixed'
  zoom = 1
  labels = true
  trade = true
  cloudCover = true
  motion = !matchMedia('(prefers-reduced-motion: reduce)').matches
  uniforms = { clock: { value: 0 }, night: { value: 0 } }
  lastTime = 0
  frame = 0
  destination = null

  constructor(canvas, select) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
    this.renderer.setClearColor(0x000000, 0)
    this.camera.position.z = 4
    this.scene.add(this.planet)
    this.select = select
    this.controls(canvas)
    window.addEventListener('resize', () => this.resize())
    this.resize()
  }

  setWorld(sim, markers) {
    clear(this.planet)
    this.overlays.clear()
    this.sim = sim
    this.markers = markers
    this.terrain = landscape(sim, this.uniforms)
    this.weather = clouds(sim.seed, this.uniforms)
    this.uniforms.clock.value = 0
    this.planet.add(this.terrain.mesh, this.overlays, this.weather)
    this.planet.quaternion.identity()
    this.destination = null
    this.zoom = 1
    this.refresh()
    this.layout()
  }

  refresh() {
    this.terrain.update(this.mode)
    clear(this.overlays)
    this.overlays.add(settlements(this.sim, this.mode, this.uniforms))
    const routes = []
    const arc = (a, b, material) => {
      const points = Array.from({ length: 81 }, (_, n) => {
        const t = n / 80
        return a.clone().lerp(b, t).normalize().multiplyScalar(1.052 + .065 * Math.sin(t * Math.PI))
      })
      const line = new T.Line(new T.BufferGeometry().setFromPoints(points), material)
      line.computeLineDistances()
      this.overlays.add(line)
    }
    if (this.trade && this.mode !== 'terrain') {
      for (const [i, j] of this.sim.routes) {
        if ([i, j].some(k => this.sim.civs[k].capital === undefined)) continue
        const [a, b] = [i, j].map(k => this.sim.cells[this.sim.civs[k].capital].p)
        const allied = this.sim.ally(i)?.id === j
        routes.push({ a, b, allied })
        arc(a, b, allied
          ? new T.LineBasicMaterial({ color: 0x64fff2, transparent: true, opacity: .96 })
          : new T.LineDashedMaterial({ color: 0xffea9a, dashSize: .016, gapSize: .012, transparent: true, opacity: .8 }))
      }
      for (const war of this.sim.wars) {
        if (war.pair.some(k => this.sim.civs[k].capital === undefined)) continue
        const [a, b] = war.pair.map(k => this.sim.cells[this.sim.civs[k].capital].p)
        routes.push({ a, b, allied: false, war: true })
        arc(a, b, new T.LineDashedMaterial({
          color: 0xff4d5e, dashSize: .028, gapSize: .01, transparent: true, opacity: .95
        }))
      }
    }
    this.overlays.add(beacons(this.sim, routes.filter(r => !r.war), this.uniforms, this.renderer.getPixelRatio()))
    this.draw()
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(innerWidth, innerHeight)
    sky(document.querySelector('#stars'), innerWidth, innerHeight)
    this.layout()
  }

  layout() {
    const w = innerWidth, h = innerHeight
    const small = w <= 760
    this.y = small ? h * .461 : h * .496
    this.radius = Math.min(h * (small ? .326 : .374), w * (small ? .438 : .277)) * this.zoom
    const r = this.radius
    Object.assign(this.camera, { left: -w / (2 * r), right: w / (2 * r), top: this.y / r, bottom: (this.y - h) / r })
    this.camera.updateProjectionMatrix()
    document.documentElement.style.setProperty('--radius', r + 'px')
    document.documentElement.style.setProperty('--center', this.y + 'px')
    this.draw()
  }

  draw(moving = true) {
    if (moving) this.projectLabels = true
    if (this.frame || !this.sim) return
    this.frame = requestAnimationFrame(now => {
      this.frame = 0
      clearTimeout(this.ambientFrame)
      if (this.motion) {
        this.uniforms.clock.value += Math.min(.1, (now - this.lastTime) / 1000)
        this.ambientFrame = setTimeout(() => this.draw(false), 36)
      }
      this.lastTime = now
      this.weather.visible = this.cloudCover && this.mode !== 'political'
      this.weather.rotation.y = this.uniforms.clock.value * .014
      if (this.destination) {
        const q = this.planet.quaternion
        q.slerp(this.destination, .15)
        if (q.angleTo(this.destination) < .001) {
          q.copy(this.destination)
          this.destination = null
        } else this.draw()
      }
      this.renderer.render(this.scene, this.camera)
      if (!this.projectLabels && !this.destination) return
      this.projectLabels = !!this.destination
      const visible = []
      const places = this.sim.civs.filter(civ => civ.capital !== undefined).map(civ => {
        const c = this.sim.cells[civ.capital]
        return { civ, p: c.p.clone().multiplyScalar(c.radius + .059).applyQuaternion(this.planet.quaternion) }
      }).sort((a, b) => b.p.z - a.p.z)
      for (const { civ, p } of places) {
        const marker = this.markers[civ.id]
        const x = innerWidth / 2 + p.x * this.radius, y = this.y - p.y * this.radius
        marker.hidden = !this.labels || p.z < .18 || visible.some(v =>
          Math.abs(v.x - x) < (innerWidth < 761 ? 74 : 110) && Math.abs(v.y - y) < 41)
        if (marker.hidden) continue
        visible.push({ x, y })
        marker.style.left = x + 'px'
        marker.style.top = y + 'px'
      }
    })
  }

  focus(id) {
    const capital = this.sim.civs[id].capital
    if (capital !== undefined) this.lookAtCell(capital)
  }

  lookAtCell(id) {
    const p = this.sim.cells[id].p
    this.destination = new T.Quaternion().setFromUnitVectors(p, new T.Vector3(0, 0, 1))
    this.draw()
  }

  home() {
    this.destination = new T.Quaternion()
    this.zoom = 1
    this.layout()
  }

  magnify(factor) {
    this.zoom = T.MathUtils.clamp(this.zoom * factor, .68, 4)
    this.layout()
  }

  pick(x, y) {
    const u = (x - innerWidth / 2) / this.radius, v = (this.y - y) / this.radius
    if (u * u + v * v > 1) return this.select(null)
    const p = new T.Vector3(u, v, Math.sqrt(1 - u * u - v * v))
      .applyQuaternion(this.planet.quaternion.clone().invert())
    let hit, max = -1
    for (const c of this.sim.cells) {
      const d = c.p.dot(p)
      if (d > max) {
        max = d
        hit = c
      }
    }
    this.select(hit.owner < 0 ? null : hit.owner)
  }

  controls(canvas) {
    const pointers = new Map()
    let movement = 0
    const distance = () => {
      const [a, b] = pointers.values()
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    canvas.onpointerdown = e => {
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, e)
      movement = pointers.size > 1 ? 100 : 0
      this.destination = null
    }
    canvas.onpointermove = e => {
      const last = pointers.get(e.pointerId)
      if (!last) return
      if (pointers.size > 1) {
        const before = distance()
        pointers.set(e.pointerId, e)
        if (before) this.magnify(distance() / before)
        return
      }
      const dx = e.x - last.x, dy = e.y - last.y
      pointers.set(e.pointerId, e)
      movement += Math.abs(dx) + Math.abs(dy)
      this.planet.quaternion.premultiply(new T.Quaternion().setFromEuler(
        new T.Euler(dy / this.radius, dx / this.radius, 0)))
      this.draw()
    }
    canvas.onpointerup = e => {
      if (movement < 5) this.pick(e.x, e.y)
      pointers.delete(e.pointerId)
    }
    canvas.onpointercancel = e => pointers.delete(e.pointerId)
    canvas.onwheel = e => {
      e.preventDefault()
      this.magnify(Math.exp(-e.deltaY * .001))
    }
  }
}
