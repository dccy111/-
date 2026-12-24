import { expect, it } from 'vitest'
import { AutoQuality, Level } from '../src/perf'
const run = (level: Level, rise: boolean, fps: (q: AutoQuality) => number, sec = 90) => { const q = new AutoQuality(level, rise); let t = 0, ch = 0; while (t < sec) { const d = 1 / fps(q); t += d; if (q.frame(d)) ch++ } return { q, ch } }
it('느린 기기에서는 화질을 낮춰 목표 속도에 닿는다', () => { const cost = { low: 12, mid: 26, high: 45 }, { q } = run('high', true, q => Math.min(60, 1000 / (cost[q.level] * (.3 + .7 * q.scale ** 2)))); expect(q.level).not.toBe('high'); expect(1000 / (cost[q.level] * (.3 + .7 * q.scale ** 2))).toBeGreaterThan(47) })
it('빠른 기기에서는 높은 화질로 올라가 머문다', () => { const { q } = run('mid', true, () => 60); expect(q.level).toBe('high'); expect(q.scale).toBe(1) })
it('30fps로 묶인 기기에서는 해상도를 헛되이 낮추지 않는다', () => { const { q } = run('low', false, () => 30); expect(q.scale).toBe(1); expect(q.done).toBe(true) })
it('오르내리기를 반복하지 않는다', () => { const { ch } = run('mid', true, q => q.level === 'high' ? 40 : 60, 300); expect(ch).toBeLessThan(6) })
