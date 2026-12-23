const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
const {execFileSync,spawn}=require('node:child_process')
const {chromium}=require('playwright-core')
const crypto=require('node:crypto')
const {version}=require('../package.json')
const {asset}=require('../desktop/updates.cjs')
const root=fs.mkdtempSync(path.resolve('tests/update-ui-'))
const dir=path.join(root,'自定义路径 FolioTrace'),db=path.join(root,'data')
const dist=path.resolve('release/FolioTrace-'+version)
const source=path.resolve('release/v'+version)
const port=14700+Math.floor(500*Math.random())
const base='http://127.0.0.1:'+port
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const exe=path.join(dir,'FolioTrace.exe')
const server=require('node:http').createServer((req,res)=>{
  const file=req.url==='/latest.json'?'latest.json':asset(version)
  fs.createReadStream(path.join(source,file)).pipe(res)
})
async function connect(){
  for(let i=0;i<120;i++){
    try{
      const browser=await chromium.connectOverCDP(base,{timeout:1500})
      const ctx=browser.contexts()[0],page=ctx.pages()[0]||await ctx.waitForEvent('page',{timeout:5000})
      page.setDefaultTimeout(15000)
      page.on('pageerror',e=>console.error(e))
      await page.getByTitle('设置',{exact:true}).click()
      await page.getByText('软件更新',{exact:true}).click()
      return {browser,page}
    }catch(e){if(i>90)throw e;await sleep(250)}
  }
}
function stop(){
  execFileSync('powershell.exe',['-NoProfile','-Command',
    "Get-Process -Name FolioTrace -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:FT_SAMPLE } | Stop-Process; exit 0"
  ],{windowsHide:true,env:{...process.env,FT_SAMPLE:exe}})
}
async function run(){
  // Optional online smoke test against an existing installation. Only copy program files.
  const installed=process.argv[2],oldVersion=process.argv[3]||'1.6.0'
  if(installed){
    for(const name of require('../desktop/update-files.json')){
      const dest=path.join(dir,name)
      fs.mkdirSync(path.dirname(dest),{recursive:true})
      fs.copyFileSync(path.join(installed,name),dest,fs.constants.COPYFILE_EXCL)
    }
  }else{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    fs.cpSync(dist,dir,{recursive:true})
    const js=path.join(dir,'runtime/service.cjs')
    const original=fs.readFileSync(js,'utf8')
    const marker='isolated: !!process.env.FOLIOTRACE_TEST_DIR'
    assert.ok(original.includes(marker))
    // Only this isolated copy emulates an older version and a loopback release server.
    fs.writeFileSync(js,original.replace(marker,marker+", current:'1.5.2', get:async(url,signal)=>fetch('http://127.0.0.1:"+server.address().port+"/'+url.split('/').pop(),{signal})"))
  }
  fs.writeFileSync(path.join(dir,'保留.txt'),'untouched')
  const previousTestDir=installed&&Number(oldVersion.split('.')[1])<7?{XUYE_TEST_DIR:db}:{}
  const child=spawn(exe,[],{cwd:dir,windowsHide:true,env:{...process.env,...previousTestDir,FOLIOTRACE_TEST_DIR:db,WEBVIEW2_USER_DATA_FOLDER:db+'-webview',WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-address=127.0.0.1 --remote-debugging-port='+port+' --disable-background-networking'}})
  const exited=new Promise(resolve=>child.once('exit',resolve))
  let {browser,page}=await connect()
  const panel=page.locator('[aria-label="软件更新"]')
  await panel.getByText('当前版本 '+(installed?oldVersion:'1.5.2')).waitFor()
  await panel.getByRole('checkbox').uncheck()
  await panel.getByText('检查更新').click()
  await panel.getByText(/重启并更新|更新未完成|尚未找到公开发布的更新|已是最新稳定版/).first().waitFor({timeout:installed?950000:30000})
  if(!await panel.getByText('重启并更新').isVisible())throw Error(await panel.innerText())
  console.log('Verified update ready',installed?'GitHub':'loopback',version)
  await sleep(300)
  fs.mkdirSync('output/playwright',{recursive:true})
  await page.locator('.dialog').screenshot({path:'output/playwright/update-ready.png'})
  await panel.getByText('重启并更新').click()
  await page.getByText('确定',{exact:true}).click()
  assert.equal(await Promise.race([exited,sleep(16000).then(()=>-1)]),0)
  await browser.close()
  await sleep(3300)
  const next=await connect()
  await next.page.getByText('当前版本 '+version,{exact:true}).waitFor()
  assert.equal(await next.page.locator('[aria-label="软件更新"]').getByRole('checkbox').isChecked(),false)
  assert.equal(fs.readFileSync(path.join(dir,'保留.txt'),'utf8'),'untouched')
  const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
  for(const name of require('../desktop/update-files.json'))assert.equal(digest(path.join(dir,name)),digest(path.join(dist,name)),name)
  assert.ok(fs.existsSync(path.join(db,'catalog.sqlite')))
  if(installed){
    const updated=next.page.locator('[aria-label="软件更新"]')
    await updated.getByText('检查更新').click()
    await updated.getByText('已是最新稳定版').waitFor({timeout:35000})
  }
  await next.browser.close()
  console.log('PASS '+(installed?'GitHub':'local HTTP')+' download, restart from custom location, exact packaged files, independent file, database, preference')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();stop()})
