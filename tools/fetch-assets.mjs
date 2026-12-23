// Downloads high-resolution 2K CC0 PBR textures, 2K HDRI sky, 1K RGBA tropical
// leaf-bough spray atlas, and real CC0 glTF 3D models (birds, Bhetki fish, ducks,
// foxes, horses, and Poly Haven scanned tropical fern & calathea undergrowth) into public/assets.
// Usage: node tools/fetch-assets.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const OUT_TEX = path.resolve('public/assets/tex')
const OUT_MOD = path.resolve('public/assets/models')

const TEXTURES = {
  aerial_grass_rock: 'grass',
  forest_ground_04: 'forest',
  coast_sand_01: 'sand',
  muddy_tracks: 'mud',
  rocky_terrain_03: 'rock',
  snow_02: 'snow',
  bark_brown_02: 'bark',
  palm_tree_bark: 'palmbark',
  dirt: 'dirt',
}
const RES = process.env.RES || '2k'
const FORCE_UPGRADE = process.argv.includes('--upgrade')

async function json(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(url + ' ' + r.status)
  return r.json()
}
async function download(url, file, force = false) {
  if (!force && fs.existsSync(file)) return
  const r = await fetch(url)
  if (!r.ok) throw new Error(url + ' ' + r.status)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
  console.log('✓', path.relative(process.cwd(), file), `(${(fs.statSync(file).size / 1024 / 1024).toFixed(2)} MB)`)
}

// 1. 2K Poly Haven PBR Terrain & Bark Maps
for (const [id, name] of Object.entries(TEXTURES)) {
  try {
    const f = await json(`https://api.polyhaven.com/files/${id}`)
    const pick = (k) => f[k]?.[RES]?.jpg?.url || f[k]?.['1k']?.jpg?.url
    const maps = { diff: pick('Diffuse'), nor: pick('nor_gl'), rough: pick('Rough') || pick('arm') }
    for (const [m, url] of Object.entries(maps)) {
      if (url) await download(url, path.join(OUT_TEX, `${name}_${m}.jpg`), FORCE_UPGRADE)
    }
  } catch (e) { console.warn('✗', id, e.message) }
}

// 2. 2K Poly Haven Pure Sky HDRI for PBR IBL reflections
try {
  const f = await json('https://api.polyhaven.com/files/kloofendal_48d_partly_cloudy_puresky')
  const hdrUrl = f.hdri['2k']?.hdr?.url || f.hdri['1k']?.hdr?.url
  await download(hdrUrl, path.resolve('public/assets/hdri/sky_1k.hdr'), FORCE_UPGRADE)
} catch (e) { console.warn('✗ hdri', e.message) }

// 3. Direct CC0 / MIT Textures & Real glTF 3D Fauna/Bird/Fish Models
const DIRECT = [
  ['https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/waternormals.jpg', path.join(OUT_TEX, 'waternormals.jpg')],
  ['https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/textures/planets/moon_1024.jpg', path.join(OUT_TEX, 'moon_1024.jpg')],
  ['https://dl.polyhaven.org/file/ph-assets/Models/png/1k/island_tree_02/island_tree_02_leaves_diff_1k.png', path.join(OUT_TEX, 'tropical_leaves_raw.png')],
  ['https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Stork.glb', path.join(OUT_MOD, 'Stork.glb')],
  ['https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Flamingo.glb', path.join(OUT_MOD, 'Flamingo.glb')],
  ['https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Parrot.glb', path.join(OUT_MOD, 'Parrot.glb')],
  ['https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Horse.glb', path.join(OUT_MOD, 'Horse.glb')],
  ['https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/BarramundiFish/glTF-Binary/BarramundiFish.glb', path.join(OUT_MOD, 'BarramundiFish.glb')],
  ['https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Duck/glTF-Binary/Duck.glb', path.join(OUT_MOD, 'Duck.glb')],
  ['https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Fox/glTF-Binary/Fox.glb', path.join(OUT_MOD, 'Fox.glb')],
]
for (const [url, dest] of DIRECT) {
  try { await download(url, dest, false) } catch (e) { console.warn('✗', dest, e.message) }
}

// 4. Pack real Poly Haven 3D photo-scanned tropical undergrowth models (fern_02 & calathea_orbifolia_01) into standalone .glb files!
async function downloadPolyHavenGlb(id) {
  const outGlb = path.join(OUT_MOD, `${id}.glb`)
  if (fs.existsSync(outGlb)) return
  const info = await json(`https://api.polyhaven.com/files/${id}`)
  const entry = info.gltf?.['1k']?.gltf
  if (!entry?.url) return
  const gltfJson = await json(entry.url)
  const inc = entry.include || {}

  // Fetch binary buffer + textures and pack into a single GLB 2.0 binary
  const binRel = gltfJson.buffers[0].uri
  const binBuf = Buffer.from(await (await fetch(inc[binRel].url)).arrayBuffer())
  const chunks = [binBuf]
  let offset = binBuf.length
  const pad4 = (n) => (4 - (n % 4)) % 4
  if (pad4(offset)) { const p = Buffer.alloc(pad4(offset)); chunks.push(p); offset += p.length }

  for (const img of (gltfJson.images || [])) {
    if (!img.uri || !inc[img.uri]) continue
    const imgBytes = Buffer.from(await (await fetch(inc[img.uri].url)).arrayBuffer())
    const bvIdx = gltfJson.bufferViews.length
    gltfJson.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: imgBytes.length })
    chunks.push(imgBytes)
    offset += imgBytes.length
    if (pad4(offset)) { const p = Buffer.alloc(pad4(offset)); chunks.push(p); offset += p.length }
    img.bufferView = bvIdx
    img.mimeType = img.uri.endsWith('.png') ? 'image/png' : 'image/jpeg'
    delete img.uri
  }
  delete gltfJson.buffers[0].uri
  gltfJson.buffers[0].byteLength = offset

  let jb = Buffer.from(JSON.stringify(gltfJson), 'utf8')
  if (pad4(jb.length)) jb = Buffer.concat([jb, Buffer.alloc(pad4(jb.length), 0x20)])
  const binAll = Buffer.concat(chunks)
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546C67, 0) // 'glTF'
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + jb.length + 8 + binAll.length, 8)
  const jHead = Buffer.alloc(8); jHead.writeUInt32LE(jb.length, 0); jHead.writeUInt32LE(0x4E4F534A, 4)
  const bHead = Buffer.alloc(8); bHead.writeUInt32LE(binAll.length, 0); bHead.writeUInt32LE(0x004E4942, 4)
  fs.mkdirSync(OUT_MOD, { recursive: true })
  fs.writeFileSync(outGlb, Buffer.concat([header, jHead, jb, bHead, binAll]))
  console.log('✓ packed Poly Haven 3D plant GLB:', path.relative(process.cwd(), outGlb), `(${(fs.statSync(outGlb).size / 1024 / 1024).toFixed(2)} MB)`)
}

for (const plantId of ['fern_02', 'calathea_orbifolia_01']) {
  try { await downloadPolyHavenGlb(plantId) } catch (e) { console.warn('✗ plant glb', plantId, e.message) }
}

// 5. High-res 1024x1024 RGBA tropical canopy branch-spray atlas
const sprayOut = path.join(OUT_TEX, 'canopy_spray.png')
const rawLeaves = path.join(OUT_TEX, 'tropical_leaves_raw.png')
if ((FORCE_UPGRADE || !fs.existsSync(sprayOut)) && fs.existsSync(rawLeaves)) {
  const py = `
import random, math
from PIL import Image, ImageEnhance
src = Image.open(${JSON.stringify(rawLeaves)}).convert('RGBA')
w, h = src.size
boxes = [
  (0, 0, int(w*0.16), int(h*0.52)),
  (int(w*0.16), 0, int(w*0.35), int(h*0.42)),
  (int(w*0.35), 0, int(w*0.50), int(h*0.38)),
  (int(w*0.50), 0, int(w*0.66), int(h*0.38)),
  (int(w*0.68), 0, int(w*0.84), int(h*0.44)),
  (0, int(h*0.56), int(w*0.19), h),
  (int(w*0.20), int(h*0.56), int(w*0.37), h),
  (int(w*0.40), int(h*0.58), int(w*0.58), h),
]
leaves = []
for b in boxes:
  crop = src.crop(b)
  bb = crop.getbbox()
  if bb: leaves.append(crop.crop(bb))

rng = random.Random(42)
out = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
for ring, count, rad_min, rad_max, sc_min, sc_max in [
  (0, 16, 140, 335, 0.68, 0.96),
  (1, 16, 65,  240, 0.72, 1.04),
  (2, 10, 0,   110, 0.64, 0.92),
]:
  for i in range(count):
    leaf = leaves[rng.randrange(len(leaves))].copy()
    bfac = rng.uniform(0.76, 1.16)
    rgb, a = leaf.convert('RGB'), leaf.split()[3]
    rgb = ImageEnhance.Brightness(rgb).enhance(bfac)
    rgb = ImageEnhance.Color(rgb).enhance(rng.uniform(0.95, 1.22))
    leaf = Image.merge('RGBA', (*rgb.split(), a))
    sc = rng.uniform(sc_min, sc_max)
    leaf = leaf.resize((max(24, int(leaf.width * sc)), max(24, int(leaf.height * sc))), Image.Resampling.LANCZOS)
    ang = (i / count) * 360.0 + rng.uniform(-20, 20)
    rad = rng.uniform(rad_min, rad_max)
    cx = int(512 + math.cos(math.radians(ang)) * rad)
    cy = int(512 + math.sin(math.radians(ang)) * rad)
    rot = leaf.rotate(-ang - 90 + rng.uniform(-28, 28), expand=True, resample=Image.Resampling.BICUBIC)
    out.alpha_composite(rot, (cx - rot.width // 2, cy - rot.height // 2))

out.save(${JSON.stringify(sprayOut)}, optimize=True)
print('✓ built 1024x1024 canopy_spray.png')
`
  execFileSync('python3', ['-c', py], { stdio: 'inherit' })
}
if (fs.existsSync(sprayOut) && fs.existsSync(rawLeaves)) fs.unlinkSync(rawLeaves)
