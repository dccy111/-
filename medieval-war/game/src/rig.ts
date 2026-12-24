import { Quaternion as Q, Vector3 as V, Matrix4, MathUtils } from 'three'

/** 관절의 기준(rest) 회전은 모두 단위 회전이고, 위치만 있다. */
export interface RestBone { name: string; parent: number; pos: V }

/** 상체와 검의 자세. 좌표는 몸 기준(+Z 정면, +X 왼쪽, Y 위) */
export interface UpperPose { g: V; q: Q; yaw: number; pitch: number; roll: number; crouch: number; fwd: number }
export const mkPose = (g: number[], blade: number[], edge: number[], yaw = 0, pitch = 0, roll = 0, crouch = 0.05, fwd = 0): UpperPose =>
  ({ g: new V(...g), q: swordQuat(new V(...blade), new V(...edge)), yaw, pitch, roll, crouch, fwd })
export const clonePose = (p: UpperPose): UpperPose => ({ ...p, g: p.g.clone(), q: p.q.clone() })
export function mixPose(a: UpperPose, b: UpperPose, t: number, o: UpperPose) {
  o.g.lerpVectors(a.g, b.g, t); o.q.slerpQuaternions(a.q, b.q, t)
  o.yaw = a.yaw + (b.yaw - a.yaw) * t; o.pitch = a.pitch + (b.pitch - a.pitch) * t; o.roll = a.roll + (b.roll - a.roll) * t
  o.crouch = a.crouch + (b.crouch - a.crouch) * t; o.fwd = a.fwd + (b.fwd - a.fwd) * t
  return o
}
const M = new Matrix4(), t1 = new V(), t2 = new V(), t3 = new V()
/** 첫 축을 정확히 맞추고 둘째 축은 직교화한 좌표계 */
export function basis(x: V, y: V, o = new Q()) {
  t1.copy(x).normalize(); t2.copy(y).addScaledVector(t1, -y.dot(t1))
  if (t2.lengthSq() < 1e-8) t2.set(t1.y, -t1.x, 0.01).addScaledVector(t1, -t2.dot(t1))
  t2.normalize(); t3.crossVectors(t1, t2)
  return o.setFromRotationMatrix(M.makeBasis(t1, t2, t3))
}
/** 검: 날 방향 = +Y, 칼날(베는 쪽) = +Z */
export function swordQuat(blade: V, edge: V) {
  const y = blade.clone().normalize(), z = edge.clone().addScaledVector(y, -edge.dot(y)).normalize(), x = new V().crossVectors(y, z)
  return new Q().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z))
}
export const yawQ = (a: number, o = new Q()) => o.setFromAxisAngle(UP, a)
const UP = new V(0, 1, 0), X = new V(1, 0, 0), Z = new V(0, 0, 1)

export interface RigInput {
  root: V; yaw: number; pose: UpperPose; pelvisY: number; sway: V
  /** 발목이 아니라 발바닥 기준 월드 위치 */
  feet: { pos: V; pitch: number; yaw: number }[]
  look: V | null; lean: V; flinch: V; breath: number
}

export class Rig {
  n: number; idx: Record<string, number> = {}
  wq: Q[]; wp: V[]; lq: Q[]; prevQ: Q[]; hips = new V(); prevHips = new V()
  sword = { pos: new V(), q: new Q() }; prevSword = { pos: new V(), q: new Q() }
  hilt = new V(); tip = new V()
  private off: V[]; private rb: Record<string, Q> = {}
  constructor(public rest: RestBone[], public blade = 0.93) {
    this.n = rest.length; rest.forEach((b, i) => (this.idx[b.name] = i))
    const mk = () => rest.map(() => new Q())
    this.wq = mk(); this.lq = mk(); this.prevQ = mk(); this.wp = rest.map(b => b.pos.clone())
    this.off = rest.map(b => b.parent < 0 ? new V() : b.pos.clone().sub(rest[b.parent].pos))
    const r = (n: string) => rest[this.idx[n]].pos
    for (const s of ['L', 'R']) {
      const sh = r('UpArm' + s), el = r('ForeArm' + s), wr = r('Hand' + s), hip = r('Thigh' + s), kn = r('Shin' + s), an = r('Foot' + s)
      const mid = sh.clone().add(wr).multiplyScalar(.5), bend = el.clone().sub(mid)
      this.rb['u' + s] = basis(el.clone().sub(sh), bend).invert(); this.rb['f' + s] = basis(wr.clone().sub(el), bend).invert()
      this.rb['t' + s] = basis(kn.clone().sub(hip), Z).invert(); this.rb['s' + s] = basis(an.clone().sub(kn), Z).invert()
      const h = r('F31' + s).clone().sub(wr), l = r('F21' + s).clone().sub(r('F51' + s))
      this.rb['h' + s] = basis(l, h).invert()
    }
  }
  p(n: string) { return this.wp[this.idx[n]] }
  private set(n: string, q: Q) { this.wq[this.idx[n]].copy(q); return this }
  private place(n: string) {
    const i = this.idx[n], p = this.rest[i].parent
    return this.wp[i].copy(this.off[i]).applyQuaternion(this.wq[p]).add(this.wp[p])
  }
  private len(a: string, b: string) { return this.rest[this.idx[a]].pos.distanceTo(this.rest[this.idx[b]].pos) }
  private ik(a: V, c: V, l1: number, l2: number, pole: V, out: V) {
    const d = c.clone().sub(a); let L = d.length(); const mx = (l1 + l2) * .9985
    if (L > mx) { d.multiplyScalar(mx / L); L = mx; c.copy(a).add(d) }
    d.normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0))
    const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize()
    return out.copy(a).addScaledVector(d, x).addScaledVector(p, h)
  }
  save() { this.lq.forEach((q, i) => this.prevQ[i].copy(q)); this.prevHips.copy(this.hips); this.prevSword.pos.copy(this.sword.pos); this.prevSword.q.copy(this.sword.q) }

  solve(I: RigInput) {
    const { pose: P } = I, f = yawQ(I.yaw), world = (v: V) => v.applyQuaternion(f), e = new Q()
    const rot = (yaw: number, pitch: number, roll: number) => {
      const q = f.clone().multiply(yawQ(yaw)); q.multiply(e.setFromAxisAngle(X, pitch)); return q.multiply(e.setFromAxisAngle(Z, roll)).clone()
    }
    // --- 골반과 척추
    const lp = I.lean.z, lr = -I.lean.x, F = I.flinch
    this.hips.copy(I.root).add(world(new V(I.sway.x, 0, P.fwd * .6 + I.sway.z))); this.hips.y = I.pelvisY
    this.wp[0].copy(this.hips)
    this.set('Hips', rot(P.yaw * .32 + F.y * .2, P.pitch * .15 + lp * .35 + F.x * .15, P.roll * .3 + lr * .4))
    this.place('Spine'); this.set('Spine', rot(P.yaw * .5 + F.y * .4, P.pitch * .4 + lp * .6 + F.x * .4, P.roll * .5 + lr * .6))
    this.place('Spine1'); this.set('Spine1', rot(P.yaw * .74 + F.y * .7, P.pitch * .7 + lp * .8 + F.x * .7, P.roll * .75 + lr * .8))
    this.place('Chest'); const chest = rot(P.yaw + F.y, P.pitch + lp + F.x + I.breath, P.roll + lr + F.z); this.set('Chest', chest)
    this.place('Neck')
    // --- 시선
    let hy = 0, hp = 0
    if (I.look) { const d = I.look.clone().sub(this.p('Neck')); hy = MathUtils.clamp(wrap(Math.atan2(d.x, d.z) - I.yaw), -1.15, 1.15); hp = MathUtils.clamp(-Math.atan2(d.y - .1, Math.hypot(d.x, d.z)), -.6, .5) }
    const cy = P.yaw + F.y
    this.set('Neck', rot(cy + (hy - cy) * .5, (P.pitch + lp) * .5 + hp * .4 + F.x, P.roll * .4)); this.place('Head'); this.set('Head', rot(cy + (hy - cy) * .92 + F.y * .5, hp * .9 + F.x * 1.3, P.roll * .15 + F.z * .6))
    // --- 검과 팔
    const bob = I.pelvisY - (this.rest[0].pos.y - .05)
    const g = world(P.g.clone()).add(I.root); g.y += bob; const push = world(new V(F.y * .10, 0, -Math.abs(F.x) * .12)); g.add(push)
    const sq = f.clone().multiply(P.q), blade = new V(0, 1, 0).applyQuaternion(sq)
    for (const s of ['R', 'L']) { const c = 'Clav' + s; this.place(c) }
    const reach = this.len('UpArmR', 'ForeArmR') + this.len('ForeArmR', 'HandR') + .06
    const clavR = chest.clone(), clavL = chest.clone()
    // 팔을 들면 쇄골도 따라 올라간다
    for (const [s, q, sg] of [['R', clavR, -1], ['L', clavL, 1]] as const) {
      const up = MathUtils.clamp((g.y - this.p('Clav' + s).y + .05) * 1.1, 0, .45), fw = MathUtils.clamp(.32 - (s === 'R' ? 0 : .02), 0, .4)
      q.multiply(e.setFromAxisAngle(UP, -sg * fw * .8)).multiply(e.setFromAxisAngle(Z, sg * up)); this.set('Clav' + s, q); this.place('UpArm' + s)
    }
    const shR = this.p('UpArmR'), dv = g.clone().sub(shR); if (dv.length() > reach) g.copy(shR).add(dv.setLength(reach))
    const lg0 = g.clone().addScaledVector(blade, -.155), dl = lg0.clone().sub(this.p('UpArmL')); if (dl.length() > reach) g.sub(dl.clone().sub(dl.clone().setLength(reach)))
    this.sword.pos.copy(g); this.sword.q.copy(sq)
    this.hilt.copy(g).addScaledVector(blade, .09); this.tip.copy(g).addScaledVector(blade, .09 + this.blade)
    for (const s of ['R', 'L']) {
      const sg = s === 'R' ? -1 : 1, G = g.clone().addScaledVector(blade, s === 'R' ? 0 : -.155), a = this.p('UpArm' + s)
      const l1 = this.len('UpArm' + s, 'ForeArm' + s), l2 = this.len('ForeArm' + s, 'Hand' + s)
      const hi = MathUtils.smoothstep(G.y - a.y, -.12, .28), pole = new V(sg * (.75 + .25 * hi), -.9 + 1.0 * hi, -.25 + .75 * hi).applyQuaternion(chest)
      const el = this.wp[this.idx['ForeArm' + s]], wr = new V(), hd = G.clone().sub(a).normalize(), hq = new Q()
      const rh = this.rest, wrR = rh[this.idx['Hand' + s]].pos, k = rh[this.idx['F31' + s]].pos.clone().sub(wrR)
      const lat = rh[this.idx['F21' + s]].pos.clone().sub(rh[this.idx['F51' + s]].pos).normalize()
      const palm = new V().crossVectors(lat, k).normalize().multiplyScalar(s === 'L' ? 1 : -1) // 손바닥 쪽
      const gl = k.clone().multiplyScalar(.86).addScaledVector(palm, .030)
      for (let it = 0; it < 3; it++) {
        // 손목이 꺾이지 않게 손의 축을 팔뚝 방향에 맞춘다. 검은 손바닥을 비스듬히 지난다
        const ax = blade.clone().addScaledVector(hd, -.28); hq.copy(basis(ax, hd)).multiply(this.rb['h' + s])
        wr.copy(gl).applyQuaternion(hq).negate().add(G); this.ik(a, wr, l1, l2, pole, el); hd.copy(wr).sub(el).normalize()
      }
      const bend = el.clone().sub(a.clone().add(wr).multiplyScalar(.5)); if (bend.lengthSq() < 1e-6) bend.copy(pole)
      const uq = basis(el.clone().sub(a), bend).multiply(this.rb['u' + s]).clone(), fq = basis(wr.clone().sub(el), bend).multiply(this.rb['f' + s]).clone()
      this.set('UpArm' + s, uq).set('ForeArm' + s, fq)
      // 팔뚝 비틀림의 절반을 나눠 준다
      const fd = wr.clone().sub(el).normalize(), rel = hq.clone().multiply(fq.clone().invert()), tw = new Q(fd.x * (rel.x * fd.x + rel.y * fd.y + rel.z * fd.z), fd.y * (rel.x * fd.x + rel.y * fd.y + rel.z * fd.z), fd.z * (rel.x * fd.x + rel.y * fd.y + rel.z * fd.z), rel.w).normalize()
      this.set('Twist' + s, new Q().slerp(tw, .6).multiply(fq)); this.place('Twist' + s)
      this.wp[this.idx['Hand' + s]].copy(wr); this.set('Hand' + s, hq)
      this.set('Pauld' + s, this.wq[this.idx['Clav' + s]].clone().slerp(uq, .5)); this.place('Pauld' + s)
      this.set('Elbow' + s, uq.clone().slerp(fq, .5)); this.place('Elbow' + s)
      // 손가락으로 손잡이를 감싼다
      const curl = lat.clone().multiplyScalar(s === 'L' ? 1 : -1), A = [1.15, 1.45, .85]
      for (let fi = 2; fi <= 5; fi++) { let ang = 0; for (let j = 1; j <= 3; j++) { ang += A[j - 1] * (1 + (fi - 3) * .04); this.set(`F${fi}${j}${s}`, hq.clone().multiply(e.setFromAxisAngle(curl, ang))) } }
      const th = k.clone().normalize(); let a1 = 0
      for (let j = 1; j <= 3; j++) { a1 += [.35, .5, .55][j - 1]; this.set(`F1${j}${s}`, hq.clone().multiply(e.setFromAxisAngle(th, (s === 'L' ? -1 : 1) * a1)).multiply(e.setFromAxisAngle(curl, .25 + a1 * .35))) }
    }
    // --- 다리
    for (const [k, s] of ['L', 'R'].entries()) {
      const ft = I.feet[k], hip = this.place('Thigh' + s), fy = yawQ(ft.yaw), fq = fy.clone().multiply(e.setFromAxisAngle(X, ft.pitch))
      const anR = this.rest[this.idx['Foot' + s]].pos, toR = this.rest[this.idx['Toe' + s]].pos
      // 뒤꿈치를 들 때는 발볼을 축으로 돈다
      const ball = new V(0, -anR.y, toR.z - anR.z), an = ball.clone().negate().applyQuaternion(ft.pitch > 0 ? fq : fy).add(ball.clone().applyQuaternion(fy)).add(new V(0, anR.y, 0)).add(ft.pos)
      const l1 = this.len('Thigh' + s, 'Shin' + s), l2 = this.len('Shin' + s, 'Foot' + s), pole = new V(k ? -.22 : .22, .05, 1).applyQuaternion(yawQ((wrap(ft.yaw - I.yaw)) * .6 + I.yaw))
      const kn = this.wp[this.idx['Shin' + s]]; this.ik(hip, an, l1, l2, pole, kn)
      const tq = basis(kn.clone().sub(hip), pole).multiply(this.rb['t' + s]).clone(), hq = basis(an.clone().sub(kn), pole).multiply(this.rb['s' + s]).clone()
      this.set('Thigh' + s, tq).set('Shin' + s, hq).set('Knee' + s, tq.clone().slerp(hq, .5)); this.place('Knee' + s)
      this.wp[this.idx['Foot' + s]].copy(an); this.set('Foot' + s, fq).set('Toe' + s, ft.pitch > 0 ? fy : fq); this.place('Toe' + s)
    }
    this.toLocal()
  }
  toLocal() { for (let i = 0; i < this.n; i++) { const p = this.rest[i].parent; if (p < 0) this.lq[i].copy(this.wq[i]); else this.lq[i].copy(this.wq[p]).invert().multiply(this.wq[i]) } }
}
export const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI }

/** GLB의 JSON에서 뼈대만 읽는다. 자동 테스트와 화면이 같은 값을 쓴다 */
export function restFromGLB(buf: ArrayBuffer): RestBone[] {
  const n = new DataView(buf).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n)))
  const out: RestBone[] = j.skins[0].joints.map((i: number) => ({ name: j.nodes[i].name, parent: -1, pos: new V(...j.nodes[i].translation) }))
  j.skins[0].joints.forEach((i: number, a: number) => (j.nodes[i].children ?? []).forEach((c: number) => { out[c].parent = a }))
  out.forEach(b => { if (b.parent >= 0) b.pos.add(out[b.parent].pos) })
  return out
}
