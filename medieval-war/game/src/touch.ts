import { AttackDir } from './data'
/** 휴대폰 조작: 왼쪽 스틱으로 이동, 오른쪽을 밀어 시점, 버튼으로 공격·막기·회피 */
export interface TouchHooks { active: () => boolean; look: (dx: number, dy: number) => void; attack: (d: AttackDir | null) => void; release: () => void; block: (on: boolean) => void; dodge: () => void; pause: () => void; armor: (k: 'light' | 'heavy') => void }
const $ = (id: string) => document.getElementById(id)!
/** 끝까지 밀면 질주로 보는 기울기, 공격 방향으로 인정하는 거리(px), 방향을 기다리는 시간(ms) */
const SPRINT = .93, SWIPE = 16, WAIT = 120, R = 56

export class Touch {
  on = false; mx = 0; mz = 0; sprint = false; lastLook = 0
  private stick = -1; private look = -1; private ox = 0; private oy = 0; private lx = 0; private ly = 0
  constructor(private h: TouchHooks) {
    // 마지막으로 쓴 입력 장치에 맞춰 화면을 바꾼다
    addEventListener('pointerdown', e => { const t = e.pointerType !== 'mouse'; if (t !== this.on) { this.on = t; document.body.classList.toggle('touch', t); if (!t) this.reset() } }, true)
    const pad = $('pad'); pad.addEventListener('pointerdown', e => {
      if (!h.active()) return; e.preventDefault(); pad.setPointerCapture(e.pointerId)
      if (e.clientX < innerWidth * .45) { if (this.stick < 0) { this.stick = e.pointerId; this.ox = e.clientX; this.oy = e.clientY; this.draw(0, 0) } } else if (this.look < 0) { this.look = e.pointerId; this.lx = e.clientX; this.ly = e.clientY }
    })
    pad.addEventListener('pointermove', e => {
      if (e.pointerId === this.stick) { let x = (e.clientX - this.ox) / R, y = (e.clientY - this.oy) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l } const m = Math.min(l, 1), k = m < .15 ? 0 : 1; this.mx = -x * k; this.mz = -y * k; this.sprint = m > SPRINT && -y > .75; this.draw(x, y) }
      else if (e.pointerId === this.look) { h.look(e.clientX - this.lx, e.clientY - this.ly); this.lx = e.clientX; this.ly = e.clientY; this.lastLook = performance.now() }
    })
    const end = (e: PointerEvent) => { if (e.pointerId === this.stick) this.center(); if (e.pointerId === this.look) this.look = -1 }; pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end)
    this.attackButton(); const btn = (id: string, down: () => void, up?: () => void) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); down() }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { b.classList.remove('on'); up?.() }) }
    btn('bBlock', () => h.block(true), () => h.block(false)); btn('bDodge', () => h.dodge()); $('bPause').addEventListener('click', () => h.pause())
    for (const k of ['light', 'heavy'] as const) $('pick-' + k).addEventListener('click', () => h.armor(k)); addEventListener('blur', () => this.reset())
  }
  private attackButton() {
    const b = $('bAtk'); let id = -1, x = 0, y = 0, fired = false, timer = 0
    const fire = (d: AttackDir | null) => { if (fired) return; fired = true; clearTimeout(timer); if (d) b.dataset.d = d; this.h.attack(d) }
    b.addEventListener('pointerdown', e => { if (id >= 0) return; e.preventDefault(); b.setPointerCapture(e.pointerId); id = e.pointerId; x = e.clientX; y = e.clientY; fired = false; b.classList.add('on'); timer = window.setTimeout(() => fire(null), WAIT) })
    b.addEventListener('pointermove', e => { if (e.pointerId !== id || fired) return; const dx = e.clientX - x, dy = e.clientY - y; if (Math.hypot(dx, dy) >= SWIPE) fire(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'left' : 'right') : dy < 0 ? 'over' : 'thrust') })
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; if (e.type === 'pointerup') fire(null); else clearTimeout(timer); id = -1; b.classList.remove('on'); delete b.dataset.d; this.h.release() }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up)
  }
  private draw(x: number, y: number) { const s = $('stick'); s.classList.add('on'); s.style.left = this.ox + 'px'; s.style.top = this.oy + 'px'; s.style.bottom = 'auto'; ($('knob')).style.transform = `translate(${x * R * .8}px,${y * R * .8}px)`; s.classList.toggle('run', this.sprint) }
  private center() { this.stick = -1; this.mx = this.mz = 0; this.sprint = false; const s = $('stick'); s.className = ''; s.removeAttribute('style'); $('knob').style.transform = '' }
  reset() { this.center(); this.look = -1; this.h.release(); this.h.block(false) }
}
