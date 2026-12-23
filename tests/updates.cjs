const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const assert=require('node:assert/strict')
const {newer,updater,verifyManifest,asset,request}=require('../desktop/updates.cjs')
const {version}=require('../package.json')
const dir=path.resolve('release/v'+version)
const root=fs.mkdtempSync(path.resolve('tests/updates-'))
const read=name=>fs.readFileSync(path.join(dir,name))
async function run(){
  const raw=read('latest.json').toString(),m=verifyManifest(raw)
  assert.equal(m.version,version)
  const zip=read(asset(version))
  assert.equal(m.sha256,crypto.createHash('sha256').update(zip).digest('hex'))
  assert.equal(m.setupSha256,crypto.createHash('sha256').update(read('FolioTrace-'+version+'-setup.exe')).digest('hex'))
  assert.ok(newer('1.10.1','1.9.5'))
  for(const v of ['1.5.2-beta','1.5.1','1.5.2','1.6.x','../1.6.0'])assert.ok(!newer(v,'1.5.2'))
  assert.throws(()=>verifyManifest(raw.replace(version,'9.9.9')))
  await assert.rejects(request('https://invalid.test/latest.json'))
  await assert.rejects(request('http://github.com/latest.json'))
  let mode='unpublished',launched=false
  const changes=[]
  async function get(url,signal){
    if(mode==='offline')throw Error('network')
    if(mode==='unpublished')return null
    if(mode==='abort')return new Promise((ok,no)=>signal.addEventListener('abort',()=>no(Error('abort'))))
    if(url.endsWith('latest.json'))return new Response(mode==='bad'?raw.replace(version,'9.0.0'):raw)
    assert.ok(url.endsWith('/download/v'+version+'/'+asset(version)))
    if(mode==='corrupt'){const b=Buffer.from(zip);b[15]^=1;return new Response(b)}
    return new Response(zip)
  }
  const factory=(current='1.5.2')=>updater(root,r=>changes.push(r.update.phase),{current,get,isolated:true,launch:async()=>{launched=true}})
  let u=factory()
  assert.equal((await u.check()).phase,'unpublished')
  for(mode of ['offline','bad','corrupt'])assert.equal((await u.check()).phase,'error')
  mode='abort'
  const checking=u.check()
  await new Promise(resolve=>setImmediate(resolve))
  await u.configure(false)
  assert.equal((await checking).phase,'idle')
  mode='good'
  assert.equal((await u.check()).phase,'ready')
  assert.ok(changes.includes('downloading')&&changes.includes('verifying'))
  u=factory()
  assert.equal((await u.status()).auto,false)
  assert.equal((await u.status()).phase,'ready')
  await assert.rejects(u.install(()=>false))
  fs.appendFileSync(path.join(root,'updates',asset(version)),'x')
  await assert.rejects(u.install(()=>true))
  assert.equal(launched,false)
  await u.check()
  await u.install(()=>true)
  assert.equal(launched,true)
  assert.equal((await factory(version).check()).phase,'latest')
  // Advance the real scheduling callbacks without waiting 12 hours.
  const {mock}=require('node:test')
  mock.timers.enable({apis:['setTimeout']})
  try{
    const phases=[]
    let finish
    const finished=()=>new Promise(resolve=>{finish=resolve})
    let wait=finished()
    const automatic=updater(path.join(root,'auto'),r=>{
      phases.push(r.update.phase)
      if(['error','ready'].includes(r.update.phase))finish(r.update)
    },{current:'1.5.2',get})
    await automatic.status()
    mock.timers.tick(11999)
    assert.deepEqual(phases,[])
    mock.timers.tick(1)
    assert.equal(phases[0],'checking')
    assert.equal((await wait).phase,'ready')
    wait=finished()
    mock.timers.tick(12*3600000)
    assert.equal(phases.filter(p=>p==='checking').length,2)
    assert.equal((await wait).phase,'ready')
    await automatic.configure(false)
    mock.timers.tick(24*3600000)
    assert.equal(phases.filter(p=>p==='checking').length,2)
  }finally{mock.timers.reset()}
  console.log('PASS automatic startup, 12h recheck and opt-out')
  console.log('PASS signed release, versions, unavailable, offline, bad signature, corrupted download, cancellation, pending restart, install guard, latest')
}
run().catch(e=>{console.error(e);process.exitCode=1})
