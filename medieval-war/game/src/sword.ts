import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Grime, grime, tex } from './materials'
/** 15세기 롱소드(오크숏 XVIIIa형). 원점 = 오른손이 쥐는 점, +Y = 칼끝, +Z = 날 */
export function makeSword(blade: number, g: Grime) {
  const G = new T.Group(), y0 = .09, nv = 28, pos: number[] = [], uv: number[] = [], ix: number[] = []
  // 마름모 단면에 얕은 홈
  const prof = (t: number) => { const w = (.0255 - .0095 * t) * (t > .94 ? Math.sqrt(Math.max(0, (1 - t) / .06)) : 1), h = (.0034 - .0014 * t) * (t > .94 ? .4 + .6 * (1 - t) / .06 : 1), f = t < .5 ? 1 - T.MathUtils.smoothstep(t, .34, .5) : 0; return [[0, w], [h * .62, w * .55], [h * (1 - .45 * f), w * .18], [h * (1 - .55 * f), 0], [h * (1 - .45 * f), -w * .18], [h * .62, -w * .55], [0, -w], [-h * .62, -w * .55], [-h * (1 - .45 * f), -w * .18], [-h * (1 - .55 * f), 0], [-h * (1 - .45 * f), w * .18], [-h * .62, w * .55]] }
  for (let i = 0; i <= nv; i++) { const t = i < 22 ? i / 22 * .94 : .94 + (i - 22) / 6 * .06; prof(t).forEach(([x, z]) => { pos.push(x, y0 + blade * t, z); uv.push(z * 8, t * 2) }) }
  for (let i = 0; i < nv; i++) for (let j = 0; j < 12; j++) { const a = i * 12 + j, b = i * 12 + (j + 1) % 12; ix.push(a, a + 12, b, b, a + 12, b + 12) }
  let b: T.BufferGeometry = new T.BufferGeometry(); b.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); b.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); b.setIndex(ix); b = b.toNonIndexed(); b.computeVertexNormals()
  const steel = new T.MeshStandardMaterial({ map: tex('textures/steel_c.jpg', true, 1), roughnessMap: tex('textures/steel_r.jpg', false, 1), normalMap: tex('textures/steel_n.jpg', false, 1), normalScale: new T.Vector2(.25, .25), color: 0xe4e6ea, metalness: 1, roughness: .62, envMapIntensity: 1.4 })
  G.add(new T.Mesh(b, grime(steel, g, true)))
  const strip = (x: T.BufferGeometry) => { const y = x.index ? x.toNonIndexed() : x; return y }
  const arm = (s: number) => { const c = new T.CylinderGeometry(.0052, .0075, .105, 10); c.rotateX(s * Math.PI / 2); c.scale(1, 1, 1); c.translate(0, .078, s * .056); const p = c.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.pow(Math.abs(p.getZ(i)) / .11, 2) * .010); return c }
  const knob = (s: number) => new T.SphereGeometry(.0088, 12, 8).translate(0, .088, s * .110), blk = new T.BoxGeometry(.016, .017, .040, 2, 2, 2).translate(0, .079, 0)
  const pom = new T.SphereGeometry(.0235, 18, 14).scale(.82, 1.25, 1).translate(0, -.222, 0), nut = new T.CylinderGeometry(.005, .007, .012, 8).translate(0, -.254, 0), col = new T.TorusGeometry(.0128, .0024, 6, 16).rotateX(Math.PI / 2)
  const fit = mergeGeometries([arm(1), arm(-1), knob(1), knob(-1), blk, pom, nut, col.clone().translate(0, .068, 0), col.clone().translate(0, -.066, 0), col.clone().translate(0, -.194, 0)].map(strip))!
  G.add(new T.Mesh(fit, grime(new T.MeshStandardMaterial({ map: tex('textures/steel_c.jpg', true, 3), roughnessMap: tex('textures/steel_r.jpg', false, 3), color: 0x9a968f, metalness: 1, roughness: 1.1 }), g, true)))
  const pts = [[.0135, .068], [.0150, .02], [.0128, -.045], [.0150, -.066], [.0135, -.11], [.0112, -.194]].map(p => new T.Vector2(p[0], p[1])).reverse(), gr = new T.LatheGeometry(new T.SplineCurve(pts).getPoints(26), 14)
  const gp = gr.attributes.position; for (let i = 0; i < gp.count; i++) { const a = Math.atan2(gp.getZ(i), gp.getX(i)), y = gp.getY(i), r = 1 + .035 * Math.sin(a + y * 420); gp.setX(i, gp.getX(i) * r * .86); gp.setZ(i, gp.getZ(i) * r * 1.08) } gr.computeVertexNormals()
  G.add(new T.Mesh(gr, new T.MeshStandardMaterial({ map: tex('textures/leather_c.jpg', true, 2), normalMap: tex('textures/leather_n.jpg', false, 2), color: 0x6a4c3a, roughness: .72, side: T.DoubleSide })))
  G.traverse(o => { o.castShadow = true; o.receiveShadow = true }); return G
}
