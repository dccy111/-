import { readFileSync } from 'node:fs'
import { Vector3 as V } from 'three'
import { describe, expect, it } from 'vitest'
import { ARMOR, COMBAT, STEP } from '../src/data'
import { Brain } from '../src/ai'
import { Ev, Fighter, noInput, separate } from '../src/fighter'
import { restFromGLB } from '../src/rig'
import { Clock } from '../src/clock'

const rest = (m: string) => { const b = readFileSync(`public/models/${m}.glb`); return restFromGLB(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer) }
const R = { light: rest('footman'), heavy: rest('knight') }
const rng = (s: number) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
const mk = (k: 'light' | 'heavy', t = 0) => { const f = new Fighter(k, k, R[k], t); f.invuln = 0; return f }
const finite = (f: Fighter) => f.rig.lq.every(q => Number.isFinite(q.x + q.y + q.z + q.w)) && Number.isFinite(f.pos.x + f.pos.z)

describe('이동', () => {
  for (const k of ['light', 'heavy'] as const) it(`${k}: 최고 속도, 가속 시간, 회피 거리`, () => {
    const f = mk(k), I = { ...noInput(), mz: 1, sprint: true }; let t = 0
    while (f.vel.length() < ARMOR[k].sprint - .01 && t < 3) { f.step(I, [], []); t += STEP }
    expect(t).toBeCloseTo(ARMOR[k].accelTime, 1); for (let i = 0; i < 60; i++) f.step(I, [], []); expect(f.vel.length()).toBeCloseTo(ARMOR[k].sprint, 2)
    const g = mk(k); g.step({ ...noInput(), dodge: true, mx: 1 }, [], []); for (let i = 0; i < 26; i++) g.step(noInput(), [], []); expect(Math.abs(g.pos.x - ARMOR[k].dodgeDist)).toBeLessThan(.2)
  })
  it('디딘 발은 미끄러지지 않는다', () => {
    const f = mk('light'), I = { ...noInput(), mz: 1 }, F = (f as any).feet; let slip = 0
    for (let i = 0; i < 300; i++) { const was = F.map((o: any) => [o.swing, o.pos.clone()]); f.step(I, [], []); F.forEach((o: any, k: number) => { if (!o.swing && !was[k][0]) slip = Math.max(slip, Math.hypot(o.pos.x - was[k][1].x, o.pos.z - was[k][1].z)) }) }
    expect(slip).toBeLessThan(1e-6)
  })
})
describe('프레임 독립', () => {
  const run = (fps: number) => {
    const a = mk('light'), b = mk('heavy', 1); b.spawn(new V(0, 0, 4), Math.PI); a.invuln = b.invuln = 0; const A = new Brain(a, 'hard', rng(3)), B = new Brain(b, 'normal', rng(9)), c = new Clock(); let steps = 0, dmg = 0
    for (let fr = 0; fr < fps * 12; fr++) c.advance(1 / fps, () => { if (steps++ >= 700) return; const e: Ev[] = [], i = A.think(b, STEP), j = B.think(a, STEP); a.step(i, [b], e); b.step(j, [a], e); separate([a, b], [], 20); e.forEach(x => { if (x.t === 'hit') dmg += x.i.damage }) })
    return [a.pos.x, a.pos.z, b.pos.x, b.pos.z, a.hp, b.hp, dmg]
  }
  it('30fps와 144fps의 피해와 이동 거리가 같다', () => { const x = run(30); expect(run(144)).toEqual(x); expect(x[6]).toBeGreaterThan(0) })
})
describe('공격 판정', () => {
  for (const d of ['right', 'left', 'over', 'thrust'] as const) for (const dist of [1.0, 1.4, 1.75]) it(`${d} ${dist}m: 통과하지 않고 한 번만 맞는다`, () => {
    const a = mk('light'), b = mk('light', 1); b.spawn(new V(0, 0, dist), Math.PI); b.invuln = 0; const e: Ev[] = []; a.step({ ...noInput(), attack: d }, [b], e); for (let i = 0; i < 80; i++) a.step(noInput(), [b], e)
    expect(e.filter(x => x.t === 'hit').length).toBe(1)
  })
  it('멀면 맞지 않고, 막기와 쳐내기가 구분된다', () => {
    const go = (dist: number, at: number) => { const a = mk('light'), b = mk('light', 1); b.spawn(new V(0, 0, dist), Math.PI); b.invuln = 0; const e: Ev[] = []; for (let i = 0; i < 80; i++) { a.step({ ...noInput(), attack: i ? null : 'right' }, [b], e); b.step({ ...noInput(Math.PI), block: i >= at }, [a], e) } return { e: e.map(x => x.t), a, b } }
    expect(go(3, 999).e).not.toContain('hit'); expect(go(1.5, 0).e).toContain('block'); const p = go(1.5, 26); expect(p.e).toContain('parry'); expect(p.b.hp).toBe(COMBAT.hp)
  })
})
it('20번 연속 결투해도 멈추지 않는다', () => {
  const r = rng(42); let total = 0
  for (let n = 0; n < 20; n++) {
    const a = mk(n % 2 ? 'light' : 'heavy'), b = mk(n % 3 ? 'light' : 'heavy', 1); a.spawn(new V(0, 0, -3), 0); b.spawn(new V(0, 0, 3), Math.PI); const A = new Brain(a, 'normal', r), B = new Brain(b, 'normal', r); let i = 0
    for (; i < 60 * 180 && a.alive && b.alive; i++) { const e: Ev[] = [], x = A.think(b, STEP), y = B.think(a, STEP); a.step(x, [b], e); b.step(y, [a], e); separate([a, b], [], 12) }
    expect(finite(a) && finite(b)).toBe(true); expect(a.alive && b.alive, `결투 ${n}`).toBe(false); total += i / 60
  }
  console.log('평균 결투 시간', (total / 20).toFixed(1), '초')
}, 60000)
