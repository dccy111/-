import RAPIER from '@dimforge/rapier3d-compat'
import { Quaternion as Q, Vector3 as V } from 'three'
import { STEP } from './data'
import { Obstacle } from './fighter'
import { SoldierView } from './view'

type Body = RAPIER.RigidBody
const PARTS: [string, string, string | null, number, number][] = [ // 뼈, 끝점, 부모, 반지름, 질량
  ['Hips', 'Spine1', null, .14, 14], ['Chest', 'Neck', 'Hips', .16, 24], ['Head', 'Head', 'Chest', .11, 6],
  ...(['L', 'R'] as const).flatMap(s => [['UpArm' + s, 'ForeArm' + s, 'Chest', .055, 3], ['ForeArm' + s, 'Hand' + s, 'UpArm' + s, .045, 2.4], ['Thigh' + s, 'Shin' + s, 'Hips', .075, 9], ['Shin' + s, 'Foot' + s, 'Thigh' + s, .055, 5]] as [string, string, string, number, number][])]
/** 관절이 꺾이는 한계(라디안)와 버티는 힘 */
const LIMIT: [string, string, number, number][] = [['Hips', 'Chest', .55, 260], ['Chest', 'Head', .5, 40], ['Hips', 'ThighL', 1.25, 150], ['Hips', 'ThighR', 1.25, 150], ['Chest', 'UpArmL', 1.9, 40], ['Chest', 'UpArmR', 1.9, 40]]
interface Doll { by: Record<string, { b: Body; q0: Q }>; v: SoldierView; parts: { i: number; b: Body; q0: Q; off: V }[]; sword: Body; age: number }

export class Physics {
  world!: RAPIER.World; dolls: Doll[] = []
  async init(obs: Obstacle[]) {
    await RAPIER.init(); this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = STEP
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(60, .5, 60).setTranslation(0, -.5, 0).setFriction(1.1))
    for (const o of obs) { const d = o.r !== undefined ? RAPIER.ColliderDesc.cylinder(1, o.r) : RAPIER.ColliderDesc.cuboid(o.hx!, 2, o.hz!), a = (o.rot ?? 0) / 2; this.world.createCollider(d.setTranslation(o.x, 1, o.z).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) })) }
  }
  kill(v: SoldierView, dir: V, point: V, power: number) {
    const R = v.f.rig, W = this.world, P = (n: string) => R.p(n), parts: Doll['parts'] = [], by: Record<string, Body> = {}, G = 0x0002_0001
    v.root.updateMatrixWorld(true)
    for (const [n, end, par, r, m] of PARTS) {
      const a = P(n).clone(), b = n === 'Head' ? a.clone().add(new V(0, .12, 0).applyQuaternion(R.wq[R.idx.Head])) : P(end).clone(), c = a.clone().add(b).multiplyScalar(.5), h = Math.max(.02, a.distanceTo(b) / 2 - r * .5), d = b.clone().sub(a).normalize()
      const rb = W.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(c.x, c.y, c.z).setLinvel(v.f.vel.x, 0, v.f.vel.z).setLinearDamping(.25).setAngularDamping(1.6).setCcdEnabled(true))
      const q = new Q().setFromUnitVectors(new V(0, 1, 0), d); W.createCollider(RAPIER.ColliderDesc.capsule(h, r).setRotation(q).setMass(m).setFriction(1.0).setCollisionGroups(G), rb)
      const i = R.idx[n]; parts.push({ i, b: rb, q0: R.wq[i].clone(), off: a.clone().sub(c) }); by[n] = rb
      if (par) {
        const o = by[par], ot = o.translation(), at = a.clone(), l1 = { x: at.x - ot.x, y: at.y - ot.y, z: at.z - ot.z }, l2 = { x: a.x - c.x, y: a.y - c.y, z: a.z - c.z }
        if (n.startsWith('Shin') || n.startsWith('ForeArm')) {
          // 무릎과 팔꿈치는 한 방향으로만 굽는다
          const s = n.slice(-1), up = n.startsWith('Shin') ? 'Thigh' + s : 'UpArm' + s, d0 = P(n).clone().sub(P(up)).normalize(), ax = d0.clone().cross(d), cur = Math.asin(Math.min(1, ax.length())); if (ax.lengthSq() < 1e-5) ax.set(1, 0, 0).applyQuaternion(R.wq[i]); ax.normalize()
          const j = W.createImpulseJoint(RAPIER.JointData.revolute(l1, l2, ax), o, rb, true) as RAPIER.RevoluteImpulseJoint; j.setLimits(-cur, 2.3 - cur)
        } else W.createImpulseJoint(RAPIER.JointData.spherical(l1, l2), o, rb, true)
      }
    }
    const hit = by.Chest; hit.applyImpulseAtPoint(dir.clone().setY(dir.y * .3 + .05).multiplyScalar(46 * power), point, true); by.Hips.applyImpulse(dir.clone().setY(0).multiplyScalar(14 * power), true)
    for (const s of 'LR') by['Shin' + s].applyImpulse({ x: -dir.x * 5, y: 0, z: -dir.z * 5 }, true)
    const s = R.sword, sw = W.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(s.pos.x, s.pos.y, s.pos.z).setRotation(s.q).setLinvel(dir.x * 1.2, .8, dir.z * 1.2).setAngvel({ x: 2, y: 1.5, z: -2 }).setAngularDamping(.6).setCcdEnabled(true))
    W.createCollider(RAPIER.ColliderDesc.cuboid(.006, .62, .02).setTranslation(0, .40, 0).setMass(1.4).setCollisionGroups(0x0002_0001).setRestitution(.25), sw); W.createCollider(RAPIER.ColliderDesc.cuboid(.008, .008, .11).setTranslation(0, .08, 0).setMass(.2).setCollisionGroups(0x0002_0001), sw)
    v.ragdoll = true; this.dolls.push({ by: Object.fromEntries(PARTS.map(([n], k) => [n, parts[k]])), v, parts, sword: sw, age: 0 })
  }
  private limits(d: Doll) {
    const a = new Q(), b = new Q(), t = new V()
    for (const [p, c, lim, k] of LIMIT) {
      const P = d.by[p], C = d.by[c]; if (P.b.isSleeping() && C.b.isSleeping()) continue
      const r1 = P.b.rotation(), r2 = C.b.rotation(); a.set(r1.x, r1.y, r1.z, r1.w).multiply(P.q0); b.set(r2.x, r2.y, r2.z, r2.w).multiply(C.q0).multiply(a.invert()); if (b.w < 0) b.set(-b.x, -b.y, -b.z, -b.w)
      const ang = 2 * Math.acos(Math.min(1, b.w)); if (ang <= lim) continue; t.set(b.x, b.y, b.z).normalize()
      const w1 = P.b.angvel(), w2 = C.b.angvel(), rel = (w2.x - w1.x) * t.x + (w2.y - w1.y) * t.y + (w2.z - w1.z) * t.z, j = -Math.min(k * (ang - lim) + k * .10 * Math.max(-2, rel), k) * STEP; t.multiplyScalar(j); C.b.applyTorqueImpulse(t, true); P.b.applyTorqueImpulse(t.negate(), true)
    }
  }
  step() { for (const d of this.dolls) if (d.age < 8) this.limits(d); this.world.step(); for (const d of this.dolls) d.age += STEP }
  /** 물리 결과를 뼈대로 되돌린다 */
  apply() {
    const wq = new Q(), pq = new Q()
    for (const d of this.dolls) {
      const R = d.v.f.rig, set = new Map<number, Q>()
      for (const p of d.parts) { const r = p.b.rotation(); set.set(p.i, new Q(r.x, r.y, r.z, r.w).multiply(p.q0)) }
      const spine = [R.idx.Spine, R.idx.Spine1], hq = set.get(0)!, cq = set.get(R.idx.Chest)!, W: Q[] = []; spine.forEach((s, k) => set.set(s, hq.clone().slerp(cq, (k + 1) / 3))); set.set(R.idx.Neck, cq.clone().slerp(set.get(R.idx.Head)!, .5))
      for (const s of 'LR') { set.set(R.idx['Pauld' + s], cq.clone().slerp(set.get(R.idx['UpArm' + s])!, .5)); set.set(R.idx['Elbow' + s], set.get(R.idx['UpArm' + s])!.clone().slerp(set.get(R.idx['ForeArm' + s])!, .5)); set.set(R.idx['Knee' + s], set.get(R.idx['Thigh' + s])!.clone().slerp(set.get(R.idx['Shin' + s])!, .5)) }
      R.rest.forEach((b, i) => { const g = set.get(i); if (g) wq.copy(g); else wq.copy(W[b.parent]).multiply(R.lq[i]); W[i] = wq.clone(); if (b.parent < 0) d.v.bones[i].quaternion.copy(wq); else d.v.bones[i].quaternion.copy(pq.copy(W[b.parent]).invert().multiply(wq)) })
      const h = d.parts[0], t = h.b.translation(), r = h.b.rotation(); d.v.bones[0].position.copy(h.off).applyQuaternion(wq.set(r.x, r.y, r.z, r.w)).add(t as V)
      const s = d.sword.translation(), q = d.sword.rotation(); d.v.sword.position.set(s.x, s.y, s.z); d.v.sword.quaternion.set(q.x, q.y, q.z, q.w)
    }
  }
  remove(d: Doll) { d.parts.forEach(p => this.world.removeRigidBody(p.b)); this.world.removeRigidBody(d.sword); d.v.dispose(); this.dolls.splice(this.dolls.indexOf(d), 1) }
}
