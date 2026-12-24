import * as T from 'three'
/** 단일 HTML 판에서는 에셋이 파일 안에 들어 있다(tools/pack_single.mjs) */
export const asset = (f: string): string => (globalThis as { ASSETS?: Record<string, string> }).ASSETS?.[f] ?? f
const loader = new T.TextureLoader(), cache = new Map<string, T.Texture>()
export function tex(file: string, srgb = false, repeat = 1, flipY = true) {
  const k = [file, srgb, repeat, flipY].join(); let t = cache.get(k); if (t) return t
  t = loader.load(asset(file)); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.setScalar(repeat); t.anisotropy = 4; t.flipY = flipY; if (srgb) t.colorSpace = T.SRGBColorSpace; cache.set(k, t); return t
}
export interface Grime { blood: { value: number }; mud: { value: number }; legs?: { value: T.Vector4[] } }
/** 미리 구워 둔 타일링 잡음(가로 16칸). 픽셀마다 잡음을 계산하지 않기 위해 쓴다 */
export const noiseTex = (() => {
  const N = 256, d = new Uint8Array(N * N * 4); let s = 77; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
  const layer = (c: number) => { const g = Array.from({ length: c * c }, r); return (x: number, y: number) => { const u = x / N * c, v = y / N * c, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, a = f * f * (3 - 2 * f), b = h * h * (3 - 2 * h), q = (m: number, n: number) => g[(n % c) * c + m % c]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b } }
  for (let k = 0; k < 4; k++) { const A = layer(16), B = layer(32), C = layer(64); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[(y * N + x) * 4 + k] = 255 * Math.min(1, Math.max(0, .5 + (.5 * A(x, y) + .3 * B(x, y) + .2 * C(x, y) - .5) * 1.12)) }
  const t = new T.DataTexture(d, N, N); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t
})()
/** 싸울수록 쌓이는 진흙과 피. 기준 자세의 좌표를 써서 몸에 붙어 있다 */
export function grime(m: T.MeshStandardMaterial, g: Grime, blade = false, skirt = 0, hide = '') {
  m.onBeforeCompile = s => {
    s.uniforms.uNoise = { value: noiseTex }; s.uniforms.uBlood = g.blood; s.uniforms.uMud = g.mud
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest=position;')
    if (skirt && g.legs) {
      // 옷자락이 허벅지를 뚫지 않게 다리 캡슐 밖으로 민다
      s.uniforms.uLeg = g.legs
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uLeg[4];').replace('#include <skinning_vertex>', `#include <skinning_vertex>
      if(position.y<1.0&&abs(position.x)<.36)for(int i=0;i<2;i++){vec3 a=uLeg[i*2].xyz,b=uLeg[i*2+1].xyz,d=b-a;float t=clamp(dot(transformed-a,d)/dot(d,d),0.,1.15);vec3 q=transformed-a-d*t;float l=max(length(q),1e-4),r=mix(uLeg[i*2].w,uLeg[i*2+1].w,min(t,1.))+${skirt.toFixed(3)},h=clamp(.5+.5*(r-l)/.03,0.,1.);transformed+=q/l*(mix(l,r,h)+.03*h*(1.-h)-l)*smoothstep(1.,.9,position.y);}`)
    }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest;uniform sampler2D uNoise;uniform float uBlood,uMud;float gB,gM;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      ${hide}
      { vec4 n1=texture2D(uNoise,vRest.xy*.69),n2=texture2D(uNoise,vRest.zy*.69+.37);float a=(n1.r+n2.g)*.5,b=(texture2D(uNoise,vRest.xy*2.1).b+texture2D(uNoise,vRest.zy*2.1+.2).a)*.5;a=.5+(a-.5)*1.35;b=.5+(b-.5)*1.35;
        gM=${blade ? '0.' : 'smoothstep(.0,.16,(a*.55+b*.45)-.62+(uMud*.42+.20)*smoothstep(.95,.05,vRest.y)+uMud*.05)'};
        gB=smoothstep(.0,.05,(a*.7+b*.3)-(1.-uBlood*${blade ? '.72' : '.42'}));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.060,.038)*(.7+.6*b),gM*.88);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.006,.004)*(.6+.6*a),gB*.93); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,gM);roughnessFactor=mix(roughnessFactor,.34,gB);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor*=(1.-gM)*(1.-gB);')
  }
  m.customProgramCacheKey = () => 'grime' + blade + skirt + hide; return m
}
const D = 'textures/'
export const TEAM = [new T.Color(.30, .035, .028), new T.Color(.05, .085, .17)]
export function soldierMaterials(model: string, team: number, g: Grime): Record<string, T.Material> {
  const pbr = (n: string, rep: number, o: T.MeshStandardMaterialParameters = {}) => grime(new T.MeshStandardMaterial({ map: tex(D + n + '_c.jpg', true, rep), normalMap: tex(D + n + '_n.jpg', false, rep), roughnessMap: tex(D + n + '_r.jpg', false, rep), metalnessMap: tex(D + n + '_r.jpg', false, rep), metalness: 1, roughness: 1, vertexColors: true, side: T.DoubleSide, ...o }), g, false, n === 'gambeson' ? .012 : n === 'mail' ? .022 : 0)
  const ns = (x: number) => new T.Vector2(x, x)
  const skin = grime(new T.MeshPhysicalMaterial({ map: tex(D + `skin_${model}.jpg`, true, 1, false), normalMap: tex(D + 'skin_n.jpg', false, 14), normalScale: ns(.35), roughness: .56, vertexColors: true, color: new T.Color(.86, .74, .69), sheen: .25, sheenColor: new T.Color(.5, .16, .10), sheenRoughness: .55, specularIntensity: .4 }), { blood: { value: 0 }, mud: { value: 0 } }, false, 0, model === 'knight' ? '' : 'if(vRest.y<1.512)discard;')
  const card = (n: string, c = 0xffffff) => new T.MeshStandardMaterial({ map: tex(D + n + '.png', true, 1, false), color: c, transparent: true, alphaTest: .04, depthWrite: false, roughness: .8, side: T.DoubleSide })
  const eye = new T.MeshPhysicalMaterial({ map: tex(D + `eye_${model}.png`, true, 1, false), color: 0xd8d2cc, roughness: .12, clearcoat: 1, clearcoatRoughness: .04, alphaTest: .5 })
  return {
    skin, eye, brow: card('brow_' + model, 0x6b5a4c), lash: card('lash', 0x443830),
    steel: pbr('steel', 2, { normalScale: ns(.8), envMapIntensity: 1.25 }), mail: pbr('mail', 18, { envMapIntensity: 1.2 }),
    gambeson: pbr('gambeson', 5, { color: TEAM[team], normalScale: ns(1.3) }), wool: grime(pbr('wool', 4, { color: model === 'knight' ? 0x4a4038 : 0x6d6250 }), g, false, 0, model === 'knight' ? '' : 'if(vRest.y>.70)discard;'),
    leather: pbr('leather', 1, { color: 0xb09a88 }), linen: pbr('linen', 1, {}), wood: pbr('leather', 6, { color: 0x8a6a50 }),
    brass: grime(new T.MeshStandardMaterial({ color: 0x9a7038, metalness: 1, roughness: .42, vertexColors: true }), g),
    plume: new T.MeshStandardMaterial({ color: TEAM[team].clone().multiplyScalar(.6), roughness: .95, side: T.DoubleSide, vertexColors: true }),
  }
}
