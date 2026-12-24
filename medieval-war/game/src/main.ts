import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { ArmorKind, ARMOR, AttackDir, COMBAT, Difficulty, LONGSWORD, STEP } from './data'
import { Brain } from './ai'
import { Audio3 } from './audio'
import { Clock } from './clock'
import { Ev, Fighter, Input, noInput, separate } from './fighter'
import { FX } from './fx'
import { AutoQuality, Level, QUALITY } from './perf'
import { Physics } from './ragdoll'
import { Touch } from './touch'
import { SoldierView, loadSoldiers } from './view'
import { BOUND, SUN, buildWorld } from './world'

const $ = <E extends HTMLElement>(id: string) => document.getElementById(id) as E, q = new URLSearchParams(location.search)
// 해 하나의 그림자를 둘로 나눈다: 움직이는 병사(매 프레임)와 건물(한 번만). 두 번째 빛은 그림자만 빌려준다
{ const C = T.ShaderChunk as Record<string, string>, k = 'lights_fragment_begin', i = C[k].indexOf('NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'); C[k] = C[k].slice(0, i) + C[k].slice(i).replace('\t\tRE_Direct( directLight', `
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX == 0 ) && NUM_DIR_LIGHT_SHADOWS > 1
		directionalLightShadow = directionalLightShadows[ 1 ];
		directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
		#endif
		#if UNROLLED_LOOP_INDEX == 0
		RE_Direct( directLight`).replace(/(#if UNROLLED_LOOP_INDEX == 0\n\t\tRE_Direct\([^;]*;)/, '$1\n\t\t#endif') }
const coarse = matchMedia('(pointer: coarse)').matches, saved = (() => { try { return localStorage.getItem('gfx') } catch { return null } })() ?? 'auto'; if (['auto', 'low', 'mid', 'high'].includes(saved)) $<HTMLSelectElement>('gfx').value = saved
let level: Level = saved === 'low' || saved === 'mid' || saved === 'high' ? saved : coarse ? 'low' : 'mid', auto: AutoQuality | null = null
const canvas = $<HTMLCanvasElement>('c'), R = new T.WebGLRenderer({ canvas, antialias: level === 'low', powerPreference: 'high-performance' })
R.info.autoReset = false; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.0
const scene = new T.Scene(), cam = new T.PerspectiveCamera(58, 1, .05, 400), sun = new T.DirectionalLight(0xffe0bd, 2.6), shade = new T.DirectionalLight(0x000000, 1); scene.environmentIntensity = .85
for (const [l, r] of [[sun, 7], [shade, 24]] as const) { l.castShadow = true; l.shadow.bias = -.0002; l.shadow.normalBias = .018; Object.assign(l.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 90 }); l.position.copy(SUN).multiplyScalar(45); scene.add(l, l.target) } shade.shadow.autoUpdate = false
const comp = new EffectComposer(R, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType })), bloom = new UnrealBloomPass(new T.Vector2(1, 1), .22, .5, .95); comp.addPass(new RenderPass(scene, cam)); comp.addPass(bloom); comp.addPass(new OutputPass())
function size() { const w = innerWidth, h = innerHeight, Q = QUALITY[level]; R.setPixelRatio(Math.min(devicePixelRatio, Q.ratio) * (auto?.scale ?? 1)); R.setSize(w, h, false); if (Q.post) { comp.setPixelRatio(R.getPixelRatio()); comp.setSize(w, h) } cam.aspect = w / h; cam.updateProjectionMatrix() }
const draw = (dt: number) => { if (QUALITY[level].post) comp.render(dt); else R.render(scene, cam) }
/** 화질 단계를 바꾸고 건물 그림자를 다시 굽는다 */
function quality(l: Level) {
  level = l; const Q = QUALITY[l]; for (const t of [comp.renderTarget1, comp.renderTarget2]) { t.samples = Q.samples; t.dispose() } if (!Q.post) { comp.setPixelRatio(1); comp.setSize(1, 1) } size(); if (!world) return
  for (const [s, n] of [[sun, Q.shadow], [shade, Q.world]] as const) if (s.shadow.mapSize.x !== n || !s.shadow.map) { s.shadow.mapSize.setScalar(n); s.shadow.map?.dispose(); s.shadow.map = null as never }
  world.quality(l); fx.light.visible = Q.lamps > 0; const V = [vMe, vFoe, ...phys.dolls.map(d => d.v)]; for (const v of V) { v?.detail(Q.lod); v?.show(false) }
  const tiny = new T.WebGLRenderTarget(1, 1); for (const o of world.still) o.castShadow = true; sun.shadow.autoUpdate = true; shade.shadow.needsUpdate = true; R.setRenderTarget(tiny); R.render(scene, cam); R.setRenderTarget(null); tiny.dispose(); for (const o of world.still) o.castShadow = false; for (const v of V) v?.show(true)
}
addEventListener('resize', size)

const fx = new FX(scene), snd = new Audio3(), phys = new Physics(), clock = new Clock()
let assets: Awaited<ReturnType<typeof loadSoldiers>>, world: Awaited<ReturnType<typeof buildWorld>>, me: Fighter, foe: Fighter, vMe: SoldierView, vFoe: SoldierView, brain: Brain, autoBrain: Brain | null = null
let noLock = false, playing = false, paused = false, score = [0, 0], yaw = 0, pitch = .08, mdx = 0, mdy = 0, dirNow: AttackDir = 'right', alt = false, hurtT = 0, slow = 0, slowScale = 1, dbg = false, time = 0
const keys = new Set<string>(), press = { attack: null as AttackDir | null, hold: false, dodge: false, block: false }, choice = { armor: 'light' as ArmorKind, foe: 'heavy' as ArmorKind, lv: 'normal' as Difficulty }, camPos = new T.Vector3(), camAt = new T.Vector3()
const respawn = { me: 0, foe: 0 }

function make(team: number, kind: ArmorKind, name: string) { const f = new Fighter(name, kind, assets[kind].rest, team), v = new SoldierView(f, assets[kind], scene); f.mud = .12; v.detail(QUALITY[level].lod); return [f, v] as const }
function placeMe() { [me, vMe] = make(1, choice.armor, '나'); me.spawn(new T.Vector3(0, 0, -3.6), 0); yaw = 0; pitch = .08; if (autoBrain) autoBrain.me = me; camPos.set(0, 0, 0) }
function placeFoe() { [foe, vFoe] = make(0, choice.foe, ARMOR[choice.foe].name); const p = new T.Vector3(0, 0, 3.8); if (me && p.distanceTo(me.pos) < 4) p.z = -5.5; foe.spawn(p, Math.atan2(me.pos.x - p.x, me.pos.z - p.z)); brain = new Brain(foe, choice.lv) }
function reset() { for (const d of [...phys.dolls]) phys.remove(d); if (me && !vMe.ragdoll) vMe.dispose(); if (foe && !vFoe.ragdoll) vFoe.dispose(); score = [0, 0]; respawn.me = respawn.foe = 0; placeMe(); placeFoe(); updScore() }
const updScore = () => ($('score').textContent = `${score[0]} : ${score[1]}`)

function input(): Input {
  if (!playing) return noInput(me.yaw)
  if (autoBrain) return autoBrain.think(foe, STEP)
  const k = (a: string) => +keys.has(a), I = noInput(yaw); I.mx = k('KeyA') - k('KeyD'); I.mz = k('KeyW') - k('KeyS'); I.sprint = keys.has('ShiftLeft'); I.block = press.block; I.attack = press.attack; I.hold = press.hold; I.dodge = press.dodge; if (touch.on) { I.mx = touch.mx; I.mz = touch.mz; I.sprint = touch.sprint } press.attack = null; press.dodge = false
  I.look = foe.alive && foe.pos.distanceTo(me.pos) < 7 ? foe.pos.clone().add(new T.Vector3(0, 1.55, 0)) : cam.position.clone().add(cam.getWorldDirection(new T.Vector3()).multiplyScalar(12))
  // 공격할 때만 살짝 상대 쪽으로 몸을 맞춘다
  if (foe.alive && me.state === 'windup') { const d = foe.pos.clone().sub(me.pos), a = Math.atan2(d.x, d.z) - yaw, w = Math.atan2(Math.sin(a), Math.cos(a)); if (d.length() < 3 && Math.abs(w) < .55) I.yaw = yaw + w * .7 }
  return I
}
function events(E: Ev[]) {
  for (const e of E) switch (e.t) {
    case 'swing': snd.swing(e.a.rig.tip, e.heavy); break
    case 'step': snd.step(e.pos, e.a.kind === 'heavy', e.hard); if (e.hard > .5) fx.mud(e.pos, 5); e.a.mud = Math.min(1, e.a.mud + .0022); break
    case 'dodge': fx.dust(e.a.pos, 6); fx.mud(e.a.pos, 8); break
    case 'block': snd.clash(e.point, e.heavy ? 1.2 : 1); fx.spark(e.point, e.a.pos.clone().sub(e.b.pos).setY(.8), e.heavy ? 42 : 26, 1); fx.kick(.45); break
    case 'parry': snd.parry(e.point); fx.spark(e.point, new T.Vector3(0, 1, 0), 75, 1.5); fx.kick(.7); slow = .16; slowScale = .45; break
    case 'hit': {
      fx.hit(e.i); if (e.i.armor === 'plate') snd.plate(e.i.point, e.i.heavy); else snd.flesh(e.i.point, e.i.heavy); if (e.b === me) hurtT = 1; if (touch.on && (e.b === me || e.a === me)) navigator.vibrate?.(e.b === me ? 45 : 18)
      if (e.i.armor !== 'plate' || e.i.killed) e.a.wounds = Math.min(.55, e.a.wounds + .10)
      if (e.i.killed) { const mine = e.b === me; phys.kill(mine ? vMe : vFoe, e.i.dir, e.i.point, e.i.heavy ? 1.4 : 1); snd.fall(e.b.pos, e.b.kind === 'heavy'); fx.dust(e.b.pos, 10); score[mine ? 1 : 0]++; updScore(); respawn[mine ? 'me' : 'foe'] = COMBAT.respawn; snd.horn(!mine); slow = .5; slowScale = .35 }
    }
  }
}
function step() {
  const E: Ev[] = [], a = input(), b = brain.think(me, STEP); me.step(a, [foe], E); foe.step(b, [me], E); separate([me, foe], world.obs, BOUND); events(E); phys.step(); time += STEP
  if (respawn.me > 0 && (respawn.me -= STEP) <= 0) { fx.drop(me); placeMe(); if (foe.alive && foe.pos.distanceTo(me.pos) < 4) me.pos.z = me.pos.z > 0 ? -7 : 5.5; me.spawn(me.pos.clone(), Math.atan2(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z)); yaw = me.yaw }
  if (respawn.foe > 0 && (respawn.foe -= STEP) <= 0) { fx.drop(foe); placeFoe() }
  while (phys.dolls.length > QUALITY[level].corpses) phys.remove(phys.dolls[0])
}
function camera(dt: number, a: number) {
  const p = vMe.ragdoll ? vMe.bones[0].position.clone().setY(0) : new T.Vector3().lerpVectors(me.pos, me.pos, a), y = autoBrain ? me.yaw + Math.sin(time * .13) * .9 : yaw
  const f = new T.Vector3(Math.sin(y), 0, Math.cos(y)), r = new T.Vector3(-f.z, 0, f.x), zoom = press.block ? 2.15 : 2.5
  const want = p.clone().addScaledVector(f, -zoom * Math.cos(pitch)).addScaledVector(r, .62).add(new T.Vector3(0, 1.62 + Math.sin(pitch) * zoom, 0)); want.y = Math.max(.3, want.y); const l = Math.hypot(want.x, want.z); if (l > BOUND + 1.2) { want.x *= (BOUND + 1.2) / l; want.z *= (BOUND + 1.2) / l }
  const at = p.clone().addScaledVector(f, 3).addScaledVector(r, .30).add(new T.Vector3(0, 1.42 - Math.sin(pitch) * 3, 0)); if (camPos.lengthSq() === 0) { camPos.copy(want); camAt.copy(at) }
  const k = 1 - Math.exp(-16 * dt); camPos.lerp(want, k); camAt.lerp(at, 1 - Math.exp(-28 * dt)); cam.position.copy(camPos); cam.lookAt(camAt)
  if (fx.shake > 0) { const s = fx.shake * fx.shake; cam.rotateZ(Math.sin(time * 90) * .014 * s); cam.rotateX(Math.sin(time * 113) * .011 * s); cam.rotateY(Math.cos(time * 97) * .009 * s) }
  const run = T.MathUtils.smoothstep(me.vel.length(), 4, 6); cam.fov += ((cam.aspect < 1 ? 70 : 58) + run * 5 - (press.block ? 4 : 0) - cam.fov) * (1 - Math.exp(-7 * dt)); cam.updateProjectionMatrix()
}
let last = 0, fps = 60
const dbgLines = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: 0x4dff88, depthTest: false })); dbgLines.frustumCulled = false; dbgLines.renderOrder = 99; scene.add(dbgLines)
function frame(now: number) {
  const raw = (now - last) / 1000, dt = Math.min(raw, .1); last = now; fps += (1 / Math.max(dt, .001) - fps) * .05; tick(dt); if (auto && playing && !paused && auto.frame(raw)) { if (auto.level !== level) quality(auto.level); else size() } requestAnimationFrame(frame)
}
function tick(dt: number) {
  let sdt = paused ? 0 : dt; if (slow > 0) { slow -= dt; sdt *= slowScale }
  const a = clock.advance(sdt, step); vMe.update(a); vFoe.update(a); phys.apply(); vMe.legsUpdate(); vFoe.legsUpdate(); for (const d of phys.dolls) d.v.legsUpdate(); fx.trail(vMe, sdt); fx.trail(vFoe, sdt); fx.update(sdt); world.update(time, sdt); for (const p of world.fires) if (sdt && Math.random() < sdt * 5) fx.ember(p); for (const p of world.smoke) if (sdt && Math.random() < sdt * 2.2) fx.smoke(p, .34, .35)
  if (playing && !paused) aim(dt)
  if (playing) camera(dt, a); else if (!shot) { const t = performance.now() / 14000; cam.position.set(Math.sin(t) * 1.3 - 1.5, 1.45, -6.1); cam.lookAt(-1.55, 1.12, 0); cam.fov = 45; cam.updateProjectionMatrix() }
  snd.ear.copy(cam.position); snd.right.setFromMatrixColumn(cam.matrixWorld, 0); hud(dt); { const c = playing ? me.pos.clone().lerp(foe.pos, .5) : me.pos; if (c.distanceTo(sun.target.position) > 1.2) { sun.target.position.copy(c).setY(0); sun.position.copy(SUN).multiplyScalar(45).add(sun.target.position) } }
  R.info.reset(); draw(dt)
}
function hud(dt: number) {
  if (!playing) return; hurtT = Math.max(0, hurtT - dt * 1.8); $('hurt').style.opacity = String(Math.min(1, hurtT * .45 + (me.hp < 35 ? .22 : 0))); $('hp').style.transform = `scaleX(${me.hp / 100})`; $('st').style.transform = `scaleX(${me.stamina / 100})`; $('foeHp').style.transform = `scaleX(${foe.hp / 100})`; $('foeName').textContent = foe.name; $('wpn').textContent = LONGSWORD.name + ' · ' + me.A.name
  document.querySelectorAll<HTMLElement>('#ret u').forEach(u => u.classList.toggle('on', u.dataset.d === dirNow)); mdx *= Math.exp(-7 * dt); mdy *= Math.exp(-7 * dt)
  const m = respawn.me > 0 ? (respawn.me > COMBAT.respawn - 2 ? '쓰러졌다' : `쓰러졌다<small>${Math.ceil(respawn.me)}초 뒤 합류<br>${touch.on ? '갈아입을 갑옷' : `1 경장 보병 · 2 중장 기사 (현재: ${ARMOR[choice.armor].name})`}</small>`) : respawn.foe > 0 ? '승리<small>다음 상대가 온다</small>' : ''; if ($('msg').innerHTML !== m) $('msg').innerHTML = m
  document.body.classList.toggle('dead', respawn.me > 0 && !autoBrain); for (const k of ['light', 'heavy']) $('pick-' + k).classList.toggle('sel', choice.armor === k)
  $('dbg').hidden = !dbg; dbgLines.visible = dbg
  if (dbg) {
    $('dbg').textContent = `FPS ${fps.toFixed(0)}  화질 ${level}${auto ? ' 자동' : ''} ${R.domElement.width}x${R.domElement.height}  삼각형 ${(R.info.render.triangles / 1000).toFixed(0)}k\n` + [me, foe].map(f => `${f.name}  ${f.state} ${f.t.toFixed(2)}s  ${f.attack}${f.heavy ? '(강)' : ''}\n  체력 ${f.hp.toFixed(0)}  기력 ${f.stamina.toFixed(0)}  속도 ${f.vel.length().toFixed(2)} m/s  막기 ${f.blocking ? f.blockT.toFixed(2) : '-'}`).join('\n') + `\n거리 ${me.pos.distanceTo(foe.pos).toFixed(2)} m`
    const P: number[] = []; for (const f of [me, foe]) if (f.alive) { for (const c of f.capsules()) for (let i = 0; i < 6; i++) { const o = new T.Vector3(Math.cos(i * 1.047) * c.r, 0, Math.sin(i * 1.047) * c.r); P.push(...c.a.clone().add(o).toArray(), ...c.b.clone().add(o).toArray()) } P.push(...f.rig.hilt.toArray(), ...f.rig.tip.toArray()) } dbgLines.geometry.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  }
}
function pick() { const ax = Math.abs(mdx), ay = Math.abs(mdy); if (Math.max(ax, ay) < 5) return; dirNow = ax > ay ? (mdx > 0 ? 'left' : 'right') : mdy < 0 ? 'over' : 'thrust' }
addEventListener('keydown', e => { if (e.code === 'F1') { e.preventDefault(); dbg = !dbg } if (!playing) return; if (e.code === 'Escape') { if (autoBrain) stopWatch(); else if (noLock) menu(true) } keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); press.dodge = true } if (respawn.me > 0) { if (e.code === 'Digit1') choice.armor = 'light'; if (e.code === 'Digit2') choice.armor = 'heavy' } })
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear()); addEventListener('contextmenu', e => e.preventDefault())
addEventListener('mousemove', e => { if (touch.on || !playing || paused || autoBrain || (document.pointerLockElement !== canvas && !noLock)) return; const s = .0021 * +$<HTMLInputElement>('sens').value; yaw -= e.movementX * s; pitch = T.MathUtils.clamp(pitch + e.movementY * s, -.45, .75); mdx += e.movementX; mdy += e.movementY; pick() })
addEventListener('mousedown', e => { if (touch.on || !playing || paused) return; if (e.button === 0) { if (Math.max(Math.abs(mdx), Math.abs(mdy)) < 5) { alt = !alt; dirNow = alt ? 'right' : 'left' } press.attack = dirNow; press.hold = true } if (e.button === 2) press.block = true })
addEventListener('mouseup', e => { if (touch.on) return; if (e.button === 0) press.hold = false; if (e.button === 2) press.block = false })
const touch = new Touch({
  active: () => playing && !paused && !autoBrain, dodge: () => { press.dodge = true }, release: () => { press.hold = false }, block: on => { press.block = on },
  look: (dx, dy) => { const s = .0052 * +$<HTMLInputElement>('sens').value; yaw -= dx * s; pitch = T.MathUtils.clamp(pitch + dy * s * .7, -.45, .75) },
  attack: d => { if (d) dirNow = d; else { alt = !alt; dirNow = alt ? 'right' : 'left' } press.attack = dirNow; press.hold = true },
  pause: () => { if (autoBrain) stopWatch(); else { touch.reset(); menu(true) } }, armor: k => { choice.armor = k },
})
/** 터치에서는 손가락이 시점을 놓았을 때 가까운 상대 쪽으로 천천히 돌린다 */
function aim(dt: number) {
  if (!touch.on || autoBrain || !me.alive || !foe.alive || !$<HTMLInputElement>('aim').checked || performance.now() - touch.lastLook < 450) return
  const d = foe.pos.clone().sub(me.pos), l = d.length(); if (l > 9 || l < .5) return; const w = Math.atan2(d.x, d.z) - yaw, a = Math.atan2(Math.sin(w), Math.cos(w)); yaw += a * (1 - Math.exp(-(l < 4 ? 5 : 2.5) * dt)); pitch += (.08 - pitch) * (1 - Math.exp(-1.5 * dt))
}
const val = (n: string) => document.querySelector<HTMLInputElement>(`input[name=${n}]:checked`)!.value
function menu(open: boolean) { $('menu').hidden = !open; $('hud').hidden = open; document.body.classList.toggle('fight', !open); paused = open && playing; $('go').textContent = playing ? '계속 싸우기' : '결투 시작' }
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas && playing && !autoBrain) menu(true) })
let gfx = $<HTMLSelectElement>('gfx').value; if (gfx === 'auto') auto = new AutoQuality(level, !coarse)
$('menu').addEventListener('change', () => { if (['armor', 'foe', 'lv'].some(n => val(n) !== (choice as Record<string, string>)[n])) $('go').textContent = '결투 시작'; snd.setVolume(+$<HTMLInputElement>('vol').value); fx.bloodLevel = +$<HTMLSelectElement>('blood').value; fx.shakeOn = $<HTMLInputElement>('shake').checked; const g = $<HTMLSelectElement>('gfx').value; if (g !== gfx) { gfx = g; try { localStorage.setItem('gfx', g) } catch { /* 저장 불가 */ } auto = g === 'auto' ? new AutoQuality(coarse ? 'low' : 'mid', !coarse) : null; quality(auto ? auto.level : g as Level) } })
$('go').onclick = () => {
  const c = { armor: val('armor') as ArmorKind, foe: val('foe') as ArmorKind, lv: val('lv') as Difficulty }, changed = !playing || JSON.stringify(c) !== JSON.stringify(choice); Object.assign(choice, c); if (changed) { playing = true; paused = false; reset() } menu(false); snd.start(); snd.setVolume(+$<HTMLInputElement>('vol').value)
  if (touch.on) { full(); return }
  const l = canvas.requestPointerLock() as unknown as Promise<void> | undefined; l?.catch?.(() => { noLock = true }) }
/** 휴대폰은 전체 화면과 가로 고정을 시도한다. 안 되는 기기에서는 그대로 진행한다 */
function full() { const e = document.documentElement; if (document.fullscreenElement || !e.requestFullscreen) return; e.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => { }) }
document.addEventListener('visibilitychange', () => { if (document.hidden && playing && !paused && !autoBrain && touch.on) { touch.reset(); menu(true) } })
// 관전: AI끼리 싸운다. 화면을 누르거나 Esc로 끝낸다
const watch = () => { Object.assign(choice, { armor: val('armor'), foe: val('foe'), lv: val('lv') }); playing = true; paused = false; reset(); autoBrain = new Brain(me, choice.lv); menu(false); snd.start(); snd.setVolume(+$<HTMLInputElement>('vol').value) }
const stopWatch = () => { autoBrain = null; menu(true); playing = false; paused = true; $('go').textContent = '결투 시작' }
$('watch').onclick = watch; canvas.addEventListener('click', () => { if (autoBrain) stopWatch() })
let shot = false
const loaded = new Promise<void>(r => { T.DefaultLoadingManager.onLoad = r; T.DefaultLoadingManager.onProgress = (_u, n, t) => { $('go').textContent = `불러오는 중 ${Math.round(n / t * 100)}%` } })
async function boot() {
  ;[assets, world] = await Promise.all([loadSoldiers(), buildWorld(scene, R)]); await phys.init(world.obs)
  ;[me, vMe] = make(1, 'light', '나'); me.spawn(new T.Vector3(-2.35, 0, .1), Math.PI - .25); [foe, vFoe] = make(0, 'heavy', '기사'); foe.spawn(new T.Vector3(-3.7, 0, .5), Math.PI - .55); brain = new Brain(foe, 'normal')
  const idle = brain; idle.think = () => noInput(foe.yaw);
  quality(level); await loaded; T.DefaultLoadingManager.onProgress = () => { }; await R.compileAsync(scene, cam); $<HTMLButtonElement>('go').disabled = $<HTMLButtonElement>('watch').disabled = false; menu(true)
  Object.assign(window, { G: { T, scene, cam, get me() { return me }, get foe() { return foe }, get vMe() { return vMe }, get vFoe() { return vFoe }, fx, phys, tick, step, noInput, setShot: (b: boolean) => { shot = b }, events, choice, reset, setYaw: (y: number, p: number) => { yaw = y; pitch = p }, play: () => { playing = true; reset(); menu(false) }, auto: () => { playing = true; reset(); autoBrain = new Brain(me, 'normal'); menu(false) }, press, comp, R, draw, quality, get level() { return level } } })
  if (q.has('auto')) (window as any).G.auto(); if (!q.has('manual')) requestAnimationFrame(t => { last = t; frame(t) })
}
boot().catch(e => { $('go').textContent = '불러오기 실패'; console.error(e) })
