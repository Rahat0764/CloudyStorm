import {build} from 'esbuild'
import fs from 'node:fs'
const js=(await build({entryPoints:['flight.js'],bundle:true,minify:true,write:false})).outputFiles[0].text
fs.writeFileSync('index.html',fs.readFileSync('shell.html','utf8').replace('/*GAME*/',()=>js.replaceAll('</script','<\\/script')))
