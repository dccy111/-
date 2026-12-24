import { Vector3 as V } from 'three'
import { AttackDir, DIFFICULTY, Difficulty, LONGSWORD as W } from './data'
import { Fighter, Input, noInput } from './fighter'

/** 간격을 재고, 옆으로 돌고, 막고, 빈틈을 노린다 */
export class Brain {
  private t = 0; private strafe = 1; private want = 2.4; private block = 0; private seen = false; private hold = false; private delayBlock = -1; private combo = 0
  constructor(public me: Fighter, public level: Difficulty, private rnd: () => number = Math.random) { }
  think(foe: Fighter | null, dt: number): Input {
    const me = this.me, D = DIFFICULTY[this.level], r = this.rnd; if (!foe || !foe.alive) { const I = noInput(me.yaw); return I }
    const to = foe.pos.clone().sub(me.pos).setY(0), d = to.length(), I = noInput(Math.atan2(to.x, to.z)); I.look = foe.pos.clone().add(new V(0, 1.55, 0)); I.hold = this.hold
    this.t -= dt; this.block -= dt
    // 상대의 준비 동작을 보고 반응한다
    const threat = d < 2.7 && (foe.state === 'windup' || foe.state === 'active')
    if (threat && !this.seen) {
      this.seen = true; const x = r()
      if (x < D.parry) this.delayBlock = Math.max(.02, W.windup + (foe.charge ? .25 : 0) - foe.t - .02 + (r() - .5) * .06)
      else if (x < D.parry + D.block) { this.delayBlock = .12 + r() * .12 } else if (x < D.parry + D.block + .15 && me.stamina > 40) { I.dodge = true; I.mz = -1; I.mx = r() < .5 ? -.6 : .6 }
    }
    if (!threat) this.seen = false
    if (this.delayBlock >= 0) { this.delayBlock -= dt; if (this.delayBlock < 0) this.block = .55 + r() * .25 }
    I.block = this.block > 0; if (I.dodge) return I
    const open = foe.state === 'recover' || foe.state === 'parried' || foe.state === 'stagger'
    if (this.t <= 0) {
      this.t = D.think * (.6 + r() * .9); if (r() < .4) this.strafe *= -1; this.want = me.stamina < 30 ? 3.4 : 1.75 + r() * 1.1; this.hold = false
      if (!I.block && d < 2.25 && me.state === 'idle' && me.stamina > 26 && r() < D.aggro) { this.strike(I); this.combo = r() < .35 ? 1 : 0 }
    }
    if (open && !I.block && d < 2.15 && me.state === 'idle' && me.stamina > 20 && r() < D.aggro * 4 * dt) this.strike(I)
    if (this.combo && me.state === 'recover' && me.t > .1 && d < 2.2) { this.combo = 0; this.strike(I) }
    const e = d - (me.state === 'windup' ? 1.45 : this.want); I.mz = Math.max(-1, Math.min(1, e * 1.6)); if (Math.abs(e) < .12) I.mz = 0
    I.mx = d < 4.5 ? this.strafe * .42 : 0; if (d < 4.5) { I.mz *= .55 } I.sprint = d > 8
    return I
  }
  private strike(I: Input) {
    const r = this.rnd(), dirs: AttackDir[] = ['right', 'left', 'over', 'thrust']; I.attack = this.level !== 'easy' && ['heavy'].includes(this.me.kind) && r < .2 ? 'thrust' : dirs[Math.floor(this.rnd() * 4)]
    this.hold = this.rnd() < .25; I.hold = this.hold
  }
}
