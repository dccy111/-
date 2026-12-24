// dist/를 HTML 파일 하나로 합친다. 서버 없이 더블클릭으로 열 수 있다.
import fs from 'node:fs'
import path from 'node:path'
const out = process.argv[2], mime = { '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' }, A = {}
for (const d of ['models', 'textures']) for (const f of fs.readdirSync(`dist/${d}`)) A[`${d}/${f}`] = `data:${mime[path.extname(f)]};base64,` + fs.readFileSync(`dist/${d}/${f}`).toString('base64')
let h = fs.readFileSync('dist/index.html', 'utf8'), js = ''
h = h.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, f) => `<style>${fs.readFileSync('dist/' + f, 'utf8')}</style>`)
h = h.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, f) => { js = fs.readFileSync('dist/' + f, 'utf8').replace(/<\/script/gi, '<\\/script'); return '' })
if (!js || h.includes('href="./')) throw new Error('dist/index.html 형식이 예상과 다릅니다')
h = h.replace('</body>', () => `<script>globalThis.ASSETS=${JSON.stringify(A)}</script>\n<script type="module">${js}</script>\n</body>`)
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, h); console.log(out, (h.length / 1048576).toFixed(1) + 'MB')
