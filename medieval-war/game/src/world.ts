import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Obstacle } from './fighter'
import { noiseTex, tex } from './materials'
import { QUALITY, Level } from './perf'
export const BOUND = 11.5
export const SUN = new T.Vector3(-.72, .50, -.42).normalize()
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), UP = V(0, 1, 0)
let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 1664525 + 1013904223) >>> 0; return a + (b - a) * seed / 4294967296 }
const smooth = T.MathUtils.smoothstep
type Mat = 'stone' | 'plaster' | 'timber' | 'thatch' | 'hay' | 'iron' | 'cloth'
/** 텍스처 한 장이 덮는 길이(m) */
const SIZE: Record<Mat, number> = { stone: 3, plaster: 3, timber: 1, thatch: 2, hay: 1.6, iron: .5, cloth: 1 }

/** 재질별로 모아 한 번에 그리는 정적 형상 */
class Batch {
  parts = new Map<Mat, T.BufferGeometry[]>()
  constructor(public m = new T.Matrix4()) { }
  add(mat: Mat, g: T.BufferGeometry, o: { m?: T.Matrix4; uv?: boolean; tint?: number; dirt?: number; eave?: number } = {}) {
    let b = g.index ? g.toNonIndexed() : g.clone(); if (o.m) b.applyMatrix4(o.m); const p = b.attributes.position, n = b.attributes.normal
    if (!o.uv) { const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const f = i - i % 3, ax = Math.abs(n.getX(f)), ay = Math.abs(n.getY(f)), az = Math.abs(n.getZ(f)); const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[i * 2] = u / SIZE[mat]; uv[i * 2 + 1] = v / SIZE[mat] } b.setAttribute('uv', new T.BufferAttribute(uv, 2)) }
    b.applyMatrix4(this.m); const c = new Float32Array(p.count * 3), t = o.tint ?? 1, d = o.dirt ?? .45
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = t * (1 - d * (1 - smooth(y, -.1, 1.1))) * (o.eave ? 1 - .55 * smooth(y, o.eave - 1.0, o.eave) : 1); c[i * 3] = k; c[i * 3 + 1] = k * (.97 + .03 * smooth(y, 0, 1)); c[i * 3 + 2] = k * (.92 + .08 * smooth(y, 0, 1)) }
    b.setAttribute('color', new T.BufferAttribute(c, 3)); for (const k of Object.keys(b.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) b.deleteAttribute(k)
    if (!this.parts.has(mat)) this.parts.set(mat, []); this.parts.get(mat)!.push(b)
  }
  at(x: number, y: number, z: number, ry = 0) { const b = new Batch(this.m.clone().multiply(new T.Matrix4().makeRotationY(ry).setPosition(x, y, z))); b.parts = this.parts; return b }
  box(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, o: Parameters<Batch['add']>[2] = {}) { this.add(mat, new T.BoxGeometry(w, h, d).translate(x, y, z), o) }
  /** 손으로 깎은 듯 조금 비뚤고 결이 길이를 따라가는 각재 */
  beam(a: T.Vector3, b: T.Vector3, w: number, d = w, o: { face?: T.Vector3; tint?: number; round?: boolean; eave?: number } = {}) {
    const L = a.distanceTo(b), g = o.round ? new T.CylinderGeometry(w * .46, w * .54, L, 9, 4) : new T.BoxGeometry(w, L, d, 1, 4, 1), p = g.attributes.position, u = g.attributes.uv, ph = rnd(0, 9), off = rnd(), k = w * .09
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 1.7 + ph) * k); p.setZ(i, p.getZ(i) + Math.cos(y * 1.3 + ph * 2) * k); u.setXY(i, off + u.getX(i) * (o.round ? w * 3 : w), off + (y + L / 2)) }
    g.computeVertexNormals(); const y = b.clone().sub(a).normalize(), z = (o.face ?? (Math.abs(y.z) > .9 ? V(1) : V(0, 0, 1))).clone(), x = y.clone().cross(z).normalize(); z.crossVectors(x, y); const m = new T.Matrix4().makeBasis(x, y, z).setPosition(a.clone().add(b).multiplyScalar(.5)); this.add('timber', g, { m, uv: true, tint: (o.tint ?? 1) * rnd(.8, 1.1), eave: o.eave })
  }
}
const canvas = (w: number, h: number, f: (c: CanvasRenderingContext2D) => void) => { const e = document.createElement('canvas'); e.width = w; e.height = h; f(e.getContext('2d')!); const t = new T.CanvasTexture(e); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t }

function castle(B: Batch, obs: Obstacle[]) {
  const wall = (b: Batch, L: number, h: number, th = 2, side = 1) => {
    b.box('stone', L, h, th, 0, h / 2, 0); b.box('stone', L, .55, th + .5, 0, .27, 0, { tint: .85 }); b.box('stone', L, .22, th + .24, 0, h - .1, 0, { tint: 1.08 })
    for (let x = -L / 2 + .6; x < L / 2 - .3; x += 1.75) { b.box('stone', 1.02, 1.05, .5, x, h + .52, -side * (th / 2 - .15), { tint: rnd(.9, 1.08) }); b.box('stone', 1.12, .14, .62, x, h + 1.1, -side * (th / 2 - .15), { tint: 1.1 }) } b.box('stone', L, .4, .5, 0, h + .2, -side * (th / 2 - .15))
    for (let x = -L / 2 + 2.6; x < L / 2 - 1; x += 5.2) { b.box('iron', .11, 1.2, .1, x, h * .55, -side * (th / 2 + .002), { tint: .05 }); b.box('stone', .5, .16, .16, x, h * .55 + .72, -side * th / 2, { tint: 1.12 }); b.box('stone', .13, 1.4, .1, x - .14, h * .55, -side * th / 2, { tint: 1.08 }); b.box('stone', .13, 1.4, .1, x + .14, h * .55, -side * th / 2, { tint: 1.08 }) }
  }
  const tower = (b: Batch, r: number, h: number, roof: boolean) => {
    const cyl = (r0: number, r1: number, y0: number, y1: number, tint = 1) => { const g = new T.CylinderGeometry(r1, r0, y1 - y0, 32, 1, true).translate(0, (y0 + y1) / 2, 0), u = g.attributes.uv, k = Math.round(2 * Math.PI * r / 3); for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * k, (y0 + u.getY(i) * (y1 - y0)) / 3); b.add('stone', g, { uv: true, tint }) }
    cyl(r * 1.13, r * 1.02, 0, 1.6, .9); cyl(r, r * .97, 1.5, h); cyl(r * .99, r * 1.14, h - .9, h, .8); cyl(r * 1.14, r * 1.14, h, h + .7); b.add('stone', new T.CylinderGeometry(r * 1.1, r * 1.1, .1, 24).translate(0, h + .3, 0), { tint: .7 })
    const N = 14; for (let i = 0; i < N; i++) { const a = i / N * 2 * Math.PI, m = new T.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * r * 1.09, h + 1.15, Math.cos(a) * r * 1.09); b.add('stone', new T.BoxGeometry(r * .27, .95, .38), { m, tint: rnd(.9, 1.1) }); const c = new T.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * r * 1.05, h - 1.0, Math.cos(a) * r * 1.05); b.add('stone', new T.BoxGeometry(.24, .5, .4), { m: c, tint: .85 }) }
    for (const [a, y] of [[Math.PI, h * .42], [Math.PI * 1.25, h * .68], [Math.PI * .75, h * .68]]) { const m = new T.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * r * .975, y, Math.cos(a) * r * .975); b.add('iron', new T.BoxGeometry(.12, 1.2, .1), { m, tint: .05 }); b.add('stone', new T.BoxGeometry(.55, .17, .22).translate(0, .72, 0), { m, tint: 1.12 }) }
    if (roof) { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; b.beam(V(Math.sin(a) * r, h + .4, Math.cos(a) * r), V(Math.sin(a) * r, h + 2.35, Math.cos(a) * r), .18) } const g = new T.CylinderGeometry(.03, r * 1.38, r * 1.7, 28, 10, true).translate(0, h + 1.75 + r * .85, 0), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const k = 1 + (Math.floor((1 - u.getY(i)) * 10.01) % 2 ? .012 : -.012); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); u.setXY(i, u.getX(i) * 8, u.getY(i) * 3) } g.computeVertexNormals(); b.add('thatch', g, { uv: true, tint: .62 }) }
  }
  const Z = 18.5; wall(B.at(-17.5, 0, Z), 25, 7.6); wall(B.at(17.5, 0, Z), 25, 7.6)
  // 성문
  const G = B.at(0, 0, Z), H = 9.6, s = new T.Shape(); s.moveTo(-3.6, 0); s.lineTo(-3.6, H); s.lineTo(3.6, H); s.lineTo(3.6, 0); s.lineTo(1.75, 0); s.lineTo(1.75, 2.5); s.quadraticCurveTo(1.65, 4.0, 0, 4.7); s.quadraticCurveTo(-1.65, 4.0, -1.75, 2.5); s.lineTo(-1.75, 0)
  G.add('stone', new T.ExtrudeGeometry(s, { depth: 4, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -1.7)); const pt = (t: number) => { const a = Math.abs(t), q = 1 - a, e = V((1 - q) * (1 - q) * 1.75 + 2 * (1 - q) * q * 1.65, (1 - q) * (1 - q) * 2.5 + 2 * (1 - q) * q * 4 + q * q * 4.7, 0); e.x *= Math.sign(t) || 1; return e }
  for (let i = 0; i < 15; i++) { const a = pt(-1 + i * 2 / 15), b = pt(-1 + (i + 1) * 2 / 15), c = a.clone().add(b).multiplyScalar(.5), d = b.clone().sub(a), m = new T.Matrix4().makeRotationZ(Math.atan2(d.y, d.x)).setPosition(c.x, c.y, -1.72); G.add('stone', new T.BoxGeometry(d.length() * .97, .55, .26).translate(0, .24, 0), { m, tint: rnd(.95, 1.2) }) }
  for (let y = .25; y < 2.5; y += .5) for (const x of [-1, 1]) G.box('stone', y % 1 < .5 ? .55 : .4, .47, .26, x * (1.75 + (y % 1 < .5 ? .27 : .2)), y, -1.72, { tint: rnd(.95, 1.2) })
  for (let x = -1.6; x < 1.7; x += .32) G.box('iron', .055, 2.6, .055, x, 3.9, -.6, { tint: .5 }); for (let y = 2.8; y < 5; y += .34) G.box('iron', 3.5, .05, .05, 0, y, -.6, { tint: .5 }); for (let x = -1.6; x < 1.7; x += .32) G.add('iron', new T.ConeGeometry(.045, .16, 4).rotateX(Math.PI).translate(x, 2.52, -.6), { tint: .5 })
  G.box('plaster', 3.6, 6, .1, 0, 3, 2.25, { tint: .10 }); G.box('timber', 3.6, .12, 3.6, 0, 4.9, .3, { tint: .4 })
  for (let x = -3; x < 3.2; x += 1.2) { G.box('stone', .32, .5, .6, x, H - .55, -1.9, { tint: .9 }); G.box('stone', .8, .95, .45, x, H + 1.0, -2.05, { tint: rnd(.9, 1.1) }) } G.box('stone', 7.4, .75, .6, 0, H + .1, -2.0)
  tower(B.at(-4.9, 0, Z - .8), 2.3, 11.2, false); tower(B.at(4.9, 0, Z - .8), 2.3, 11.2, false); tower(B.at(27, 0, Z - 1), 3.2, 11.5, true); tower(B.at(-27, 0, Z - 1), 3.2, 12.5, true)
  // 안쪽 큰 탑
  const K = B.at(10, 0, 33); K.box('stone', 12, 19, 11, 0, 9.5, 0, { tint: .92 }); for (let x = -5.6; x < 6; x += 1.6) K.box('stone', .95, 1.1, .5, x, 19.5, -5.4); for (let z = -5; z < 5.6; z += 1.6) for (const x of [-5.8, 5.8]) K.box('stone', .5, 1.1, .95, x, 19.5, z); for (const x of [-3.2, 0, 3.2]) for (const y of [9, 14]) { K.box('iron', .7, 1.7, .1, x, y, -5.5, { tint: .05 }); K.box('stone', 1.1, .2, .3, x, y + .95, -5.5, { tint: 1.1 }) }
  obs.push({ x: 0, z: 21, hx: 30, hz: 2 })
}
function thatch(b: Batch, W: number, D: number, y: number, rh: number, over = .55) {
  // 처마에서 용마루를 넘어 반대쪽까지 이어지는 두꺼운 이엉
  const nx = 26, nz = 18, th = .34, g = new T.PlaneGeometry(1, 1, nx, nz * 2), p = g.attributes.position, u = g.attributes.uv, hw = D / 2 + over, L = W + over * 1.5, ph = rnd(0, 9)
  const bot = (t: number) => y + rh - Math.abs(t) * (rh / (D / 2)) * hw
  for (let j = 0; j <= nz * 2; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i, t = j / nz - 1, x = (i / nx - .5) * L, e = Math.max(0, Math.abs(t) - .93) / .07, sag = -.10 * Math.cos(x / L * Math.PI), nn = Math.sin(x * 2.1 + ph + t * 3) * .025 + Math.sin(x * 5.3 + t * 9 + ph) * .012; p.setXYZ(k, x, bot(t) + th * (1 - .75 * e * e) + sag + nn + .10 * Math.exp(-((t / .06) ** 2)), t * hw + Math.sign(t) * .02); u.setXY(k, x / 2, Math.abs(t) * Math.hypot(hw, rh) / 2) }
  g.computeVertexNormals(); b.add('thatch', g, { uv: true, dirt: .1 })
  const un = g.clone(), q = un.attributes.position; for (let i = 0; i < q.count; i++) { const t = q.getZ(i) / hw; q.setY(i, bot(Math.max(-1, Math.min(1, t))) - .02) } un.index!.array.reverse(); un.computeVertexNormals(); b.add('thatch', un, { uv: true, tint: .32 })
  const edge = (f: (s: number) => [T.Vector3, T.Vector3], n: number) => { const P: number[] = [], U: number[] = []; for (let i = 0; i < n; i++) { const [a, c] = f(i / n), [d, e] = f((i + 1) / n); P.push(...a.toArray(), ...d.toArray(), ...c.toArray(), ...c.toArray(), ...d.toArray(), ...e.toArray()); const s = i / n * 6, r = (i + 1) / n * 6; U.push(s, 0, r, 0, s, .16, s, .16, r, 0, r, .16) } const h = new T.BufferGeometry(); h.setAttribute('position', new T.Float32BufferAttribute(P, 3)); h.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); h.computeVertexNormals(); b.add('thatch', h, { uv: true, tint: .72, dirt: .1 }) }
  const top = (i: number, j: number) => { const k = j * (nx + 1) + i; return V(p.getX(k), p.getY(k), p.getZ(k)) }, low = (i: number, j: number) => { const v = top(i, j); return v.setY(q.getY(j * (nx + 1) + i)) }
  for (const [i, s] of [[0, 0], [nx, 1]]) edge(t => { const j = Math.round((s ? 1 - t : t) * nz * 2); return [low(i, j), top(i, j)] }, nz * 2); for (const [j, s] of [[0, 1], [nz * 2, 0]]) edge(t => { const i = Math.round((s ? 1 - t : t) * nx); return [low(i, j), top(i, j)] }, nx)
}
function house(B: Batch, x: number, z: number, ry: number, W: number, D: number, h: number, rh: number, fires: { smoke: T.Vector3[] }, two = false) {
  const b = B.at(x, 0, z, ry), pl = .45, H = two ? h * 2 - .3 : h, ty = .9
  b.box('stone', W + .14, pl, D + .14, 0, pl / 2, 0, { tint: .9 }); b.box('plaster', W, h - pl, D, 0, (h + pl) / 2, 0, { eave: two ? h : H }); const ox = two ? .35 : 0
  if (two) { b.box('plaster', W + ox, H - h, D + ox * 2, 0, (H + h) / 2, 0, { eave: H, dirt: 0 }); for (let u = -W / 2; u <= W / 2 + .1; u += .7) b.box('timber', .15, .17, D + ox * 2 + .3, u, h - .05, 0, { tint: .7 }) }
  const face = (L: number, d: number, r: number, y0: number, y1: number, door: boolean, gable: boolean) => {
    const f = b.at(Math.sin(r) * d, 0, Math.cos(r) * d, r), n = Math.max(2, Math.round(L / 1.45)), st = L / n, E = { face: V(0, 0, 1), eave: y1, tint: ty }; for (const y of [y0 + .08, y1 - .1]) f.beam(V(-L / 2, y, .02), V(L / 2, y, .02), .19, .15, E)
    for (let i = 0; i <= n; i++) { const u = -L / 2 + i * st; f.beam(V(u, y0, .03), V(u, y1, .03), i % n ? .16 : .23, .15, E) }
    const di = door ? Math.floor(n / 2) : -1; for (let i = 0; i < n; i++) {
      const u0 = -L / 2 + i * st, u1 = u0 + st, m = (y0 + y1) / 2, c = (u0 + u1) / 2
      if (i === di) { f.box('timber', st - .2, 1.95, .08, c, y0 + 1.0, .05, { tint: .55 }); for (let k = 0; k < 5; k++) f.beam(V(u0 + .16 + k * (st - .3) / 4.4, y0 + .05, .10), V(u0 + .16 + k * (st - .3) / 4.4, y0 + 1.95, .10), .19, .04, { face: V(0, 0, 1), tint: .75 }); for (const y of [.45, 1.6]) f.box('iron', st - .3, .06, .02, c, y0 + y, .135); f.add('iron', new T.TorusGeometry(.06, .012, 6, 14).translate(u1 - .3, y0 + 1.05, .15)); f.beam(V(u0, y0 + 2.05, .05), V(u1, y0 + 2.05, .05), .17, .15, E); f.box('stone', st, .16, .5, c, .08, .3); continue }
      f.beam(V(u0, m, .02), V(u1, m, .02), .14, .13, E)
      if ((i + (door ? 0 : 1)) % 2 && L > 3) { f.box('iron', .62, .72, .04, c, m + .48, .02, { tint: .06 }); for (const s of [-1, 1]) { const w = new T.Matrix4().makeRotationY(s * -.9).setPosition(c + s * .36, m + .48, .07); f.add('timber', new T.BoxGeometry(.34, .74, .035).translate(s * .17, 0, 0), { m: w, tint: .85 }) } f.beam(V(c - .4, m + .09, .05), V(c + .4, m + .09, .05), .09, .12, E); f.beam(V(c, m + .1, .03), V(c, m + .85, .03), .05, .05, E) } else { const s = i % 2 ? 1 : -1; f.beam(V(s > 0 ? u0 : u1, y0 + .1, .015), V(s > 0 ? u1 : u0, m, .015), .13, .11, E); if (y1 - m > .8) f.beam(V(s > 0 ? u1 : u0, m, .015), V(s > 0 ? u0 : u1, y1 - .1, .015), .12, .11, E) }
    }
    if (gable) { const s = new T.Shape(); s.moveTo(-L / 2, 0); s.lineTo(L / 2, 0); s.lineTo(0, rh * L / D - .02); s.closePath(); f.add('plaster', new T.ExtrudeGeometry(s, { depth: .1, bevelEnabled: false }).translate(0, y1, -.1), { dirt: 0, eave: y1 + rh + .4 }); const R = rh; f.beam(V(-L / 2, y1, .03), V(0, y1 + R, .03), .18, .14, E); f.beam(V(L / 2, y1, .03), V(0, y1 + R, .03), .18, .14, E); f.beam(V(0, y1, .03), V(0, y1 + R, .03), .16, .12, E); f.beam(V(-L / 4, y1 + R / 2, .03), V(L / 4, y1 + R / 2, .03), .14, .12, E) }
  }
  const PI = Math.PI; for (const [r, door] of [[0, true], [PI, false]] as const) face(W, D / 2, r, pl, two ? h - .1 : h, door, false); for (const r of [PI / 2, -PI / 2]) face(D, W / 2, r, pl, two ? h - .1 : h, false, !two)
  if (two) { for (const r of [0, PI]) face(W + ox, D / 2 + ox, r, h + .05, H, false, false); for (const r of [PI / 2, -PI / 2]) face(D + ox * 2, W / 2 + ox / 2, r, h + .05, H, false, true) }
  const DD = D + (two ? ox * 2 : 0); thatch(b, W + ox, DD, H, rh)
  const cx = W * .28; b.box('stone', .8, H + rh + 1.0, .75, cx, (H + rh + 1.0) / 2, -D * .12, { tint: .75 }); b.box('stone', .95, .16, .9, cx, H + rh + 1.0, -D * .12, { tint: .7 }); fires.smoke.push(V(cx, H + rh + 1.2, -D * .12).applyMatrix4(b.m))
}
function barrel(B: Batch, x: number, z: number, s = 1, lying = false, ry = 0) {
  const g = new T.LatheGeometry([[0, .02], [.255, .02], [.27, 0], [.315, .22], [.335, .42], [.315, .62], [.27, .84], [.255, .81], [0, .80]].map(p => new T.Vector2(p[0], p[1])), 18).scale(s, s, s), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2, u.getY(i) * .9); const m = new T.Matrix4(); if (lying) m.makeRotationZ(Math.PI / 2).setPosition(.42 * s, .33 * s, 0); const b = B.at(x, 0, z, ry); b.add('timber', g, { uv: true, tint: .85, m }); for (const [y, r] of [[.09, .29], [.25, .322], [.60, .322], [.75, .29]]) b.add('iron', new T.CylinderGeometry(r * s + .004, r * s + .004, .042 * s, 18, 1, true).translate(0, y * s, 0), { m, tint: .7 })
}
function crate(B: Batch, x: number, y: number, z: number, s: number, ry: number) { const b = B.at(x, y, z, ry); b.box('timber', s * .94, s * .94, s * .94, 0, s / 2, 0, { tint: .8 }); for (const a of [-1, 1]) for (const c of [-1, 1]) { b.beam(V(a * s / 2, 0, c * s / 2), V(a * s / 2, s, c * s / 2), .07); b.beam(V(-s / 2, a > 0 ? s : 0.03, c * s / 2), V(s / 2, a > 0 ? s : 0.03, c * s / 2), .07); b.beam(V(c * s / 2, a > 0 ? s : 0.03, -s / 2), V(c * s / 2, a > 0 ? s : 0.03, s / 2), .07) } }
function wheel(b: Batch, x: number, y: number, z: number, r: number, m0 = new T.Matrix4()) { const m = m0.clone().multiply(new T.Matrix4().setPosition(x, y, z)), rim = new T.TorusGeometry(r, .055, 6, 28).scale(1, 1, 1.2); b.add('timber', rim, { m, tint: .8 }); b.add('iron', new T.CylinderGeometry(r + .06, r + .06, .10, 28, 1, true).rotateX(Math.PI / 2), { m, tint: .6 }); b.add('timber', new T.CylinderGeometry(.11, .11, .28, 12).rotateX(Math.PI / 2), { m }); for (let i = 0; i < 10; i++) b.add('timber', new T.BoxGeometry(.05, r, .05).translate(0, r / 2, 0).rotateZ(i * .6283), { m }) }
function cart(B: Batch, x: number, z: number, ry: number) {
  const b = B.at(x, 0, z, ry), t = new T.Matrix4().makeRotationZ(-.13).setPosition(0, .78, 0), P = (a: number, c: number, d: number) => V(a, c, d).applyMatrix4(t); for (let i = 0; i < 6; i++) b.beam(P(-1.2, .1, -.55 + i * .22), P(1.2, .1, -.55 + i * .22), .21, .045, { face: UP })
  for (const s of [-1, 1]) { b.beam(P(-1.3, 0, s * .45), P(3.0, 0, s * .38), .09); for (const y of [.3, .55]) b.beam(P(-1.2, y, s * .66), P(1.2, y, s * .66), .16, .035); for (const u of [-1.1, 0, 1.1]) b.beam(P(u, 0, s * .69), P(u, .72, s * .69), .06); wheel(b, 0, .72, s * .84, .66) } b.beam(V(0, .72, -.9), V(0, .72, .9), .09); hay(b, 0, .85, 0, .95, .5, .5)
}
function hay(b: Batch, x: number, y: number, z: number, rx: number, rz: number, h: number) { const g = new T.SphereGeometry(1, 30, 14, 0, 6.2832, 0, Math.PI / 2), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const k = 1 + .10 * Math.sin(p.getX(i) * 7 + p.getZ(i) * 5) * Math.sin(p.getY(i) * 6 + p.getX(i) * 3); p.setXYZ(i, p.getX(i) * rx * k, p.getY(i) * h * k, p.getZ(i) * rz * k); u.setXY(i, u.getX(i) * 4 * rx, u.getY(i) * 1.4) } g.computeVertexNormals(); b.add('hay', g.translate(x, y, z), { uv: true, dirt: .25 }) }
function fence(B: Batch, a: T.Vector3, c: T.Vector3) { const n = Math.max(1, Math.round(a.distanceTo(c) / 1.7)); for (let i = 0; i <= n; i++) { const p = a.clone().lerp(c, i / n); B.beam(p, p.clone().add(V(rnd(-.04, .04), rnd(1.05, 1.25), rnd(-.04, .04))), .13, .13, { round: true, tint: .9 }) } for (const y of [.42, .82]) for (let i = 0; i < n; i++) B.beam(a.clone().lerp(c, (i - .04) / n).add(V(0, y + rnd(-.05, .05), 0)), a.clone().lerp(c, (i + 1.04) / n).add(V(0, y + rnd(-.05, .05), 0)), .10, .06, { round: true }) }
function shed(B: Batch, x: number, z: number, ry: number) {
  const b = B.at(x, 0, z, ry), W = 5.2, D = 3.4; for (const u of [-W / 2, 0, W / 2]) { b.beam(V(u, 0, D / 2), V(u, 2.35, D / 2), .20); b.beam(V(u, 0, -D / 2), V(u, 2.35, -D / 2), .20); b.beam(V(u, 1.7, D / 2), V(u + (u > 0 ? -.6 : .6), 2.3, D / 2), .11) } for (const s of [-1, 1]) b.beam(V(-W / 2 - .2, 2.38, s * D / 2), V(W / 2 + .2, 2.38, s * D / 2), .2); for (let u = -W / 2; u <= W / 2; u += 1.3) b.beam(V(u, 2.4, -D / 2), V(u, 2.4, D / 2), .14)
  for (let i = 0; i < 13; i++) b.beam(V(-W / 2 + i * W / 12.5, .05, -D / 2), V(-W / 2 + i * W / 12.5, 2.3, -D / 2), .40, .05, { face: V(0, 0, 1), tint: .75 }); thatch(b, W, D, 2.45, 1.5, .5)
  // 대장간: 화덕, 모루, 창 걸이
  b.box('stone', 1.5, .85, 1.1, -1.5, .42, -.9); b.box('stone', 1.6, .12, 1.2, -1.5, .88, -.9, { tint: .7 }); b.beam(V(.4, 0, .1), V(.4, .55, .1), .4, .4, { round: true }); b.box('iron', .22, .1, .3, .4, .6, .1, { tint: .6 }); b.box('iron', .13, .12, .2, .4, .7, .1, { tint: .6 }); b.box('iron', .17, .11, .52, .4, .80, .1, { tint: .8 }); b.add('iron', new T.ConeGeometry(.07, .28, 10).rotateX(Math.PI / 2).translate(0, .81, .45).translate(.4, 0, .05), { tint: .8 })
  for (let i = 0; i < 5; i++) { const u = 1.1 + i * .3; b.beam(V(u, .02, -1.05), V(u + .05, 2.15, -1.5), .035, .035, { round: true }); b.add('iron', new T.ConeGeometry(.035, .26, 4).rotateX(-.2).translate(u + .055, 2.27, -1.53), { tint: 1.2 }) } b.beam(V(.9, 1.35, -1.45), V(2.5, 1.35, -1.45), .07)
  return V(-1.5, 1.0, -.9).applyMatrix4(b.m)
}
function brazier(B: Batch, x: number, z: number) { const b = B.at(x, 0, z); for (let i = 0; i < 3; i++) { const a = i * 2.094; b.beam(V(Math.sin(a) * .34, 0, Math.cos(a) * .34), V(Math.sin(a) * .16, .95, Math.cos(a) * .16), .03, .03, { round: true, tint: .25 }) } for (let i = 0; i < 12; i++) { const a = i * .5236, m = new T.Matrix4().makeRotationY(a); b.add('iron', new T.BoxGeometry(.03, .34, .012).rotateX(.28).translate(0, .98, .25), { m, tint: .4 }) } for (const [y, r] of [[.83, .20], [1.13, .30]]) b.add('iron', new T.TorusGeometry(r, .014, 6, 24).rotateX(Math.PI / 2).translate(0, y, 0), { tint: .4 }); for (let i = 0; i < 7; i++) { const a = rnd(0, 6.28); b.beam(V(Math.sin(a) * .16, .86, Math.cos(a) * .16), V(-Math.sin(a) * .13, 1.16, -Math.cos(a) * .13), .07, .07, { round: true, tint: .22 }) } return V(x, 1.02, z) }
function well(B: Batch, x: number, z: number) { const b = B.at(x, 0, z, .4); for (let k = 0; k < 4; k++) for (let i = 0; i < 12; i++) { const a = (i + k * .5) * .5236, m = new T.Matrix4().makeRotationY(a).setPosition(Math.sin(a) * .82, .12 + k * .22, Math.cos(a) * .82); b.add('stone', new T.BoxGeometry(.43 * rnd(.92, 1), .205, .28 * rnd(.9, 1.1)), { m, tint: rnd(.8, 1.15) }) } b.add('iron', new T.CircleGeometry(.72, 20).rotateX(-Math.PI / 2).translate(0, .3, 0), { tint: .04 }); for (const s of [-1, 1]) b.beam(V(s * .82, .5, 0), V(s * .82, 2.2, 0), .15); b.beam(V(-1, 1.55, 0), V(1, 1.55, 0), .12, .12, { round: true }); b.beam(V(-.95, 2.2, 0), V(.95, 2.2, 0), .13); b.add('hay', new T.CylinderGeometry(.085, .085, .5, 12).rotateZ(Math.PI / 2).translate(0, 1.55, 0), { tint: .8 }); thatch(b, 1.8, 1.3, 2.2, .7, .2) }
/** 잎이 진 나무 */
function tree(s: number) {
  seed = s; const G: T.BufferGeometry[] = []; const grow = (a: T.Vector3, d: T.Vector3, L: number, r: number, k: number) => {
    const n = k > 2 ? 3 : 2; let p = a.clone(), e = d.clone(); for (let i = 0; i < n; i++) { const q = p.clone().addScaledVector(e, L / n), r1 = r * (1 - (i + 1) / n * .38), g = new T.CylinderGeometry(r1, r * (1 - i / n * .38), L / n * 1.04, k > 2 ? 8 : k ? 5 : 3, 1, true); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, e)).translate(...p.clone().add(q).multiplyScalar(.5).toArray()); G.push(g.toNonIndexed()); p = q; e = e.clone().add(V(rnd(-.18, .18), rnd(-.02, .12), rnd(-.18, .18))).normalize() }
    if (!k) return; const c = k === 4 ? 4 : 3; for (let i = 0; i < c; i++) { const w = i * 6.283 / c + rnd(-.6, .6), sp = k === 4 ? .75 : .62, x = V(Math.cos(w), 0, Math.sin(w)); grow(p.clone().addScaledVector(e, -L * rnd(0, .22)), e.clone().multiplyScalar(1).addScaledVector(x, sp * rnd(.7, 1.3)).add(V(0, .10, 0)).normalize(), L * rnd(.62, .82), r * .60 * rnd(.8, 1), k - 1) }
  }; grow(V(), V(rnd(-.05, .05), 1, rnd(-.05, .05)).normalize(), 2.4, .20, 4); const g = mergeGeometries(G)!, u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * .5, u.getY(i)); return g
}
const NOISE = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float vn(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}`
export const HAZE = new T.Color(.62, .60, .57)
function sky() {
  return new T.Mesh(new T.SphereGeometry(300, 40, 24), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: 0 }, sun: { value: SUN }, haze: { value: HAZE } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float t;uniform vec3 sun,haze;${NOISE}
    void main(){vec3 n=normalize(d);float y=max(n.y,0.),s=max(dot(n,sun),0.);vec3 c=mix(vec3(.46,.53,.60),vec3(.17,.27,.42),pow(y,.55));vec2 p=n.xz/(y+.16)*.85+vec2(t*.004,0.);float a=fbm(p*1.25+fbm(p*2.4)*.55),l=smoothstep(.36,.68,a),b=fbm(p*1.25+sun.xz*.16+fbm(p*2.4)*.55);
    vec3 cl=mix(vec3(.30,.31,.34),vec3(.86,.80,.72),clamp(.55+(b<a?1.:-1.)*abs(a-b)*4.5,0.,1.));cl+=vec3(1.,.72,.42)*pow(s,7.)*.55;c=mix(c,cl,l*.9);c+=vec3(1.,.76,.48)*(pow(s,350.)*7.*(1.-l*.8)+pow(s,18.)*.38);c=mix(haze+vec3(.42,.24,.08)*pow(s,4.)*.9,c,smoothstep(-.01,.24,n.y));gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` }))
}
/** 낮음·보통 화질(LITE)에서는 무광 재질의 주변 반사를 하늘·땅 두 색의 근사로 바꾼다 */
const IBL = (extra = '') => `#ifdef LITE
  irradiance += PI*mix(vec3(.080,.068,.055),vec3(.43,.46,.49),inverseTransformDirection(geometryNormal,viewMatrix).y*.5+.5);${extra}
#else
  #include <lights_fragment_maps>
#endif`
const lite = <M extends T.MeshStandardMaterial>(m: M) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', IBL()) }; m.customProgramCacheKey = () => 'lite'; return m }
export async function buildWorld(scene: T.Scene, R: T.WebGLRenderer) {
  const still: T.Object3D[] = [], obs: Obstacle[] = [], fires: T.Vector3[] = [], smoke: T.Vector3[] = [], B = new Batch(), D = 'textures/', wind = { value: 0 }
  castle(B, obs)
  const F = { smoke }; house(B, 17.2, 7.5, -Math.PI / 2 + .12, 7.2, 4.8, 2.7, 2.7, F, true); house(B, 17.6, -2.6, -Math.PI / 2 - .06, 6.4, 4.6, 2.6, 2.5, F); house(B, 15.5, -13.5, -Math.PI / 4, 7.0, 4.8, 2.7, 2.7, F, true); house(B, -20.5, 10.2, Math.PI / 2 - .25, 6.2, 4.4, 2.5, 2.5, F); house(B, -13.5, -19, .5, 6.5, 4.6, 2.6, 2.6, F)
  const forge = shed(B, -14.6, 1.6, Math.PI / 2 - .05); fires.push(forge, brazier(B, 3.6, 12.4), brazier(B, -3.6, 12.4)); obs.push({ x: 3.6, z: 12.4, r: .4 }, { x: -3.6, z: 12.4, r: .4 })
  cart(B, 10.4, 6.2, 2.2); obs.push({ x: 10.4, z: 6.2, r: 1.25 }); well(B, -9.4, 8.0); obs.push({ x: -9.4, z: 8, r: 1.05 })
  for (const [x, z, l, r] of [[11.5, -.2, 0, 0], [11.9, .6, 0, 0], [11.2, .5, 0, 0], [10.9, -6.0, 1, .8], [-10.6, -5.3, 0, 0], [-11.2, -4.7, 0, 0]]) { barrel(B, x, z, 1.05, !!l, r); obs.push({ x, z, r: .38 }) }
  crate(B, -11.6, 0, -6.1, .75, .3); crate(B, -10.9, 0, -6.9, .62, .9); crate(B, -11.5, .76, -6.1, .5, 1); obs.push({ x: -11.3, z: -6.4, r: .75 }); hay(B, 11.6, 0, -9.4, 1.9, 1.7, 1.7); hay(B, -12.6, 0, 6.0, 1.3, 1.1, .7)
  // 훈련용 말뚝 과녁
  for (const [x, z] of [[8.6, 10.6], [7.0, 11.6]]) { B.beam(V(x, 0, z), V(x, 1.85, z), .17, .17, { round: true }); B.beam(V(x - .55, 1.38, z), V(x + .55, 1.38, z), .09, .09, { round: true }); B.add('hay', new T.CylinderGeometry(.21, .17, .72, 14).translate(x, 1.14, z), { tint: .9 }); obs.push({ x, z, r: .25 }) }
  const ring = (a0: number, a1: number, r = 13) => { const n = Math.round(Math.abs(a1 - a0) * r / 3.4); for (let i = 0; i < n; i++) { const p = (k: number) => { const a = a0 + (a1 - a0) * k / n; return V(Math.sin(a) * r, 0, Math.cos(a) * r) }; fence(B, p(i), p(i + 1)) } }; ring(2.35, 3.0); ring(3.35, 4.2); ring(4.95, 5.2); ring(1.75, 2.0)
  fence(B, V(-24, 0, 4), V(-24, 0, -16)); fence(B, V(6, 0, -25), V(-10, 0, -27)); fence(B, V(6, 0, -25), V(16, 0, -22))
  // 멀리 보이는 교회
  const ch = B.at(-34, 1, -58, .5); ch.box('stone', 7, 7, 16, 0, 3.5, 0); { const s = new T.Shape(); s.moveTo(-4, 0); s.lineTo(4, 0); s.lineTo(0, 5.5); ch.add('thatch', new T.ExtrudeGeometry(s, { depth: 16.4, bevelEnabled: false }).translate(0, 7, -8.2), { tint: .6 }) } ch.box('stone', 5, 15, 5, 0, 7.5, 10); ch.add('thatch', new T.ConeGeometry(3.6, 9, 4).rotateY(Math.PI / 4).translate(0, 19.5, 10), { tint: .5 })
  for (const [x, z, r] of [[14, -52, .3], [26, -48, -.4], [-8, -60, 1]]) house(B, x, z, r, 7, 5, 2.7, 2.9, { smoke: [] })

  const std = (n: string, o: T.MeshStandardMaterialParameters = {}) => lite(new T.MeshStandardMaterial({ map: tex(D + n + '_c.jpg', true), normalMap: tex(D + n + '_n.jpg'), roughnessMap: tex(D + n + '_r.jpg'), roughness: 1, vertexColors: true, ...o }))
  const M: Record<Mat, T.Material> = { stone: std('stone', { normalScale: new T.Vector2(1.3, 1.3), color: 0xf4ead8 }), plaster: std('plaster', { color: 0xe8dcc6 }), timber: std('timber', { color: 0xb9a894 }), thatch: std('thatch', { side: T.DoubleSide, normalScale: new T.Vector2(1.3, 1.3) }), hay: std('hay'), iron: new T.MeshStandardMaterial({ map: tex(D + 'steel_c.jpg', true), roughnessMap: tex(D + 'steel_r.jpg'), color: 0x6a6460, metalness: .85, roughness: 1.3, vertexColors: true }), cloth: new T.MeshStandardMaterial() }
  for (const [k, l] of B.parts) { const m = new T.Mesh(mergeGeometries(l)!, M[k]); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; still.push(m); scene.add(m) }

  // --- 땅
  const hill = (x: number, z: number) => { const r = Math.hypot(x, z), k = smooth(r, 30, 120); return k * (9 * Math.sin(x * .021 + 1) * Math.cos(z * .025) + 7 * Math.sin(x * .045 + z * .03) + 9) + smooth(r, 13.5, 24) * (.12 * Math.sin(x * .9) * Math.cos(z * .8)) }
  const gg = new T.PlaneGeometry(420, 420, 140, 140).rotateX(-Math.PI / 2), gp = gg.attributes.position; for (let i = 0; i < gp.count; i++) { const w = (v: number) => Math.sign(v) * Math.pow(Math.abs(v) / 210, 1.7) * 210, x = w(gp.getX(i)), z = w(gp.getZ(i)); gp.setXYZ(i, x, hill(x, z), z) } gg.computeVertexNormals(); const gu = gg.attributes.uv; for (let i = 0; i < gu.count; i++) gu.setXY(i, gp.getX(i) / 4, gp.getZ(i) / 4)
  const ground = new T.MeshStandardMaterial({ map: tex(D + 'mud_c.jpg', true), normalMap: tex(D + 'mud_n.jpg'), roughnessMap: tex(D + 'mud_r.jpg'), roughness: 1, normalScale: new T.Vector2(1.5, 1.5) })
  // 풀·웅덩이·젖은 곳의 분포는 한 번만 계산해 텍스처로 굽는다
  const AREA = 96, mask = new T.WebGLRenderTarget(1024, 1024, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, depthBuffer: false }); mask.texture.anisotropy = 4
  { const c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new T.Scene(), m = new T.ShaderMaterial({ depthTest: false, vertexShader: `varying vec2 vW;void main(){vW=(uv-.5)*${AREA}.;gl_Position=vec4(position.xy,0.,1.);}`, fragmentShader: `varying vec2 vW;${NOISE}void main(){float n=fbm(vW*.55),r=length(vW),path=smoothstep(3.6,1.6,abs(vW.x+sin(vW.y*.13)*1.6+n))*step(vW.y,0.),k=smoothstep(.42,.60,n+smoothstep(9.,17.,r)*.42-.22-path*.6),w=fbm(vW*.42+31.);gl_FragColor=vec4(k,smoothstep(.60,.70,w)*(1.-k)*smoothstep(17.,13.,r),smoothstep(.52,.62,w)*(1.-k),1.);}` }); sc.add(new T.Mesh(new T.PlaneGeometry(2, 2), m)); R.setRenderTarget(mask); R.render(sc, c); R.setRenderTarget(null); m.dispose() }
  ground.onBeforeCompile = s => {
    s.uniforms.gMap = { value: tex(D + 'grass_c.jpg', true) }; s.uniforms.gNor = { value: tex(D + 'grass_n.jpg') }; s.uniforms.gMask = { value: mask.texture }; s.uniforms.uNoise = { value: noiseTex }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position.xz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;uniform sampler2D gMap,gNor,gMask,uNoise;float gK,gP;')
      .replace('#include <map_fragment>', `{float r=length(vW),n=texture2D(uNoise,vW*.034).r;vec4 k=texture2D(gMask,vW/${AREA}.+.5);gK=mix(k.r,1.,smoothstep(34.,46.,r));gP=k.g;
        #ifdef LITE
        vec3 a=texture2D(map,vMapUv).rgb,b=texture2D(gMap,vMapUv*1.7).rgb;
        #else
        vec3 a=mix(texture2D(map,vMapUv).rgb,texture2D(map,vMapUv.yx*.37+.3).rgb,.45),b=mix(texture2D(gMap,vMapUv*1.7).rgb,texture2D(gMap,vMapUv.yx*.31).rgb,.4);
        #endif
        a*=mix(.95,.40,k.b*step(r,46.));
        vec3 far=mix(vec3(.105,.115,.05),vec3(.15,.12,.06),smoothstep(.4,.6,texture2D(uNoise,vW*.0022).g));diffuseColor.rgb*=mix(a*.92,mix(b*(.6+.7*n),far,smoothstep(25.,70.,r)),gK);}`)
      .replace('#include <roughnessmap_fragment>', '#ifdef LITE\nfloat roughnessFactor=.85;\n#else\n#include <roughnessmap_fragment>\n#endif\nroughnessFactor=mix(mix(max(roughnessFactor,.62),.95,gK),.08,gP);')
      .replace('#include <normal_fragment_maps>', `{vec3 m=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
#ifndef LITE
vec3 g=texture2D(gNor,vNormalMapUv*1.7).xyz*2.-1.;m=mix(m,g,gK);
#endif
m.xy*=normalScale*(1.-gP);normal=normalize(tbn*m);}`).replace('#include <lights_fragment_maps>', IBL('if(gP>.02)radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);'))
  }
  const gm = new T.Mesh(gg, ground); gm.receiveShadow = true; gm.renderOrder = 1; // 다른 물체에 가려진 땅은 그리지 않는다
  scene.add(gm)
  // --- 풀포기와 흩어진 지푸라기
  const blade = () => { const P: number[] = [], C: number[] = []; for (let i = 0; i < 11; i++) { const a = rnd(0, 6.28), r = rnd(0, .10), h = rnd(.10, .30), l = rnd(.03, .15), x = Math.cos(a) * r, z = Math.sin(a) * r, w = .006, c = rnd(.7, 1.2); P.push(x - w, 0, z, x + w, 0, z, x + Math.cos(a) * l, h, z + Math.sin(a) * l); for (const k of [.35, .35, 1]) C.push(.20 * c * k, .21 * c * k, .085 * c * k) } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(P.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); return g }
  const sway = (m: T.MeshStandardMaterial, k: string) => { m.onBeforeCompile = s => { s.uniforms.uT = wind; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${k}`) }; m.customProgramCacheKey = () => k; return m }
  const N = 5200, order = 7919, gr = new T.InstancedMesh(blade(), sway(new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: .9 }), 'transformed.x+=sin(uT*1.8+instanceMatrix[3].x*1.3+instanceMatrix[3].z)*.10*position.y;'), N), o = new T.Object3D(); for (let i = 0; i < N; i++) { const a = rnd(0, 6.283), r = i % 5 ? Math.sqrt(rnd(.16, 1)) * 29 : rnd(9.5, 13); o.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); o.position.y = hill(o.position.x, o.position.z); o.rotation.y = rnd(0, 6.28); o.scale.setScalar(rnd(.6, 1.5) * (r < 11 ? .6 : 1)); if (Math.abs(o.position.x) < 3 && o.position.z < 0 || o.position.z > 16) o.scale.setScalar(.001); o.updateMatrix(); gr.setMatrixAt(i * order % N, o.matrix) } gr.receiveShadow = true; scene.add(gr)
  const st = new T.InstancedMesh(new T.BoxGeometry(.005, .003, .17), new T.MeshStandardMaterial({ color: 0x9a8452, roughness: .9 }), 900); for (let i = 0; i < 900; i++) { const a = rnd(0, 6.28), k = i % 3, c = [[0, 0, 12], [11, -8, 4], [10, 6, 3.4]][k], r = Math.sqrt(rnd()) * c[2]; o.scale.setScalar(rnd(.6, 1.4)); o.position.set(c[0] + Math.sin(a) * r, .006, c[1] + Math.cos(a) * r); o.rotation.set(rnd(-.05, .05), rnd(0, 6.28), 0); o.updateMatrix(); st.setMatrixAt(i, o.matrix) } st.receiveShadow = true; scene.add(st)
  // --- 나무
  const spots = [[-19, -9, 1.25], [-22, 1, 1.05], [23, -18, 1.3], [4, -32, 1.35], [-26, -24, 1.4], [30, 2, 1.2], [-34, 8, 1.3], [18, -36, 1.2], [-14, -40, 1.3], [36, -30, 1.5], [-44, -20, 1.5], [-3, -48, 1.3], [44, -8, 1.4], [30, -52, 1.6], [-50, -44, 1.6], [-22, -52, 1.2]], bark = new T.MeshStandardMaterial({ map: tex(D + 'timber_c.jpg', true), normalMap: tex(D + 'timber_n.jpg'), color: 0x8a7c6c, roughness: .95 })
  for (let v = 0; v < 3; v++) { const l = spots.filter((_, i) => i % 3 === v), m = new T.InstancedMesh(tree(11 + v * 5), bark, l.length); l.forEach(([x, z, s], i) => { o.position.set(x, hill(x, z) - .1, z); o.rotation.set(0, i * 2 + v, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix) }); m.castShadow = true; still.push(m); m.frustumCulled = false; scene.add(m) }
  // --- 깃발
  const flag = canvas(256, 512, c => { const hg = (x: number, y: number, a: string) => { c.fillStyle = a; c.fillRect(x, y, 128, 256) }; hg(0, 0, '#7d1a16'); hg(128, 256, '#7d1a16'); hg(128, 0, '#b8913c'); hg(0, 256, '#b8913c'); const tw = (x: number, y: number, a: string) => { c.fillStyle = a; c.fillRect(x - 26, y + 20, 52, 58); for (const k of [-32, -7, 18]) c.fillRect(x + k, y, 15, 26); c.fillStyle = '#1c130c'; c.fillRect(x - 6, y + 46, 12, 32) }; tw(64, 90, '#c9a24a'); tw(192, 346, '#c9a24a'); tw(192, 90, '#7d1a16'); tw(64, 346, '#7d1a16'); c.globalAlpha = .16; for (let i = 0; i < 900; i++) { c.fillStyle = i % 2 ? '#000' : '#a98'; c.fillRect(Math.random() * 256, Math.random() * 512, 3, Math.random() * 60) } })
  const banner = (x: number, y: number, z: number, ry: number, w: number, h: number, side: boolean) => { const g = new T.PlaneGeometry(w, h, 12, 18).translate(side ? w / 2 : 0, -h / 2, 0), k = side ? 'float q=position.x;' : 'float q=-position.y*.45;', m = sway(new T.MeshStandardMaterial({ map: flag, normalMap: tex(D + 'linen_n.jpg', false, 3), side: T.DoubleSide, roughness: .92 }), k + 'transformed.z+=sin(position.x*3.+position.y*1.6-uT*3.4)*.10*q;transformed.y-=q*q*.05;'); const f = new T.Mesh(g, m); f.position.set(x, y, z); f.rotation.y = ry; f.castShadow = f.receiveShadow = true; still.push(f); scene.add(f) }
  for (const s of [-1, 1]) banner(s * 2.62, 8.2, 16.62, 0, 1.15, 3.1, false); banner(-14, 6.9, 17.38, 0, 1.3, 3.4, false); banner(14, 6.9, 17.38, 0, 1.3, 3.4, false)
  { const P = new Batch(); for (const [x, y, z, h] of [[4.9, 11.4, 17.7, 4], [-4.9, 11.4, 17.7, 4], [-8, 0, 12.8, 5]]) { P.beam(V(x, y, z), V(x, y + h, z), .09, .09, { round: true }); banner(x + .05, y + h - .05, z, .5, 1.7, 1.1, true) } const m = new T.Mesh(mergeGeometries(P.parts.get('timber')!)!, M.timber); m.castShadow = true; still.push(m); scene.add(m) }
  // --- 불꽃
  const fm = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: wind }, vertexShader: 'uniform float uT;varying vec2 u;varying float s;void main(){u=uv;s=instanceMatrix[3].x*3.;vec4 m=viewMatrix*vec4(instanceMatrix[3].xyz,1.);m.xy+=vec2(position.x*.62,position.y*.95+.36)*instanceMatrix[0].x;gl_Position=projectionMatrix*m;}', fragmentShader: `uniform float uT;varying vec2 u;varying float s;${NOISE}void main(){vec2 p=u;p.x+=(fbm(vec2(p.x*3.+s,p.y*2.6-uT*2.6))-.48)*.55*p.y;float w=mix(.36,.02,pow(p.y,.8)),a=smoothstep(w,w*.25,abs(p.x-.5))*smoothstep(0.,.10,p.y);a*=smoothstep(.12,.62,fbm(vec2(p.x*5.+s,p.y*3.5-uT*3.4))+.62-p.y*.75);vec3 c=mix(vec3(2.6,.55,.06),vec3(4.2,2.3,.75),smoothstep(.25,.95,a*(1.15-p.y)));gl_FragColor=vec4(c*a,a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` }), fl = new T.InstancedMesh(new T.PlaneGeometry(1, 1), fm, fires.length); fires.forEach((p, i) => { o.position.copy(p); o.rotation.set(0, 0, 0); o.scale.setScalar(i ? 1 : .8); o.updateMatrix(); fl.setMatrixAt(i, o.matrix) }); fl.frustumCulled = false; fl.renderOrder = 4; scene.add(fl)
  const lamps = fires.map((p, i) => { const l = new T.PointLight(0xff8a3c, 9, 9, 1.8); l.position.copy(p).add(V(i ? 0 : .5, .5, 0)); scene.add(l); return l })
  // --- 하늘과 반사: 금속에 실제 주변 색이 비친다
  const dome = sky(), es = new T.Scene(), d2 = sky(); es.add(d2, new T.Mesh(new T.CircleGeometry(290, 32).rotateX(-Math.PI / 2).translate(0, -1.4, 0), new T.MeshBasicMaterial({ color: new T.Color(.085, .068, .048) }))); { const w = new T.Mesh(new T.CylinderGeometry(24, 24, 7, 40, 1, true, -1.2, 2.4).translate(0, 2, 0), new T.MeshBasicMaterial({ color: new T.Color(.15, .135, .115), side: T.BackSide })); es.add(w) }
  const pm = new T.PMREMGenerator(R), tm = R.toneMapping; R.toneMapping = T.NoToneMapping; scene.environment = pm.fromScene(es, .015, .1, 400).texture; R.toneMapping = tm; pm.dispose(); { const rt = new T.WebGLCubeRenderTarget(1024, { type: T.HalfFloatType }), cc = new T.CubeCamera(.1, 400, rt), sc = new T.Scene(); sc.add(dome); R.toneMapping = T.NoToneMapping; cc.update(R, sc); R.toneMapping = tm; scene.background = rt.texture } scene.fog = new T.FogExp2(HAZE, .0115)
  return { obs, fires, smoke, still, quality(l: Level) { const Q = QUALITY[l]; gr.count = Math.floor(N * Q.grass); for (const m of [ground, M.stone, M.plaster, M.timber, M.thatch, M.hay]) { if (l !== 'high') m.defines!.LITE = ''; else delete m.defines!.LITE; m.needsUpdate = true } lamps.forEach((l, i) => l.visible = i < Q.lamps) }, update(t: number, _dt: number) { wind.value = t; lamps.forEach((l, i) => l.intensity = 8 + Math.sin(t * 13 + i * 5) * 1.3 + Math.sin(t * 23.7 + i) * 1.1 + Math.sin(t * 5.1) * .8) } }
}
