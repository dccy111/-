import { STEP } from './data'
/** 화면 프레임과 무관하게 60Hz로 전투를 진행한다. 반환값은 보간 비율 */
export class Clock {
  acc = 0
  advance(dt: number, step: () => void) { this.acc += Math.min(dt, .1); while (this.acc >= STEP - 1e-9) { step(); this.acc -= STEP } return Math.max(0, this.acc / STEP) }
}
