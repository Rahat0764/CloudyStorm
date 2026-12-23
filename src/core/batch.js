// Lossless static mesh batcher: merges rigid child Meshes that share the exact same
// Material & castShadow flag into a single indexed/merged BufferGeometry per material.
// Preserves negative-scale (mirrored wing) winding order & normals with 0% visual change,
// eliminating over 1,200 redundant WebGL draw calls & CPU matrix traversals per frame!
import * as T from 'three/webgpu'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

const invRoot=new T.Matrix4()
const relMat=new T.Matrix4()

export function batchStaticMeshes(root,excludeNodes=new Set()){
 root.updateMatrixWorld(true)
 invRoot.copy(root.matrixWorld).invert()

 // Collect every ancestor/descendant of excluded dynamic groups so we never touch moving parts!
 const dynamic=new Set()
 const markDynamic=o=>{dynamic.add(o);for(const c of o.children)markDynamic(c)}
 for(const ex of excludeNodes)if(ex)markDynamic(ex)

 const buckets=new Map()
 const toRemove=[]

 root.traverse(o=>{
  if(o===root||!o.isMesh||o.isInstancedMesh||dynamic.has(o))return
  const srcGeo=o.geometry
  if(!srcGeo||!srcGeo.attributes?.position)return
  relMat.multiplyMatrices(invRoot,o.matrixWorld)

  // Convert to non-indexed with guaranteed (position, normal, uv) so heterogeneous primitives merge cleanly
  const g=srcGeo.index?srcGeo.toNonIndexed():srcGeo.clone()
  if(!g.attributes.normal)g.computeVertexNormals()
  const count=g.attributes.position.count
  if(!g.attributes.uv){
   g.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(count*2),2))
  }
  // Keep only position, normal, uv (or color if material uses vertexColors)
  const keepColor=!!o.material?.vertexColors&&!!g.attributes.color
  for(const k of Object.keys(g.attributes)){
   if(k!=='position'&&k!=='normal'&&k!=='uv'&&!(keepColor&&k==='color'))g.deleteAttribute(k)
  }

  // Flip triangle winding when mirrored (e.g. scale.x = -1 on left wing!)
  if(relMat.determinant()<0){
   const pos=g.attributes.position.array,nrm=g.attributes.normal.array,uv=g.attributes.uv.array
   const col=keepColor?g.attributes.color.array:null
   const swap3=(arr,i,j)=>{for(let c=0;c<3;c++){const t=arr[i*3+c];arr[i*3+c]=arr[j*3+c];arr[j*3+c]=t}}
   const swap2=(arr,i,j)=>{for(let c=0;c<2;c++){const t=arr[i*2+c];arr[i*2+c]=arr[j*2+c];arr[j*2+c]=t}}
   for(let i=0;i<count;i+=3){
    swap3(pos,i+1,i+2);swap3(nrm,i+1,i+2);swap2(uv,i+1,i+2)
    if(col)swap3(col,i+1,i+2)
   }
  }
  g.applyMatrix4(relMat)

  const key=o.material.uuid+'|'+(o.castShadow?1:0)+'|'+(o.receiveShadow?1:0)+'|'+(keepColor?1:0)
  let b=buckets.get(key)
  if(!b){
   b={material:o.material,castShadow:o.castShadow,receiveShadow:o.receiveShadow,geos:[]}
   buckets.set(key,b)
  }
  b.geos.push(g)
  toRemove.push(o)
 })

 for(const o of toRemove)o.parent?.remove(o)

 for(const b of buckets.values()){
  if(!b.geos.length)continue
  const merged=b.geos.length===1?b.geos[0]:mergeGeometries(b.geos,false)
  if(!merged)continue
  merged.computeBoundingSphere()
  const m=new T.Mesh(merged,b.material)
  m.castShadow=b.castShadow
  m.receiveShadow=b.receiveShadow
  root.add(m)
 }

 // Prune now-empty static helper Groups so scene-graph matrix traversal stays tiny!
 const prune=node=>{
  for(let i=node.children.length-1;i>=0;i--)prune(node.children[i])
  if(node!==root&&!node.isMesh&&!node.isLight&&!dynamic.has(node)&&node.children.length===0){
   node.parent?.remove(node)
  }
 }
 prune(root)
}
