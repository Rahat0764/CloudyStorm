// Bundles src/main.js into a single self-contained index.html.
// Uses the native esbuild binary when it can run, otherwise esbuild-wasm.
// Android shared storage is mounted noexec and the wasm build cannot read it
// directly, so every file is resolved and loaded through Node's fs instead.
import fs from 'node:fs'
import path from 'node:path'

async function loadEsbuild(){
 if(process.platform==='android')return await import('esbuild-wasm')
 try{const m=await import('esbuild');await m.transform('1',{});return m}
 catch{return await import('esbuild-wasm')}
}
const root=process.cwd()
function resolveBare(spec){
 const parts=spec.split('/'),name=parts[0].startsWith('@')?parts.slice(0,2).join('/'):parts[0]
 const sub=spec.slice(name.length),dir=path.join(root,'node_modules',name)
 const pkg=JSON.parse(fs.readFileSync(path.join(dir,'package.json'),'utf8'))
 if(!sub){
  const e=pkg.exports?.['.'],f=typeof e==='string'?e:e?.import||e?.default||pkg.module||pkg.main
  return path.join(dir,f)
 }
 // three/examples/jsm/* and three/addons/* map straight to files
 let p=path.join(dir,sub.replace(/^\/addons\//,'/examples/jsm/'))
 if(!p.endsWith('.js'))p+='.js'
 return p
}
const nodeFs={name:'node-fs',setup(b){
 b.onResolve({filter:/.*/},a=>{
  if(a.kind==='entry-point')return {path:path.resolve(root,a.path),namespace:'n'}
  if(a.path.startsWith('.')||a.path.startsWith('/'))return {path:path.resolve(a.resolveDir,a.path),namespace:'n'}
  return {path:resolveBare(a.path),namespace:'n'}
 })
 b.onLoad({filter:/.*/,namespace:'n'},a=>({contents:fs.readFileSync(a.path,'utf8'),loader:'js',resolveDir:path.dirname(a.path)}))
}}
const esbuild=await loadEsbuild()
const dev=process.argv.includes('--dev')
const result=await esbuild.build({
 entryPoints:['src/main.js'],bundle:true,minify:!dev,write:false,format:'iife',plugins:[nodeFs],
 target:['es2020'],legalComments:'none',define:{'process.env.NODE_ENV':'"production"'},
})
const js=result.outputFiles[0].text
const html=fs.readFileSync('src/shell.html','utf8').replace('/*GAME*/',()=>js.replaceAll('</script','<\\/script'))
fs.writeFileSync('index.html',html)
console.log('index.html',(html.length/1024).toFixed(0)+' KB')
if(esbuild.stop)esbuild.stop()
