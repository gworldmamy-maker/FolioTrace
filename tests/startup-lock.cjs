const assert=require('node:assert/strict')
const path=require('node:path')
const {DatabaseSync}=require('node:sqlite')

module.exports=async({start,stop,db,out})=>{
 const home=path.dirname(db)
 assert(/^run-\d+$/.test(path.basename(home))&&path.dirname(home)===path.resolve('tests'))
 const writer=new DatabaseSync(path.join(db,'catalog.sqlite'))
 try{
  for(const manual of [false,true]){
   writer.exec('BEGIN IMMEDIATE')
   const state=JSON.parse(writer.prepare('SELECT data FROM state WHERE id=1').get().data)
   const name=manual?'手动恢复项目':'自动恢复项目'
   state.projects[0].name=name
   writer.prepare('UPDATE state SET data=? WHERE id=1').run(JSON.stringify(state))
   const page=await start(db)
   const ui=page.locator('.libraryStartup')
   await ui.getByRole('progressbar').waitFor({timeout:8000})
   await page.waitForTimeout(1250)
   assert.equal((await ui.innerText()).trim(),'FolioTrace')
   const retry=ui.getByRole('button',{name:'重新尝试'})
   if(manual){
    const rect=await ui.getByTitle('关闭窗口').boundingBox()
    assert(Math.abs(rect.y+rect.height/2-30)<=1)
    await page.screenshot({path:out+'launch-view.png'})
    await retry.waitFor({timeout:21000})
    await page.screenshot({path:out+'startup-retry.png'})
   }
   writer.exec('COMMIT')
   if(manual)await retry.click()
   await page.locator('article.project').filter({hasText:name}).first().waitFor({timeout:10000})
   assert.equal(await ui.count(),0)
   await stop()
   assert.equal(writer.prepare('pragma integrity_check').get().integrity_check,'ok')
   assert.equal(JSON.parse(writer.prepare('select data from state where id=1').get().data).projects[0].name,name)
   console.log('PASS',manual?'persistent lock and same-window manual recovery':'temporary lock and automatic recovery','latest commit preserved')
  }
 }finally{writer.close()}
}
