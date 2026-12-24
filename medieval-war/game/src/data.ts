/** 모든 전투·이동 수치. 이 파일만 고치면 게임에 바로 반영된다. (GDD 5~6장) */
export type ArmorType = 'cloth' | 'mail' | 'plate'
export type Zone = 'head' | 'torso' | 'arm' | 'leg'
export type AttackDir = 'right' | 'left' | 'over' | 'thrust'

export const STEP = 1 / 60

export const ARMOR = {
  light: {
    name: '경장 보병', model: 'footman', walk: 1.6, run: 3.8, sprint: 6.0, accelTime: 0.35,
    dodgeDist: 2.4, dodgeCost: 18, zones: { head: 'plate', torso: 'cloth', arm: 'cloth', leg: 'cloth' } as Record<Zone, ArmorType>,
  },
  heavy: {
    name: '중장 기사', model: 'knight', walk: 1.5, run: 3.4, sprint: 5.2, accelTime: 0.55,
    dodgeDist: 1.7, dodgeCost: 25, zones: { head: 'plate', torso: 'plate', arm: 'plate', leg: 'plate' } as Record<Zone, ArmorType>,
  },
}
export type ArmorKind = keyof typeof ARMOR

export const LONGSWORD = {
  name: '롱소드', blade: 0.93, grip: 0.25,
  windup: 0.45, active: 0.18, recover: 0.42,
  damage: { cloth: 52, mail: 34, plate: 16 } as Record<ArmorType, number>,
  /** 하프소딩 찌르기 */
  thrustDamage: { cloth: 52, mail: 34, plate: 34 } as Record<ArmorType, number>,
  staminaCost: 14,
}

export const COMBAT = {
  hp: 100, stamina: 100, staminaRegen: 22, staminaDelay: 1, sprintDrain: 12,
  zone: { head: 1.5, torso: 1, arm: 0.7, leg: 0.7 } as Record<Zone, number>,
  heavyMul: 1.4, heavyExtra: 0.25, parryWindow: 0.18, parriedStun: 0.6,
  blockCost: 16, blockArc: 1.25, dodgeTime: 0.42, dodgeInvuln: 0.2, backpedal: 0.72,
  hitstop: { normal: 0.045, heavy: 0.08, parry: 0.1 },
  stagger: { cloth: 0.42, mail: 0.32, plate: 0.2 } as Record<ArmorType, number>,
  respawn: 6, spawnInvuln: 2,
}
export const DIFFICULTY = {
  easy: { block: 0.2, parry: 0.03, think: 0.75, aggro: 0.45 },
  normal: { block: 0.4, parry: 0.1, think: 0.5, aggro: 0.65 },
  hard: { block: 0.6, parry: 0.22, think: 0.32, aggro: 0.85 },
}
export type Difficulty = keyof typeof DIFFICULTY
