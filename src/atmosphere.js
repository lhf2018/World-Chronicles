import * as T from 'three'
import { random } from './world.js'

// A band of blue and violet dust behind the stars, generated once per resize.
export function nebula(ctx, w, h) {
  const rng = random(913)
  const noise = document.createElement('canvas')
  noise.width = 128
  noise.height = 128
  const brush = noise.getContext('2d')
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      brush.fillStyle = `rgba(53,112,180,${rng() ** 4})`
      brush.fillRect(x, y, 1, 1)
    }
  }
  ctx.save()
  ctx.translate(w * .5, h * .51)
  ctx.rotate(-.48)
  const length = Math.hypot(w, h)
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 6; i++) {
    const size = length * (.46 - i * .053)
    ctx.globalAlpha = .17 - i * .016
    const sample = 10 * 1.6 ** i
    ctx.drawImage(noise, 0, 0, sample, sample, -length / 2, -size / 2, length, size)
  }
  ctx.globalCompositeOperation = 'destination-in'
  const mask = ctx.createLinearGradient(0, -length * .21, 0, length * .21)
  mask.addColorStop(0, 'transparent')
  mask.addColorStop(.5, '#fff')
  mask.addColorStop(1, 'transparent')
  ctx.fillStyle = mask
  ctx.fillRect(-length, -length, length * 2, length * 2)
  ctx.restore()
}

export function clouds(seed, uniforms) {
  const rng = random(seed + 721)
  const puff = new T.IcosahedronGeometry(1, 0)
  const vertices = []
  const local = new T.Vector3()
  for (let i = 0; i < 44; i++) {
    const longitude = i * 2.4, latitude = Math.asin(1.84 * ((i + .5) / 44 - .5))
    const spin = new T.Euler(-latitude, longitude, rng() * .5 - .25, 'YXZ')
    const scale = .45 + rng() * .76
    for (let j = -3; j <= 3; j++) {
      const size = (.85 - .17 * Math.abs(j) + rng() * .5) * scale
      const x = j * .034 * scale, y = (rng() - .5) * .038, h = 1.085 + rng() * .011
      for (let k = 0; k < puff.attributes.position.count; k++) {
        local.fromBufferAttribute(puff.attributes.position, k)
        local.set(x + local.x * .052 * size, y + local.y * .031 * size, h + local.z * .018 * size)
        local.applyEuler(spin)
        vertices.push(local.x, local.y, local.z)
      }
    }
  }
  puff.dispose()
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.computeVertexNormals()
  return new T.Mesh(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec4 tint;
      uniform float night;
      void main(){
        vec3 n = normalize(normalMatrix*position);
        float shine = dot(normalMatrix*normal,normalize(vec3(-.5,.75,.6)));
        vec3 color = vec3(.85,.94,1.) + shine*.16;
        float opacity = smoothstep(-.08,.28,n.z) * (.84 - .42*smoothstep(.4,1.,n.z));
        tint = vec4(mix(color,vec3(.22,.34,.59),night),opacity*(1.-night*.5));
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying vec4 tint; void main(){ gl_FragColor=tint; }`
  }))
}

// City lights and traders share a draw call. Moving points follow the same
// interpolated arc as their trade line, without rebuilding geometry per frame.
export function beacons(sim, routes, uniforms, pixelRatio) {
  const from = [], to = [], colors = [], props = []
  function add(a, b, color, size, speed = 0, phase = 0) {
    from.push(...a.toArray())
    to.push(...b.toArray())
    colors.push(...new T.Color(color).convertLinearToSRGB().toArray())
    props.push(size * pixelRatio, speed, phase)
  }
  for (const civ of sim.civs) {
    for (const [index, id] of civ.cities.entries()) {
      const c = sim.cells[id]
      const p = c.p.clone().multiplyScalar(c.radius + (index ? .03 : .066))
      add(p, p, '#ffbd57', index ? 16 : 34)
    }
  }
  for (const p of sim.projects) {
    const v = sim.cells[p.site].p.clone().multiplyScalar(p.finished ? 1.13 : 1.064)
    add(v, v, '#ffdd7b', 42)
  }
  for (const { a, b, allied } of routes) {
    add(a, b, allied ? '#70fffb' : '#ffce65', allied ? 21 : 16, .15, a.x)
    if (allied) add(b, a, '#c3faff', 19, .15, b.x)
  }
  const geometry = new T.BufferGeometry()
  for (const [key, array] of Object.entries({ position: from, target: to, hue: colors, props })) {
    geometry.setAttribute(key, new T.Float32BufferAttribute(array, 3))
  }
  const points = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, blending: T.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true,
    vertexShader: `
      attribute vec3 target, hue, props;
      uniform float clock, night;
      varying vec3 tint;
      void main(){
        vec3 p = position;
        if(props.y > 0.){
          float t = fract(clock*props.y + props.z);
          p = normalize(mix(position,target,t)) * (1.052+.065*sin(t*3.141593));
        }
        // Fade before the limb so square point sprites never sit as black blocks.
        float visibility = smoothstep(.12,.34,(normalMatrix*p).z);
        float lamp = props.y > 0. ? 1. : smoothstep(.15, .55, night) * .95;
        float strength = visibility * lamp;
        tint = hue * strength;
        gl_PointSize = strength < .04 ? 0. : props.x * mix(.55, 1., strength);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main(){
        float r = length(gl_PointCoord - .5);
        float glow = exp(-r * 8.) + 1.4 * exp(-r * r * 220.);
        if (glow < .03 || length(tint) < .02) discard;
        gl_FragColor = vec4(tint * glow, glow);
      }`
  }))
  points.frustumCulled = false
  points.renderOrder = 2
  return points
}
