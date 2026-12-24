import * as T from 'three'
import { Fighter, HitInfo } from './fighter'
import { SoldierView } from './view'

/** 카메라를 향하고 속도 방향으로 늘어나는 입자 */
class Particles {
  mesh: T.Mesh; private n = 0; private P: Float32Array; private Vv: Float32Array; private C: Float32Array; private S: Float32Array; private life: Float32Array; private max: Float32Array; private G: Float32Array
  constructor(private cap: number, additive: boolean, private onLand?: (x: number, z: number, s: number) => void) {
    const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3])
    const A = (k: number) => new Float32Array(cap * k); this.P = A(3); this.Vv = A(3); this.C = A(4); this.S = A(3); this.life = A(1); this.max = A(1); this.G = A(3)
    const at = (n: string, a: Float32Array, k: number) => { const b = new T.InstancedBufferAttribute(a, k); b.setUsage(T.DynamicDrawUsage); g.setAttribute(n, b) }
    at('iP', this.P, 3); at('iV', this.Vv, 3); at('iC', this.C, 4); at('iS', this.S, 3)
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, uniforms: { uFog: { value: new T.Color(.6, .6, .6) } },
      vertexShader: `attribute vec3 iP,iV,iS;attribute vec4 iC;varying vec2 vU;varying vec4 vC;varying float vK;void main(){vU=position.xy;vC=iC;vK=iS.z;vec4 m=viewMatrix*vec4(iP,1.);vec3 v=(viewMatrix*vec4(iV,0.)).xyz;float l=length(v.xy);vec2 d=l>.01?v.xy/l:vec2(0.,1.);float st=iS.x+l*iS.y;float a=iS.z>.5?iP.x*9.+iP.z*7.:0.;vec2 q=iS.z>.5?mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*iS.x:d*position.y*st+vec2(d.y,-d.x)*position.x*iS.x;m.xy+=q;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `varying vec2 vU;varying vec4 vC;varying float vK;float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.2)))*43758.5);}float n(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}void main(){float r=length(vU);float a=vK>.5?smoothstep(1.,.1,r)*(.35+.9*n(vU*2.2+vC.xy*30.)*n(vU*5.+3.)*1.6):smoothstep(1.,.45,r);if(a*vC.a<.004)discard;gl_FragColor=vec4(vC.rgb,a*vC.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5
  }
  /** kind: 0 줄무늬, 1 연기 */
  add(p: T.Vector3, v: T.Vector3, c: [number, number, number, number], size: number, stretch: number, kind: number, life: number, grav: number, drag: number, grow = 0) {
    const i = this.n < this.cap ? this.n++ : Math.floor(Math.random() * this.cap); p.toArray(this.P, i * 3); v.toArray(this.Vv, i * 3); this.C.set(c, i * 4); this.S.set([size, stretch, kind], i * 3); this.life[i] = this.max[i] = life; this.G.set([grav, drag, grow], i * 3); this.alpha[i] = c[3]
  }
  private alpha = new Float32Array(4000)
  update(dt: number) {
    const { P, Vv, C, S, G } = this
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt; const j = i * 3, landed = G[j] > 1 && P[j + 1] < .012
      if (this.life[i] <= 0 || (landed && this.onLand)) { if (landed) this.onLand?.(P[j], P[j + 2], S[j]); const e = --this.n; for (const [a, k] of [[P, 3], [Vv, 3], [C, 4], [S, 3], [G, 3], [this.life, 1], [this.max, 1], [this.alpha, 1]] as [Float32Array, number][]) a.copyWithin(i * k, e * k, e * k + k); i--; continue }
      if (landed) { Vv[j + 1] *= -.35; Vv[j] *= .6; Vv[j + 2] *= .6; P[j + 1] = .013 }
      const d = Math.exp(-G[j + 1] * dt); Vv[j] *= d; Vv[j + 1] = Vv[j + 1] * d - G[j] * dt; Vv[j + 2] *= d; for (let k = 0; k < 3; k++) P[j + k] += Vv[j + k] * dt
      S[j] += G[j + 2] * dt; const u = this.life[i] / this.max[i]; C[i * 4 + 3] = this.alpha[i] * (S[j + 2] > .5 ? Math.min(1, (1 - u) * 6) * u : Math.min(1, u * 2.5))
    }
    const g = this.mesh.geometry as T.InstancedBufferGeometry; g.instanceCount = this.n; for (const n of ['iP', 'iV', 'iC', 'iS']) g.attributes[n].needsUpdate = true
  }
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const cone = (d: T.Vector3, spread: number, sp: number) => d.clone().normalize().add(new T.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(spread)).normalize().multiplyScalar(sp)

export class FX {
  sparks = new Particles(700, true); soft: Particles; blood: Particles; shake = 0; shakeOn = true; bloodLevel = 1
  light = new T.PointLight(0xffb060, 0, 5, 2); private decals: T.InstancedMesh; private dn = 0; private trails = new Map<Fighter, Trail>()
  constructor(private scene: T.Scene) {
    this.soft = new Particles(500, false); this.blood = new Particles(900, false, (x, z, s) => this.splat(x, z, rnd(.03, .07) + s * 3))
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d')!; c.fillStyle = '#fff'
    for (let i = 0; i < 26; i++) { const a = rnd(0, 6.28), r = i < 8 ? rnd(0, 14) : rnd(14, 52), s = i < 8 ? rnd(12, 24) : rnd(1.5, 6); c.beginPath(); c.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, s, s * rnd(.6, 1), a, 0, 7); c.fill() }
    const am = new T.CanvasTexture(cv); this.decals = new T.InstancedMesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x2c0302, alphaMap: am, transparent: true, depthWrite: false, roughness: .28, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 240)
    this.decals.count = 0; this.decals.frustumCulled = false; this.decals.receiveShadow = true; this.decals.renderOrder = 1; scene.add(this.sparks.mesh, this.soft.mesh, this.blood.mesh, this.decals, this.light)
  }
  splat(x: number, z: number, s: number) { const i = this.dn++ % 240; this.decals.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(x, .012 + (i % 20) * .0002, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rnd(0, 6.28)), new T.Vector3(s * 2.2, 1, s * 2.2 * rnd(.6, 1)))); this.decals.count = Math.min(this.dn, 240); this.decals.instanceMatrix.needsUpdate = true }
  flash(p: T.Vector3, k: number) { this.light.position.copy(p); this.light.intensity = k }
  spark(p: T.Vector3, d: T.Vector3, n: number, k = 1) {
    for (let i = 0; i < n; i++) { const h = Math.random(); this.sparks.add(p, cone(d, .85, rnd(1.5, 8) * k), [3.2 + h * 3, 1.4 + h * 2.4, .35 + h * 1.2, 1], rnd(.0016, .0034), .016, 0, rnd(.12, .5), 9.8, 1.6) }
    this.flash(p, 5 * k)
  }
  gore(p: T.Vector3, d: T.Vector3, n: number) {
    n = Math.round(n * this.bloodLevel); for (let i = 0; i < n; i++) this.blood.add(p, cone(d.clone().add(new T.Vector3(0, .35, 0)), .55, rnd(.6, 4.2)), [.075, .004, .003, .95], rnd(.003, .010), .022, 0, 1.6, 9.8, .5)
    if (n) for (let i = 0; i < 5; i++) this.soft.add(p, cone(d, .5, rnd(.3, 1.1)), [.11, .008, .006, .34], rnd(.03, .06), 0, 1, rnd(.25, .4), .6, 3, .30)
  }
  dust(p: T.Vector3, n: number, k = 1) { for (let i = 0; i < n; i++) this.soft.add(p.clone().add(new T.Vector3(rnd(-.08, .08), .03, rnd(-.08, .08))), new T.Vector3(rnd(-.5, .5), rnd(.1, .5), rnd(-.5, .5)).multiplyScalar(k), [.20, .165, .125, .16], rnd(.05, .1), 0, 1, rnd(.5, .9), -.05, 2.2, .22) }
  mud(p: T.Vector3, n: number) { for (let i = 0; i < n; i++) this.blood.add(p.clone().setY(.03), new T.Vector3(rnd(-1, 1), rnd(.6, 1.9), rnd(-1, 1)), [.05, .036, .024, 1], rnd(.004, .010), .004, 0, 1, 9.8, .3) }
  smoke(p: T.Vector3, c: number, s: number) { this.soft.add(p, new T.Vector3(rnd(.05, .35), rnd(.5, .9), rnd(-.1, .1)), [c, c, c * 1.03, .20], s, 0, 1, rnd(4, 7), -.02, .12, .34) }
  ember(p: T.Vector3) { this.sparks.add(p, new T.Vector3(rnd(-.2, .4), rnd(.6, 1.6), rnd(-.2, .2)), [4, 1.6, .3, .9], rnd(.004, .008), .004, 0, rnd(.6, 1.6), -.4, .6) }
  hit(i: HitInfo) {
    const back = i.dir.clone().multiplyScalar(-.6).add(new T.Vector3(0, .3, 0)), k = i.heavy ? 1.5 : 1
    if (i.armor === 'plate') { this.spark(i.point, back, Math.round(26 * k), k); this.soft.add(i.point, new T.Vector3(0, .3, 0), [.3, .28, .25, .16], .05, 0, 1, .4, 0, 2, .3); if (i.killed || i.attack === 'thrust') this.gore(i.point, back, 16) }
    else { this.gore(i.point, i.dir, Math.round(34 * k)); this.gore(i.point, back, 10); for (let j = 0; j < 9; j++) this.soft.add(i.point, cone(back, .8, rnd(.4, 1.5)), [.5, .46, .38, .5], rnd(.005, .012), 0, 1, rnd(.5, 1), 2.2, 2.5) }
    this.kick(i.heavy || i.killed ? 1 : .6)
  }
  kick(k: number) { if (this.shakeOn) this.shake = Math.max(this.shake, k) }
  trail(v: SoldierView, dt: number) { let t = this.trails.get(v.f); if (!t) { t = new Trail(this.scene); this.trails.set(v.f, t) } t.update(v, dt) }
  drop(f: Fighter) { this.trails.get(f)?.mesh.removeFromParent(); this.trails.delete(f) }
  update(dt: number) { this.sparks.update(dt); this.soft.update(dt); this.blood.update(dt); this.light.intensity *= Math.exp(-22 * dt); this.shake = Math.max(0, this.shake - dt * 5.5) }
}
/** 빠르게 지나간 칼날의 잔상(모션 블러) */
class Trail {
  mesh: T.Mesh; private n = 14; private h: { a: T.Vector3; b: T.Vector3; t: number }[] = []; private time = 0
  constructor(scene: T.Scene) {
    const g = new T.BufferGeometry(), N = this.n * 2; g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('al', new T.BufferAttribute(new Float32Array(N), 1)); const ix: number[] = []; for (let i = 0; i < this.n - 1; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } g.setIndex(ix)
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'attribute float al;varying float a;void main(){a=al;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float a;void main(){gl_FragColor=vec4(vec3(.80,.84,.90),a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh)
  }
  update(v: SoldierView, dt: number) {
    this.time += dt; const up = new T.Vector3(0, 1, 0).applyQuaternion(v.sword.quaternion), a = v.sword.position.clone().addScaledVector(up, .45), b = v.sword.position.clone().addScaledVector(up, 1.0)
    if (v.f.state !== 'active' && v.f.state !== 'recover') this.h.length = 0; else if (v.f.freeze <= 0 && !v.ragdoll) this.h.unshift({ a, b, t: this.time }); this.h = this.h.filter(x => this.time - x.t < .085).slice(0, this.n); this.mesh.visible = this.h.length > 1; if (!this.mesh.visible) return
    const p = this.mesh.geometry.attributes.position as T.BufferAttribute, al = this.mesh.geometry.attributes.al as T.BufferAttribute
    for (let i = 0; i < this.n; i++) { const x = this.h[Math.min(i, this.h.length - 1)], y = this.h[Math.min(i + 1, this.h.length - 1)], sp = x.b.distanceTo(y.b), k = Math.max(0, 1 - (this.time - x.t) / .085) * Math.min(1, sp * 6); p.setXYZ(i * 2, x.a.x, x.a.y, x.a.z); p.setXYZ(i * 2 + 1, x.b.x, x.b.y, x.b.z); al.setX(i * 2, 0); al.setX(i * 2 + 1, i < this.h.length ? .20 * k : 0) } p.needsUpdate = al.needsUpdate = true
  }
}
