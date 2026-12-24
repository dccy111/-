export type Level = 'low' | 'mid' | 'high'
/** 단계별 화질. ratio = 화면 배율 상한, lod = 캐릭터 면 비율, corpses = 남겨 두는 시신 수 */
export const QUALITY: Record<Level, { ratio: number; samples: number; post: boolean; shadow: number; world: number; lod: number; lamps: number; grass: number; corpses: number }> = {
  low: { ratio: 1.25, samples: 0, post: false, shadow: 1024, world: 2048, lod: .28, lamps: 0, grass: .3, corpses: 2 },
  mid: { ratio: 1.25, samples: 2, post: true, shadow: 1024, world: 4096, lod: .5, lamps: 3, grass: .7, corpses: 4 },
  high: { ratio: 1.5, samples: 4, post: true, shadow: 2048, world: 4096, lod: 1, lamps: 3, grass: 1, corpses: 6 },
}
const MIN = .6, WINDOW = 1.5, SLOW = 48, GOOD = 57
/** 실제 속도를 재며 해상도, 그다음 화질 단계를 낮춘다. 낮춰도 빨라지지 않으면(절전 모드의 30fps 등) 원래대로 둔다 */
export class AutoQuality {
  scale = 1; done = false; private t = 0; private n = 0; private before = 0; private stale = 0; private saved = 1; private good = 0; private fell = false; private skip = 1
  constructor(public level: Level, private canRise: boolean) { }
  /** 바꿔야 할 것이 있으면 true */
  frame(dt: number): boolean {
    if (this.done || dt > .5) return false; this.t += dt; this.n++; if (this.t < WINDOW) return false
    const fps = this.n / this.t; this.t = this.n = 0; if (this.skip-- > 0) return false; this.skip = 0
    if (this.before && fps < SLOW) { if (fps < this.before * 1.06) { if (++this.stale >= 2) { this.scale = this.saved; this.done = true; return true } } else { this.stale = 0; this.saved = this.scale } }
    if (fps >= SLOW) { this.before = 0; this.stale = 0; this.saved = this.scale; this.good = fps >= GOOD ? this.good + 1 : 0; if (this.good >= 4 && this.canRise && !this.fell && this.scale === 1 && this.level !== 'high') { this.level = this.level === 'low' ? 'mid' : 'high'; this.good = 0; this.skip = 1; return true } return false }
    this.good = 0; this.fell = true; this.before = fps; this.skip = 1
    if (this.level !== 'low' && (this.scale <= .8 || fps < 28)) { this.level = this.level === 'high' ? 'mid' : 'low'; this.scale = this.saved = 1; this.stale = 0; return true }
    if (this.scale <= MIN) { this.done = true; return false } this.scale = Math.max(MIN, this.scale * (fps < 30 ? .75 : .87)); return true
  }
}
