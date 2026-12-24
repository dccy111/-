import * as T from 'three'
import { Obstacle } from './fighter'
export const BOUND = 11.5
export async function buildWorld(scene: T.Scene, _r: T.WebGLRenderer) {
  const obs: Obstacle[] = []; const g = new T.Mesh(new T.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x4d4032, roughness: .9 })); g.receiveShadow = true; scene.add(g)
  return { obs, update(_t: number, _dt: number) { }, fires: [] as T.Vector3[] }
}
