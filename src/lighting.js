import * as T from 'three'
import { random } from './world.js'

// A repeating volume keeps the grain fixed to the globe, including at the poles.
function noiseVolume() {
  const rng = random(398)
  const size = 64
  const data = Uint8Array.from({ length: size ** 3 }, () => rng() * 256)
  const texture = new T.Data3DTexture(data, size, size, size)
  texture.format = T.RedFormat
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = T.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

export class Sunlight {
  constructor() {
    const size = 2048
    const depth = new T.DepthTexture(size, size)
    depth.compareFunction = T.LessEqualCompare
    depth.minFilter = depth.magFilter = T.LinearFilter
    this.target = new T.WebGLRenderTarget(size, size, { depthTexture: depth })
    this.depthMaterial = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
    const camera = new T.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 1, 5)
    const sun = new T.Vector3(-.85, .6, .89).normalize()
    camera.position.copy(sun).multiplyScalar(3)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    camera.layers.set(1)
    this.camera = camera
    this.uniforms = {
      sunlight: { value: sun },
      sunMatrix: { value: camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse) },
      shadowDepth: { value: depth },
      grain: { value: noiseVolume() }
    }
  }

  // Only solid scenery casts shadows. Clouds, routes and the clock can
  // animate independently without invalidating this pass.
  render(renderer, scene) {
    scene.overrideMaterial = this.depthMaterial
    renderer.setRenderTarget(this.target)
    renderer.render(scene, this.camera)
    renderer.setRenderTarget(null)
    scene.overrideMaterial = null
  }
}

export function surfaceMaterial(uniforms, overlay) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { ...uniforms, overlay: { value: overlay } },
    vertexShader: `
      varying vec3 tint, surface, world;
      varying float sea;
      #ifdef WIND
        attribute vec4 pivot;
        uniform float clock;
        vec3 windPosition() {
          vec3 radial = normalize(pivot.xyz);
          vec3 east = normalize(cross(vec3(0., 1., 0.), radial));
          vec3 north = cross(radial, east);
          vec3 offset = position - pivot.xyz;
          float phase = dot(radial, vec3(23., 51., 17.));
          if (pivot.w > 0.) {
            float t = clamp(dot(east, offset) / pivot.w, 0., 1.);
            float wave = sin(t * 6. - clock * 3.6 + phase);
            return position + t * pivot.w * (north * .16 + radial * .05) * wave;
          }
          float angle = phase + clock * 1.28;
          return pivot.xyz + offset * cos(angle) + cross(north, offset) * sin(angle)
            + north * dot(north, offset) * (1. - cos(angle));
        }
      #endif
      void main() {
        tint = color;
        #ifdef WIND
          surface = windPosition();
        #else
          surface = position;
        #endif
        world = (modelMatrix * vec4(surface, 1.)).xyz;
        sea = 1. - step(1.0003, length(position));
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      varying vec3 tint, surface, world;
      varying float sea;
      uniform float clock, night;
      uniform bool overlay;
      uniform vec3 sunlight;
      uniform mat4 sunMatrix;
      uniform highp sampler2DShadow shadowDepth;
      uniform highp sampler3D grain;

      float noiseAt(vec3 p) {
        return texture(grain, p / 64.).r - .5;
      }

      float visibility(vec3 normal) {
        vec3 p = (sunMatrix * vec4(world + normal * .0012, 1.)).xyz * .5 + .5;
        p.z -= .00016;
        vec2 d = vec2(.54, .22) / vec2(textureSize(shadowDepth, 0));
        return .25 * (texture(shadowDepth, p + vec3(d, 0.)) +
                      texture(shadowDepth, p - vec3(d, 0.)) +
                      texture(shadowDepth, p + vec3(-d.y, d.x, 0.)) +
                      texture(shadowDepth, p + vec3(d.y, -d.x, 0.)));
      }

      vec3 ocean(vec3 radial, float light) {
        vec3 drift = vec3(.29, .12, -.21) * clock;
        float swell = noiseAt(surface * 29. + drift * .36);
        float chop = noiseAt(surface * 127. + drift + swell * 1.5);
        float ripple = noiseAt(surface * vec3(214., 438., 214.) - drift * 2. + chop);
        float shallow = smoothstep(.52, .91, tint.g + .13 * swell + .1 * chop);
        float foam = smoothstep(.84, .95, tint.g + .08 * chop + .04 * ripple);
        float spec = pow(max(0., dot(radial, normalize(sunlight + vec3(0.,0.,1.)))), 36.);
        float sparkle = smoothstep(.22, .42, ripple + .46 * chop);
        vec3 water = tint + vec3(.03,.12,.14) * (swell + chop + ripple * .43);
        water += vec3(.24,.26,.17) * shallow * (.5 + chop);
        water *= .72 + .34 * light;
        water += vec3(.8,.95,1.) * (foam * .41 + sparkle * (.16 + .79 * spec) + spec * .24) * light;
        return mix(water, water * vec3(.21,.41,.57) + vec3(.012,.021,.08), night);
      }

      void main() {
        vec3 radial = normalize(world);
        vec3 facet = normalize(cross(dFdx(world), dFdy(world)));
        vec3 normal = sea > .99 ? radial : facet;
        float sun = dot(radial, sunlight);
        float direct = visibility(normal) * smoothstep(-.12, .26, sun);
        float diffuse = max(0., dot(normal, sunlight));
        float edge = pow(1. - clamp(radial.z, 0., 1.), 3.);
        vec3 result;
        if (sea > .99) {
          result = ocean(radial, direct * (.33 + .67 * diffuse));
        } else {
          float grainScale = 1. - smoothstep(.0018, .006, length(fwidth(surface)));
          float variation = noiseAt(surface * 54.) + .72 * noiseAt(surface * 148.)
                          + grainScale * .56 * noiseAt(surface * 530.);
          vec3 base = tint * (1. + variation * (overlay ? .045 : .145));
          float ambient = .56 + .13 * sun + .08 * dot(radial, normal);
          vec3 day = base * (ambient * vec3(.88,.98,1.13) +
            direct * (.17 + .36 * diffuse) * vec3(1.16,1.,.77));
          vec3 moon = vec3(.22,.35,.56) * base * (.72 + .55 * direct * diffuse) + vec3(.012,.025,.064);
          if (overlay) {
            day = mix(day, base, .27);
            moon = mix(moon, base, .29);
          }
          result = mix(day, moon, night);
        }
        float haze = .06 * pow(1. - max(radial.z, 0.), 1.4) + .59 * edge;
        vec3 sky = mix(vec3(.36,.77,1.), vec3(.19,.46,.98), night);
        gl_FragColor = vec4(mix(result, sky, haze), 1.);
      }`
  })
}
