const fs=require('fs'),path=require('path')
const dir='release/FolioTrace-'+require('./package.json').version,rt=dir+'/runtime'
fs.mkdirSync(rt,{recursive:true})
fs.copyFileSync(path.join(process.env.CARGO_TARGET_DIR||'src-tauri/target','release/foliotrace.exe'),dir+'/FolioTrace.exe')
fs.copyFileSync(process.execPath,rt+'/node.exe')
fs.copyFileSync('third-party/NODE-LICENSE.txt',rt+'/NODE-LICENSE.txt')
const service=require('esbuild').buildSync({entryPoints:['desktop/service.cjs'],metafile:true,bundle:true,platform:'node',target:'node24',outfile:rt+'/service.cjs'})
const define={FOLIOTRACE_PLUGIN_FILES:JSON.stringify(require('./desktop/codex-plugin.cjs').templates())}
const mcp=require('esbuild').buildSync({entryPoints:['desktop/mcp.cjs'],bundle:true,define,platform:'node',target:'node24',outfile:rt+'/mcp.cjs',metafile:true})
const worker=require('esbuild').buildSync({entryPoints:['desktop/office-worker.cjs'],bundle:true,platform:'node',target:'node24',outfile:rt+'/office-worker.cjs',metafile:true})
require('child_process').execFileSync('pwsh',['-NoProfile','-File','native-preview/build.ps1','-OutFile',path.resolve(rt,'FolioPreview.exe')],{windowsHide:true,stdio:'inherit'})
const packages=new Set(Object.keys({...service.metafile.inputs,...worker.metafile.inputs,...mcp.metafile.inputs}).map(n=>n.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean))
fs.writeFileSync(rt+'/LICENSES.txt',fs.readFileSync('LICENSE','utf8')+'\n\n'+[...packages,'svelte','markdown-it','dompurify','entities','linkify-it','mdurl','punycode.js','uc.micro','image-size','pdfjs-dist','@lucide/svelte','@lucide/core'].map(x=>{
 let p='node_modules/'+x;if(!fs.existsSync(p))return ''
 let file=fs.readdirSync(p).find(a=>/^licen[sc]e/i.test(a))
 return x+'\n'+(file?fs.readFileSync(p+'/'+file,'utf8'):'')
}).join('\n\n'))

fs.copyFileSync(path.join(process.env.CARGO_TARGET_DIR||'src-tauri/target','release/WebView2Loader.dll'),dir+'/WebView2Loader.dll')
let home=process.env.CARGO_HOME||path.join(require('node:os').homedir(),'.cargo'),registry=path.join(home,'registry/src')
let crates=fs.readFileSync('src-tauri/Cargo.lock','utf8'),text=''
for(let part of crates.split('[[package]]').slice(1)){
 let id=part.match(/name = "(.*?)"/)[1]+'-'+part.match(/version = "(.*?)"/)[1]
 let d=fs.readdirSync(registry).map(h=>path.join(registry,h,id)).find(x=>fs.existsSync(x))
 if(!d)continue
 text+='\n\n'+id+'\n'
 for(let a of fs.readdirSync(d,{withFileTypes:true}).filter(x=>x.isFile()&&/^(license|copying|notice)/i.test(x.name)))text+=fs.readFileSync(path.join(d,a.name),'utf8')+'\n'
}
fs.writeFileSync(rt+'/RUST-LICENSES.txt',text)
