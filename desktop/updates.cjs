const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {pipeline} = require('node:stream/promises')
const {version} = require('../package.json')
const {repo,publicKey} = require('./channel.json')
const files = require('./update-files.json')
const host = 'https://github.com/'+repo+'/releases/'
const latest = host+'latest/download/latest.json'
const asset = v=>'FolioTrace-'+v+'-windows-x64.zip'
const stable = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
function newer(v,current) {
  if (!stable.test(v)||!stable.test(current)) return false
  const a=v.split('.').map(Number), b=current.split('.').map(Number)
  for(let i=0;i<3;i++) if(a[i]!==b[i]) return a[i]>b[i]
  return false
}
function verifyManifest(raw,key=publicKey) {
  try {
    const {payload,signature}=JSON.parse(raw)
    if (typeof payload!=='string'||!crypto.verify(null,Buffer.from(payload),key,Buffer.from(signature,'base64'))) throw Error()
    const m=JSON.parse(payload)
    if(m.product!=='FolioTrace/windows-x64'||typeof m.version!=='string'||!stable.test(m.version)||
      !Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>200*1024*1024||
      !/^[0-9a-f]{64}$/.test(m.sha256)||typeof m.notes!=='string'||m.notes.length>4000) throw Error()
    return m
  } catch {throw Error('更新清单签名或格式无效，已停止更新。')}
}
async function request(url,signal) {
  for(let i=0;i<6;i++){
    const u=new URL(url)
    if(u.protocol!=='https:'||u.port||u.username||u.password||
      !['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname))
      throw Error('更新地址无效，已停止下载。')
    const options={redirect:'manual',signal,headers:{'User-Agent':'FolioTrace/'+version,'Cache-Control':'no-cache'}}
    let r
    try{r=await fetch(u,options)}
    catch(e){
      signal.throwIfAborted()
      if(!(process.env.HTTPS_PROXY||process.env.https_proxy))throw e
      // Node 24 can use an explicitly configured HTTPS proxy if direct access fails.
      const http=require('node:http')
      if(!http.setGlobalProxyFromEnv)throw e
      const reset=http.setGlobalProxyFromEnv()
      try{r=await fetch(u,options)}finally{reset?.()}
    }
    if(r.status===200)return r
    await r.body?.cancel()
    if(r.status===404&&i<=2)return null
    if(![301,302,303,307,308].includes(r.status)||!r.headers.get('location'))throw Error('GitHub 暂时不可用（'+r.status+'），请稍后重试。')
    url=new URL(r.headers.get('location'),u)
  }
  throw Error('更新地址跳转异常。')
}
async function matches(file,m) {
  try{
    const stat=await fs.promises.lstat(file)
    if(!stat.isFile()||stat.size!==m.bytes)return false
    const hash=crypto.createHash('sha256')
    for await(const buf of fs.createReadStream(file))hash.update(buf)
    return hash.digest('hex')===m.sha256
  }catch{return false}
}
async function launch(zip,m,base) {
  const helper=path.join(__dirname,'FolioUpdate.exe')
  const runner=path.join(base,'updater-'+crypto.randomUUID()+'.exe')
  await fs.promises.copyFile(helper,runner,fs.constants.COPYFILE_EXCL)
  const args=[process.ppid,process.pid,path.dirname(__dirname),zip,m.sha256,m.version,...files].map(String)
  const child=spawn(runner,args,{cwd:base,windowsHide:true,detached:true,stdio:['ignore','pipe','ignore']})
  try {
    const [data]=await Promise.race([once(child.stdout,'data'),once(child,'exit')])
    if(String(data).trim()!=='READY')throw Error()
  }catch{
    throw Error('无法准备更新，请检查程序目录的写入权限、剩余空间和更新包。')
  }finally{child.stdout.destroy();child.unref()}
}
function updater(base,report,opts={}) {
  const current=opts.current||version, get=opts.get||request, key=opts.key||publicKey
  const cache=path.join(base,'updates'), pref=path.join(cache,'preferences.json')
  const pending=path.join(cache,'pending.json')
  const local=p=>path.join(cache,asset(p.version))
  let state={current,repo,auto:true,phase:'idle',checked:0}, operation, timer, target
  const set=change=>{state={...state,...change};report({update:state});return state}
  const save=(dest,body)=>{
    fs.mkdirSync(cache,{recursive:true})
    fs.writeFileSync(dest+'.tmp',body)
    fs.renameSync(dest+'.tmp',dest)
  }
  try{const cfg=JSON.parse(fs.readFileSync(pref,'utf8'));state.auto=cfg.auto!==false;state.checked=Number(cfg.checked)||0}catch{}
  const persist=()=>save(pref,JSON.stringify({auto:state.auto,checked:state.checked}))
  function schedule(delay) {
    clearTimeout(timer)
    if(state.auto&&!opts.isolated)timer=setTimeout(()=>check(true),delay).unref()
  }
  function ready(m) {
    target=m
    set({phase:'ready',next:m.version,notes:m.notes,bytes:m.bytes,received:m.bytes,error:''})
  }
  async function download(m,signal) {
    set({phase:'downloading',next:m.version,notes:m.notes,bytes:m.bytes,received:0})
    const file=local(m)
    if(await matches(file,m))return
    const r=await get(host+'download/v'+m.version+'/'+asset(m.version),signal)
    if(!r)throw Error('此版本尚未提供更新包，请稍后重试。')
    const tmp=file+'.part'
    let size=0, tick=0
    try{
      await pipeline(r.body,async function*(chunks){
        for await(const b of chunks){
          size+=b.length
          if(size>m.bytes)throw Error('更新包大小不符，已停止下载。')
          if(Date.now()-tick>160){set({received:size});tick=Date.now()}
          yield b
        }
      },fs.createWriteStream(tmp,{flags:'w'}),{signal})
      set({phase:'verifying',received:size})
      if(!await matches(tmp,m))throw Error('更新包校验失败，请重新下载。')
      signal.throwIfAborted()
      await fs.promises.rename(tmp,file)
    }finally{await fs.promises.unlink(tmp).catch(()=>{})}
  }
  async function check(automatic=false) {
    if(operation||state.phase==='installing'||(automatic&&!state.auto))return state
    operation=new AbortController()
    const signal=operation.signal
    const previous=target
    set({phase:'checking',error:'',next:'',notes:'',received:0})
    try{
      const r=await get(latest,AbortSignal.any([signal,AbortSignal.timeout(20000)]))
      signal.throwIfAborted()
      if(!r)return previous?ready(previous):set({phase:'unpublished'})
      let raw=''
      const chunks=[]
      let size=0
      for await(const buf of r.body){
        if((size+=buf.length)>32768)throw Error('更新清单过大。')
        chunks.push(buf)
      }
      raw=Buffer.concat(chunks).toString()
      const m=verifyManifest(raw,key)
      signal.throwIfAborted()
      state.checked=Date.now()
      persist()
      if(previous&&newer(previous.version,m.version))return ready(previous)
      if(!newer(m.version,current))return set({phase:'latest'})
      await download(m,AbortSignal.any([signal,AbortSignal.timeout(15*60*1000)]))
      signal.throwIfAborted()
      save(pending,raw)
      ready(m)
    }catch(e){
      if(previous)ready(previous)
      else if(signal.aborted)set({phase:'idle',next:'',notes:''})
      else set({phase:'error',error:e.code==='ENOSPC'?'磁盘空间不足，请清理后重试。':
        /[\u4e00-\u9fa5]/.test(e.message)?e.message:'无法连接 GitHub，请检查网络后重试。'})
    }finally{
      operation=null
      schedule(state.phase==='error'?3600000:12*3600000)
    }
    return state
  }
  async function start() {
    try{
      for(const name of fs.readdirSync(cache)){
        const found=/^FolioTrace-(\d+\.\d+\.\d+)-windows-x64\.zip$/.exec(name)
        if((found&&!newer(found[1],current))||/^updater-[a-f0-9-]{36}\.exe$/.test(name)||/^FolioTrace-\d+\.\d+\.\d+-windows-x64\.zip\.part$/.test(name)){
          try{fs.unlinkSync(path.join(cache,name))}catch{}
        }
      }
      const m=verifyManifest(fs.readFileSync(pending,'utf8'),key)
      if(newer(m.version,current)&&await matches(local(m),m))ready(m)
      else fs.unlinkSync(pending)
    }catch{}
    schedule(12000)
    return state
  }
  const init=start()
  return {
    status:async()=>{await init;return state},
    check:async()=>{await init;await check();return state},
    configure:async auto=>{
      await init
      if(typeof auto!=='boolean')throw Error('无效选项')
      const old=state.auto
      state.auto=auto
      try{persist()}catch(e){state.auto=old;throw Error('无法保存更新偏好。')}
      if(!auto)operation?.abort()
      schedule(1000)
      return set({auto})
    },
    install:async canExit=>{
      await init
      if(operation||state.phase!=='ready'||!target||!canExit())throw Error('请等待当前任务完成后重试。')
      const m=target
      set({phase:'installing'})
      if(!await matches(local(m),m)){
        target=null
        set({phase:'error',error:'更新包已改变，请重新下载。'})
        throw Error(state.error)
      }
      try{
        if(!canExit())throw Error('请等待当前任务完成后重试。')
        await (opts.launch||launch)(local(m),m,cache)
      }catch(e){ready(m);throw e}
    }
  }
}
module.exports={updater,verifyManifest,matches,asset,newer,request}
