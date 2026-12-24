import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { MeshoptSimplifier } from 'meshoptimizer'
import { ArmorKind, ARMOR, LONGSWORD } from './data'
import { Fighter } from './fighter'
import { Grime, asset, soldierMaterials } from './materials'
import { makeSword } from './sword'
import { RestBone, restFromGLB } from './rig'

export interface SoldierAsset { scene: T.Object3D; rest: RestBone[] }
export async function loadSoldiers(): Promise<Record<ArmorKind, SoldierAsset>> {
  await MeshoptSimplifier.ready
  const L = new GLTFLoader(), one = async (k: ArmorKind) => { const b = await (await fetch(asset(`models/${ARMOR[k].model}.glb`))).arrayBuffer(); return { rest: restFromGLB(b), scene: (await L.parseAsync(b, '')).scene } }
  const [light, heavy] = await Promise.all([one('light'), one('heavy')]); return { light, heavy }
}
/** 정점은 함께 쓰고 면만 줄인 형상을 만든다 */
const lods = new Map<string, T.BufferGeometry>()
function lod(g: T.BufferGeometry, k: number) {
  if (k >= 1 || !g.index || g.index.count < 900) return g; const id = g.uuid + k, old = lods.get(id); if (old) return old
  const p = g.attributes.position, [ix] = MeshoptSimplifier.simplify(new Uint32Array(g.index.array), p.array as Float32Array, 3, Math.floor(g.index.count * k / 3) * 3, .02), o = new T.BufferGeometry(); for (const n in g.attributes) o.setAttribute(n, g.attributes[n]); o.setIndex(new T.BufferAttribute(p.count < 65536 ? new Uint16Array(ix) : ix, 1)); lods.set(id, o); return o
}
/** 전투 계산 결과를 화면의 뼈대에 옮긴다 */
export class SoldierView {
  root: T.Object3D; bones: T.Bone[]; sword: T.Group; grime: Grime = { blood: { value: 0 }, mud: { value: .12 }, legs: { value: [0, 1, 2, 3].map(() => new T.Vector4()) } }; private legs: T.Bone[]; ragdoll = false; private full: [T.SkinnedMesh, T.BufferGeometry][] = []
  constructor(public f: Fighter, asset: SoldierAsset, scene: T.Scene) {
    this.root = clone(asset.scene); const mats = soldierMaterials(ARMOR[f.kind].model, f.team, this.grime)
    this.root.traverse(o => { const m = o as T.SkinnedMesh; if (m.isSkinnedMesh) { const n = (m.material as T.Material).name; m.material = mats[n]; this.full.push([m, m.geometry]); m.castShadow = !['eye', 'lash', 'brow'].includes(n); m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = n === 'brow' || n === 'lash' ? 2 : n === 'eye' ? 1 : 0 } })
    this.bones = f.rig.rest.map(b => this.root.getObjectByName(b.name) as T.Bone); this.legs = ['ThighL', 'ShinL', 'ThighR', 'ShinR'].map(n => this.root.getObjectByName(n) as T.Bone); this.sword = makeSword(LONGSWORD.blade, this.grime); scene.add(this.root, this.sword)
  }
  update(a: number) {
    const f = this.f, R = f.rig; if (f.alive) { this.grime.blood.value += (f.wounds - this.grime.blood.value) * .2; this.grime.mud.value = f.mud }
    else this.grime.blood.value = Math.min(1, Math.max(this.grime.blood.value, f.wounds))
    if (this.ragdoll) return
    this.bones.forEach((b, i) => b.quaternion.slerpQuaternions(R.prevQ[i], R.lq[i], a)); this.bones[0].position.lerpVectors(R.prevHips, R.hips, a)
    this.sword.position.lerpVectors(R.prevSword.pos, R.sword.pos, a); this.sword.quaternion.slerpQuaternions(R.prevSword.q, R.sword.q, a)
  }
  /** 뼈가 모두 정해진 뒤 옷자락 충돌용 다리 위치를 넘긴다 */
  legsUpdate() { this.root.updateMatrixWorld(true); const v = new T.Vector3(); this.legs.forEach((b, i) => { v.setFromMatrixPosition(b.matrixWorld); this.grime.legs!.value[i].set(v.x, v.y, v.z, i % 2 ? .080 : .112) }) }
  detail(k: number) { for (const [m, g] of this.full) m.geometry = lod(g, k) }
  show(on: boolean) { this.root.visible = this.sword.visible = on }
  dispose() { this.root.removeFromParent(); this.sword.removeFromParent() }
}
