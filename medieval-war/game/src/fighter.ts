import { Vector3 as V, MathUtils } from 'three'
import { ARMOR, ArmorKind, ArmorType, AttackDir, COMBAT as C, LONGSWORD as W, STEP, Zone } from './data'
import { Rig, RestBone, UpperPose, clonePose, mixPose, mkPose, wrap } from './rig'

export type State = 'idle' | 'windup' | 'active' | 'recover' | 'stagger' | 'parried' | 'dodge' | 'dead'
export interface Input { mx: number; mz: number; sprint: boolean; block: boolean; yaw: number; attack: AttackDir | null; hold: boolean; dodge: boolean; look: V | null }
export const noInput = (yaw = 0): Input => ({ mx: 0, mz: 0, sprint: false, block: false, yaw, attack: null, hold: false, dodge: false, look: null })
export interface HitInfo { point: V; dir: V; zone: Zone; armor: ArmorType; damage: number; heavy: boolean; attack: AttackDir; killed: boolean }
export type Ev =
  | { t: 'hit'; a: Fighter; b: Fighter; i: HitInfo } | { t: 'block' | 'parry'; a: Fighter; b: Fighter; point: V; heavy: boolean }
  | { t: 'swing'; a: Fighter; heavy: boolean } | { t: 'step'; a: Fighter; pos: V; hard: number } | { t: 'dodge'; a: Fighter }

const GUARD = mkPose([-.05, 1.05, .36], [.16, .84, .52], [0, -.5, .86], -.28, .06, 0, .075, .02)
const GUARD_RUN = mkPose([-.17, 1.02, .24], [.30, .93, -.12], [0, .1, 1], -.12, .10, 0, .05, .04)
const BLOCK = mkPose([-.17, 1.24, .40], [.83, .52, .12], [.1, .1, 1], -.12, .02, 0, .10, -.02)
const PARRIED = mkPose([-.30, 1.42, .02], [-.62, .62, -.48], [0, .4, .9], -.55, -.24, -.06, .09, -.10)
/** 준비 → 중간 → 끝 자세. 검은 이 세 자세를 잇는 호를 그린다 */
const ATK: Record<AttackDir, UpperPose[]> = {
  right: [mkPose([-.27, 1.40, .04], [-.40, .72, -.57], [.75, .35, .56], -.92, -.02, -.10, .10, -.08), mkPose([-.05, 1.22, .50], [-.10, .20, .97], [.93, -.35, .1], .05, .12, 0, .11, .10), mkPose([.24, 1.00, .30], [.84, -.30, .44], [.4, -.35, -.85], .72, .16, .10, .12, .12)],
  left: [mkPose([.17, 1.38, .16], [.58, .66, -.48], [-.75, .3, .58], .62, -.02, .10, .10, -.08), mkPose([.0, 1.22, .50], [.10, .20, .97], [-.93, -.35, .1], -.02, .12, 0, .11, .10), mkPose([-.32, 1.00, .22], [-.86, -.30, .40], [-.4, -.35, -.85], -.78, .16, -.10, .12, .12)],
  over: [mkPose([-.08, 1.70, .06], [-.10, .42, -.90], [0, .9, .42], -.25, -.20, 0, .06, -.06), mkPose([-.03, 1.42, .48], [0, .55, .83], [0, -.83, .55], -.06, .10, 0, .10, .10), mkPose([.0, .98, .40], [.06, -.52, .85], [0, -.85, -.52], .08, .34, 0, .15, .14)],
  thrust: [mkPose([-.20, 1.16, .06], [.09, .10, 1], [0, -1, .1], -.72, .0, 0, .12, -.10), mkPose([-.10, 1.24, .42], [.05, .06, 1], [0, -1, .06], -.2, .10, 0, .13, .06), mkPose([-.02, 1.28, .60], [.0, .03, 1], [0, -1, .03], .22, .20, 0, .14, .18)],
}
const ease = (t: number) => t * t * (3 - 2 * t)
const UP = new V(0, 1, 0)

interface Foot { pos: V; from: V; yaw: number; fromYaw: number; swing: boolean; t: number; pitch: number; dur: number; h: number }
export interface Obstacle { x: number; z: number; r?: number; hx?: number; hz?: number; rot?: number }

export class Fighter {
  pos = new V(); yaw = 0; vel = new V(); rig: Rig
  hp = C.hp; stamina = C.stamina; state: State = 'idle'; t = 0
  attack: AttackDir = 'right'; heavy = false; charge = 0; blocking = false; blockT = 9; guardBroken = 0
  freeze = 0; invuln = 0; deadT = 0; stagDur = .3; kills = 0; wounds = 0; mud = 0
  pose = clonePose(GUARD); private from = clonePose(GUARD); private goal = clonePose(GUARD)
  private feet: Foot[]; private phase = 0; private pelvis = .9; private lean = new V(); private flinch = new V(); private flinchV = new V(); private sway = new V()
  private regenT = 0; private hitSet = new Set<Fighter>(); private queued: AttackDir | null = null; private queuedT = 0; private queuedHold = false
  private dodgeV = new V(); private time = Math.random() * 9; private lastHilt = new V(); private lastTip = new V(); sweep = false
  look: V | null = null; blockKick = 0
  constructor(public name: string, public kind: ArmorKind, rest: RestBone[], public team: number) {
    this.rig = new Rig(rest, W.blade)
    const f = (): Foot => ({ pos: new V(), from: new V(), yaw: 0, fromYaw: 0, swing: false, t: 0, pitch: 0, dur: .3, h: .06 }); this.feet = [f(), f()]
    this.spawn(new V(), 0)
  }
  get A() { return ARMOR[this.kind] }
  get alive() { return this.state !== 'dead' }
  spawn(p: V, yaw: number) {
    this.pos.copy(p); this.yaw = yaw; this.vel.set(0, 0, 0); this.hp = C.hp; this.stamina = C.stamina; this.state = 'idle'; this.t = 0; this.freeze = 0; this.invuln = C.spawnInvuln; this.wounds = 0
    this.pose = clonePose(GUARD); this.blocking = false; this.flinch.set(0, 0, 0); this.flinchV.set(0, 0, 0); this.lean.set(0, 0, 0); this.queued = null; this.deadT = 0; this.pelvis = .9
    this.feet.forEach((f, k) => { f.pos.copy(this.home(k, true)); f.yaw = yaw + this.toe(k); f.swing = false; f.pitch = 0 }); this.solve(); this.rig.save()
  }
  private toe(k: number) { return k ? -.55 : .16 }
  private home(k: number, stance: boolean) {
    const v = stance ? new V(k ? -.13 : .13, 0, k ? -.21 : .21) : new V(k ? -.085 : .085, 0, 0)
    return v.applyAxisAngle(UP, this.yaw).add(this.pos)
  }
  private go(s: State) { this.state = s; this.t = 0; this.from = clonePose(this.pose) }
  hurt(ev: HitInfo) {
    this.hp = Math.max(0, this.hp - ev.damage); this.wounds = Math.min(1, this.wounds + ev.damage / 110)
    const l = ev.dir.clone().applyAxisAngle(UP, -this.yaw), k = (ev.heavy ? 1.5 : 1) * (ev.armor === 'plate' ? .6 : 1)
    const hi = ev.zone === 'head' ? 1.4 : ev.zone === 'leg' ? .5 : 1
    this.flinchV.add(new V(l.z * 5.5 * hi * k, l.x * 7 * k, -l.x * 5 * hi * k)); this.vel.addScaledVector(ev.dir, 1.5 * k)
    if (this.hp <= 0) { this.state = 'dead'; this.deadT = 0; this.blocking = false; return }
    this.stagDur = C.stagger[ev.armor] * (ev.heavy ? 1.4 : 1)
    if (this.state !== 'active' || ev.armor !== 'plate') this.go('stagger')
  }
  tryAttack(d: AttackDir, hold: boolean) {
    if (this.stamina < W.staminaCost * .6) return
    if (this.state === 'idle' || (this.state === 'recover' && this.t > W.recover * .55)) {
      this.go('windup'); this.attack = d; this.heavy = false; this.charge = hold ? 1 : 0; this.blocking = false; this.hitSet.clear()
    } else { this.queued = d; this.queuedT = .3; this.queuedHold = hold }
  }
  /** 고정 1/60초 진행 */
  step(I: Input, foes: Fighter[], out: Ev[]) {
    this.rig.save()
    if (this.state === 'dead') { this.deadT += STEP; return }
    if (this.freeze > 0) { this.freeze -= STEP; return }
    const dt = STEP, A = this.A; this.t += dt; this.time += dt; this.invuln = Math.max(0, this.invuln - dt); this.look = I.look
    // --- 입력과 상태
    if (this.queuedT > 0) { this.queuedT -= dt; if (this.queued && (this.state === 'idle' || (this.state === 'recover' && this.t > W.recover * .55))) { const q = this.queued; this.queued = null; this.tryAttack(q, this.queuedHold && I.hold) } }
    if (I.attack) this.tryAttack(I.attack, I.hold)
    if (I.dodge && this.stamina >= A.dodgeCost && (this.state === 'idle' || this.state === 'recover' || (this.state === 'windup' && this.t < .25))) {
      const d = new V(I.mx, 0, I.mz); if (d.lengthSq() < .01) d.set(0, 0, -1)
      this.dodgeV.copy(d.normalize().applyAxisAngle(UP, this.yaw)); this.go('dodge'); this.spend(A.dodgeCost); this.blocking = false; out.push({ t: 'dodge', a: this })
    }
    const canBlock = this.state === 'idle' || (this.state === 'windup' && this.t < .2) || (this.state === 'recover' && this.t > W.recover * .7)
    if (I.block && canBlock && this.guardBroken <= 0) { if (!this.blocking) { this.blocking = true; this.blockT = 0; if (this.state !== 'idle') this.go('idle') } else this.blockT += dt }
    else this.blocking = false
    this.guardBroken -= dt
    switch (this.state) {
      case 'windup': {
        if (this.charge > 0 && I.hold === false && !this.heavy && this.t < W.windup) this.charge = 0
        if (this.t >= W.windup && this.charge) this.heavy = true
        if (this.t >= W.windup + (this.charge ? C.heavyExtra : 0)) { this.go('active'); this.spend(W.staminaCost * (this.heavy ? 1.4 : 1)); out.push({ t: 'swing', a: this, heavy: this.heavy }) } break
      }
      case 'active': if (this.t >= W.active) this.go('recover'); break
      case 'recover': if (this.t >= W.recover) this.go('idle'); break
      case 'stagger': if (this.t >= this.stagDur) this.go('idle'); break
      case 'parried': if (this.t >= C.parriedStun) this.go('idle'); break
      case 'dodge': if (this.t >= C.dodgeTime) this.go('idle'); break
    }
    // --- 이동: 관성을 가진 가속
    const committed = this.state === 'active' || this.state === 'windup'
    const turn = this.state === 'active' ? 2.2 : this.state === 'recover' ? 5 : this.state === 'stagger' || this.state === 'parried' ? 1.5 : 11
    this.yaw = wrap(this.yaw + MathUtils.clamp(wrap(I.yaw - this.yaw), -turn * dt, turn * dt))
    const w = new V(I.mx, 0, I.mz); if (w.lengthSq() > 1) w.normalize()
    const sprint = I.sprint && I.mz > .5 && !this.blocking && this.state === 'idle' && this.stamina > 2
    let top = sprint ? A.sprint : this.blocking ? A.walk * 1.15 : committed ? A.walk * 1.25 : this.state === 'recover' ? A.walk : A.run
    if (I.mz < -.1) top *= C.backpedal; else if (Math.abs(I.mx) > .5 && !sprint) top *= .88
    if (this.state === 'stagger' || this.state === 'parried') w.set(0, 0, 0)
    w.applyAxisAngle(UP, this.yaw).multiplyScalar(top)
    if (this.state === 'dodge') { const u = this.t / C.dodgeTime, k = Math.sin(Math.min(u * 1.15, 1) * Math.PI) * (Math.PI / 2) * 1.15; w.copy(this.dodgeV).multiplyScalar(A.dodgeDist / C.dodgeTime * k); this.vel.copy(w) }
    else {
      if (this.state === 'active') { const f = new V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); w.addScaledVector(f, (this.attack === 'thrust' ? 2.6 : 1.7) * (this.heavy ? 1.25 : 1)) }
      const acc = A.sprint / A.accelTime * (w.lengthSq() > this.vel.lengthSq() ? 1 : 1.25) * (this.state === 'active' ? 2 : 1), d = w.sub(this.vel), m = acc * dt; if (d.length() > m) d.setLength(m)
      this.lean.lerp(d.clone().divideScalar(dt).applyAxisAngle(UP, -this.yaw).multiplyScalar(.011).clampLength(0, .20), .14); this.vel.add(d)
    }
    this.pos.addScaledVector(this.vel, dt)
    if (sprint && this.vel.length() > A.run * .8) { this.stamina = Math.max(0, this.stamina - C.sprintDrain * dt); this.regenT = 0 }
    this.regenT += dt; if (this.regenT > C.staminaDelay) this.stamina = Math.min(C.stamina, this.stamina + C.staminaRegen * (this.blocking ? .4 : 1) * dt)
    // --- 상체 자세
    this.updatePose(dt); this.gait(dt, out)
    // --- 피격 반동(감쇠 스프링)
    this.flinchV.addScaledVector(this.flinch, -190 * dt).multiplyScalar(Math.exp(-15 * dt)); this.flinch.addScaledVector(this.flinchV, dt); this.flinch.clampLength(0, .75); this.blockKick *= Math.exp(-14 * dt)
    this.lastHilt.copy(this.rig.hilt); this.lastTip.copy(this.rig.tip); this.solve()
    this.sweep = this.state === 'active'; if (this.sweep && this.t > dt * 1.5) this.sweepHits(foes, out)
  }
  private spend(n: number) { this.stamina = Math.max(0, this.stamina - n); this.regenT = 0 }
  private updatePose(dt: number) {
    const P = this.pose, sp = this.vel.length()
    if (this.state === 'windup') {
      const K = ATK[this.attack], u = Math.min(this.t / W.windup, 1); mixPose(this.from, K[0], ease(Math.pow(u, .8)), P)
      if (this.t > W.windup) { P.yaw += (K[0].yaw < 0 ? -1 : 1) * .16 * Math.min((this.t - W.windup) / C.heavyExtra, 1); P.crouch += .02 }
    } else if (this.state === 'active') {
      // 처음엔 무겁게, 명중 구간에서 가장 빠르게
      const K = ATK[this.attack], u = Math.min(this.t / W.active, 1), s = Math.pow(u, 1.35) * 2
      if (s < 1) mixPose(this.from, K[1], s, P); else mixPose(K[1], K[2], s - 1, P)
    } else if (this.state === 'recover') {
      const u = this.t / W.recover, over = ATK[this.attack][2]; if (u < .28) { P.yaw += (over.yaw > 0 ? 1 : -1) * .5 * dt * (1 - u / .28); this.from = clonePose(P) } else mixPose(this.from, GUARD, ease((u - .28) / .72), P)
    } else if (this.state === 'parried') { const u = this.t / C.parriedStun; if (u < .22) mixPose(this.from, PARRIED, 1 - Math.pow(1 - u / .22, 3), P); else { if (u < .5) this.from = clonePose(PARRIED); mixPose(this.from, GUARD, ease(Math.max(0, (u - .5) / .5)), P) } }
    else {
      const run = MathUtils.smoothstep(sp, 1.8, 4.2), g = this.goal
      if (this.blocking) { mixPose(BLOCK, BLOCK, 0, g); g.g.z -= this.blockKick * .16; g.g.y += this.blockKick * .05; g.pitch -= this.blockKick * .2 } else mixPose(GUARD, GUARD_RUN, run, g)
      const br = Math.sin(this.time * (1.5 + (1 - this.stamina / 100) * 2.4)) * (.006 + .012 * (1 - this.stamina / 100)); g.g.y += br; g.g.x += Math.sin(this.time * .8) * .008
      if (run > 0) { g.g.y += Math.sin(this.phase * Math.PI * 4) * .022 * run; g.yaw += Math.sin(this.phase * Math.PI * 2) * .13 * run }
      const k = 1 - Math.exp(-(this.blocking ? 26 : this.state === 'stagger' ? 7 : 11) * dt); mixPose(clonePose(P), g, k, P)
    }
  }
  /** 디딘 발은 땅에 고정하고 떠 있는 발만 다음 착지점으로 옮긴다 */
  private gait(dt: number, out: Ev[]) {
    const sp = this.vel.length(), F = this.feet, run = MathUtils.smoothstep(sp, 2.0, 4.4), moving = sp > .45
    const local = this.vel.clone().applyAxisAngle(UP, -this.yaw)
    if (moving) {
      const stride = 1.02 + .42 * sp, f = sp / stride, sw = .40 + .22 * run; this.phase = (this.phase + dt * f) % 1
      F.forEach((o, k) => {
        const p = (this.phase + k * .5) % 1, sd = sw / f, st = (1 - sw) / f, was = o.swing; o.swing = p < sw
        if (o.swing) {
          if (!was) { o.from.copy(o.pos); o.fromYaw = o.yaw }
          const u = p / sw, target = this.home(k, false).addScaledVector(this.vel, (1 - u) * sd + st * .5); o.h = .05 + .11 * run
          o.pos.lerpVectors(o.from, target, ease(u)); o.pos.y = Math.sin(u * Math.PI) * o.h * (1 + (1 - u) * .8 * run)
          const fwd = MathUtils.clamp(local.z / Math.max(sp, .1), -1, 1); o.pitch = fwd > 0 ? (.85 * (1 - ease(Math.min(u * 1.8, 1))) - .30 * ease(Math.max(0, u * 2 - 1))) * (.55 + .45 * run) * fwd : .35 * Math.sin(u * Math.PI)
          o.yaw = o.fromYaw + wrap(this.yaw + (k ? -.1 : .1) - o.fromYaw) * ease(u)
        } else {
          if (was) { o.pos.y = 0; out.push({ t: 'step', a: this, pos: o.pos.clone(), hard: .35 + run * .65 }) }
          const u = (p - sw) / (1 - sw), late = Math.max(0, (u - .55) / .45); o.pos.y = 0; o.pitch = u < .15 ? o.pitch * .6 : (local.z > 0 ? .85 : .3) * late * late * (.55 + .45 * run); o.yaw += wrap(this.yaw + (k ? -.1 : .1) - o.yaw) * .04
        }
      })
    } else {
      F.forEach((o, k) => {
        const h = this.home(k, true).addScaledVector(this.vel, .12), other = F[1 - k], ty = this.yaw + this.toe(k)
        if (!o.swing) { o.pos.y = 0; o.pitch *= .75; o.t = 0; if ((o.pos.distanceTo(h) > .13 || Math.abs(wrap(o.yaw - ty)) > .5) && !other.swing) { o.swing = true; o.from.copy(o.pos); o.fromYaw = o.yaw; o.t = 0; o.dur = this.state === 'active' || this.state === 'dodge' ? .15 : .24 } }
        else { o.t += dt; const u = Math.min(o.t / o.dur, 1); o.pos.lerpVectors(o.from, h, ease(u)); o.pos.y = Math.sin(u * Math.PI) * .055; o.pitch = .25 * Math.sin(u * Math.PI); o.yaw = o.fromYaw + wrap(ty - o.fromYaw) * ease(u); if (u >= 1) { o.swing = false; o.pos.y = 0; out.push({ t: 'step', a: this, pos: o.pos.clone(), hard: .3 }) } }
      }); this.phase = F[0].pos.clone().sub(this.pos).applyAxisAngle(UP, -this.yaw).z > 0 ? .55 : .05
    }
    // 골반 높이: 디딘 다리가 닿는 범위
    const base = this.rig.rest[0].pos.y, leg = .868; let y = base - this.pose.crouch - .012 - run * .015
    for (const o of F) if (!o.swing) { const dx = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) - .09; y = Math.min(y, Math.sqrt(Math.max(.3, leg * leg - Math.max(0, dx) ** 2)) + .10 + .03 + Math.max(0, o.pitch) * .10) }
    if (this.state === 'dodge') y -= Math.sin(Math.min(this.t / C.dodgeTime, 1) * Math.PI) * .13
    if (run > 0) y += Math.abs(Math.sin(this.phase * Math.PI * 2 + .6)) * .035 * run
    this.pelvis += (y - this.pelvis) * (1 - Math.exp(-22 * dt))
    const s = moving ? Math.sin((this.phase - .08) * Math.PI * 2) * .022 * (1 - run * .5) : .0; this.sway.x += (-s - this.sway.x) * .2
  }
  solve() {
    this.rig.solve({ root: this.pos, yaw: this.yaw, pose: this.pose, pelvisY: this.pelvis, sway: this.sway, feet: this.feet, look: this.look, lean: this.lean, flinch: this.flinch, breath: Math.sin(this.time * 1.7) * .012 })
  }
  /** 피격 판정용 캡슐 */
  capsules(): { a: V; b: V; r: number; zone: Zone }[] {
    const p = (n: string) => this.rig.p(n), H = p('Head')
    return [{ a: H, b: H.clone().add(new V(0, .12, 0)), r: .125, zone: 'head' }, { a: p('Hips'), b: p('Chest').clone().add(new V(0, .19, 0)), r: .185, zone: 'torso' },
    ...(['L', 'R'] as const).flatMap(s => [{ a: p('UpArm' + s), b: p('ForeArm' + s), r: .07, zone: 'arm' as Zone }, { a: p('ForeArm' + s), b: p('Hand' + s), r: .06, zone: 'arm' as Zone }, { a: p('Thigh' + s), b: p('Shin' + s), r: .095, zone: 'leg' as Zone }, { a: p('Shin' + s), b: p('Foot' + s), r: .07, zone: 'leg' as Zone }])]
  }
  /** 직전 위치와 현재 위치 사이의 날 궤적을 잘게 나눠 검사한다 */
  private sweepHits(foes: Fighter[], out: Ev[]) {
    for (const f of foes) {
      if (!f.alive || this.hitSet.has(f) || f.pos.distanceTo(this.pos) > 2.9) continue
      const n = Math.max(2, Math.ceil(this.lastTip.distanceTo(this.rig.tip) / .06)), caps = f.capsules(), a = new V(), b = new V()
      const face = Math.abs(wrap(Math.atan2(this.pos.x - f.pos.x, this.pos.z - f.pos.z) - f.yaw))
      for (let m = 1; m <= n && !this.hitSet.has(f); m++) {
        a.lerpVectors(this.lastHilt, this.rig.hilt, m / n); b.lerpVectors(this.lastTip, this.rig.tip, m / n)
        // 막기: 상대의 검이 앞을 덮고 있으면 몸에 닿기 전에 부딪힌다
        if (f.blocking && face < C.blockArc) {
          const s = segSeg(a, b, f.rig.hilt.clone().lerp(f.rig.tip, -.1), f.rig.tip), t = caps[1], s2 = segSeg(a, b, t.a, t.b)
          if (s.d < .10 || s2.d < t.r + .20) {
            this.hitSet.add(f); const pt = s.d < .3 ? s.p : f.rig.hilt.clone().lerp(f.rig.tip, .45), dir = f.pos.clone().sub(this.pos).setY(0).normalize()
            if (f.blockT <= C.parryWindow) { out.push({ t: 'parry', a: this, b: f, point: pt, heavy: this.heavy }); this.go('parried'); this.sweep = false; this.vel.addScaledVector(dir, -1.6); this.freeze = f.freeze = C.hitstop.parry; f.blockKick = .5 }
            else {
              f.spend(C.blockCost * (this.heavy ? 1.7 : 1)); f.blockKick = this.heavy ? 1.5 : 1; f.vel.addScaledVector(dir, this.heavy ? 2 : 1.1); this.freeze = f.freeze = this.heavy ? C.hitstop.heavy : C.hitstop.normal
              if (f.stamina <= 0) { f.blocking = false; f.guardBroken = .9; f.stagDur = .7; f.go('stagger') }
              out.push({ t: 'block', a: this, b: f, point: pt, heavy: this.heavy }); this.go('recover'); this.flinchV.y += this.attack === 'left' ? 5 : -5
            } return
          }
        }
        let best: { d: number; p: V; c: (typeof caps)[0] } | null = null
        for (const c of caps) { const s = segSeg(a, b, c.a, c.b), d = s.d - c.r; if (d < 0 && (!best || d < best.d)) best = { d, p: s.p, c } }
        if (!best) continue
        this.hitSet.add(f); if (f.invuln > 0 || (f.state === 'dodge' && f.t < C.dodgeInvuln)) continue
        const armor = f.A.zones[best.c.zone], th = this.attack === 'thrust', base = (th ? W.thrustDamage : W.damage)[armor], damage = base * C.zone[best.c.zone] * (this.heavy ? C.heavyMul : 1)
        const dir = th ? f.pos.clone().sub(this.pos).setY(0).normalize() : this.rig.tip.clone().sub(this.lastTip).normalize().multiplyScalar(.7).add(f.pos.clone().sub(this.pos).setY(0).normalize().multiplyScalar(.6)).normalize()
        const point = best.p.clone().add(this.pos.clone().setY(best.p.y).sub(best.p).setLength(best.c.r * .6))
        const i: HitInfo = { point, dir, zone: best.c.zone, armor, damage, heavy: this.heavy, attack: this.attack, killed: false }
        f.hurt(i); i.killed = !f.alive; if (i.killed) this.kills++; this.freeze = f.freeze = this.heavy ? C.hitstop.heavy : C.hitstop.normal
        out.push({ t: 'hit', a: this, b: f, i })
        if (armor === 'plate' && !th && !i.killed) { this.go('recover'); this.flinchV.y += this.attack === 'left' ? 4 : -4 } // 판금에는 날이 튕긴다
        return
      }
    }
  }
}
export function segSeg(p1: V, q1: V, p2: V, q2: V) {
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2), a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b, cl = (x: number) => Math.min(1, Math.max(0, x))
  let s = den > 1e-9 ? cl((b * f - c * e) / den) : 0, t = e > 1e-9 ? (b * s + f) / e : 0
  if (t < 0) { t = 0; s = cl(-c / a) } else if (t > 1) { t = 1; s = cl((b - c) / a) }
  const x = p1.clone().addScaledVector(d1, s), y = p2.clone().addScaledVector(d2, t); return { d: x.distanceTo(y), p: x.lerp(y, .5) }
}
/** 몸끼리, 그리고 건물과 겹치지 않게 밀어낸다 */
export function separate(fs: Fighter[], obs: Obstacle[], bound: number) {
  for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
    const a = fs[i], b = fs[j]; if (!a.alive || !b.alive) continue; const d = b.pos.clone().sub(a.pos).setY(0), l = d.length() || .001; if (l < .72) { d.multiplyScalar((.72 - l) / l / 2); a.pos.sub(d); b.pos.add(d) }
  }
  for (const f of fs) {
    if (!f.alive) continue; const l = Math.hypot(f.pos.x, f.pos.z); if (l > bound) f.pos.multiplyScalar(bound / l)
    for (const o of obs) {
      const c = Math.cos(o.rot ?? 0), s = Math.sin(o.rot ?? 0), dx = f.pos.x - o.x, dz = f.pos.z - o.z; let x = dx * c - dz * s, z = dx * s + dz * c; const R = .36
      if (o.r !== undefined) { const m = Math.hypot(x, z) || .001; if (m >= o.r + R) continue; x *= (o.r + R) / m; z *= (o.r + R) / m }
      else { const hx = o.hx! + R, hz = o.hz! + R; if (Math.abs(x) >= hx || Math.abs(z) >= hz) continue; if (hx - Math.abs(x) < hz - Math.abs(z)) x = Math.sign(x || 1) * hx; else z = Math.sign(z || 1) * hz }
      f.pos.x = o.x + x * c + z * s; f.pos.z = o.z - x * s + z * c
    }
  }
}
