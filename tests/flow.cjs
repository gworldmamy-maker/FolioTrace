const assert = require('node:assert/strict')

// Run against a fresh tests/check.cjs library via the desktop UI harness.
module.exports = async function ({start, stop, db, sleep, out}) {
  let page
  const boardName = '工况 03 评审'
  const relationName = '绘图依据'
  const review = '复核仿真曲线', decision = '满足指标？', revise = '调整模型参数'
  const event = '第二轮汇报', source = 'case_03.mat'
  const el = selector => page.locator(selector)
  const title = label => el('button[title="' + label + '"]')
  const node = label => el('.node[title="' + label + '"]')
  const hit = (parent, label) => el(parent).getByText(label, {exact:true}).click()
  const label = text => el('.flow-label').filter({hasText:text})
  const screenshot = async name => {
    await sleep(410)
    await page.screenshot({path:out + name + '.png'})
  }
  async function launch() {
    page = await start(db)
    await page.setViewportSize({width:1440, height:900})
    await el('article').filter({hasText:'海风'}).first().click()
    await hit('.tabs', '画布')
    await el('.node.center').waitFor()
  }
  async function answer(value) {
    await el('.dialog input').fill(value)
    await hit('.dialog','确定')
    await el('.dialog').waitFor({state:'hidden'})
  }
  async function add(action, value, kind) {
    await title(action).click()
    await answer(value)
    await node(value).waitFor()
    assert.equal(await node(value).getAttribute('data-kind'), kind)
  }
  async function wire(from, to, drag = false) {
    const count = await el('.flow').count()
    await node(from).click()
    if (drag) {
      await node(from).locator('.flow-port').dragTo(node(to))
    } else {
      await title('连接节点').click()
      await node(to).click()
    }
    await title('编辑连线').waitFor()
    assert.equal(await el('.flow').count(),count+1)
    assert.deepEqual(await el('.floating > .endpoint').allTextContents(),[from,to])
    assert.equal(await el('.flow.active .flow-path').getAttribute('marker-end'),'url(#flow-tip)')
  }
  async function rename(value) {
    await title('编辑连线').click()
    await answer(value)
    await label(value).waitFor()
  }
  const snapshot = () => el('.world').evaluate(world => ({
    nodes: Array.from(world.querySelectorAll('.node'), n =>
      [n.dataset.node,n.dataset.kind,n.title,n.style.left,n.style.top]),
    flows: Array.from(world.querySelectorAll('.flow'), f =>
      [f.dataset.flow,f.querySelector('title').textContent,f.querySelector('.flow-label').textContent])
  }))
  try {
    await launch()
    // Legacy maps have tree edges and material relationships, but no local flow arrows.
    assert.equal(await el('.flow').count(),0)
    assert.ok(await el('.node').count()>1)
    await add('新建专题图',boardName,'topic')
    await add('添加步骤',review,'step')
    await add('添加判断',decision,'decision')
    await add('添加步骤',revise,'step')
    for (const name of [event,source]) {
      await page.getByPlaceholder('搜索目录、文件或事件').fill(name)
      await el('.shelf button').filter({hasText:name}).first().click()
      await node(name).waitFor()
    }
    await title('适应窗口').first().click()
    await sleep(350)
    await wire(boardName,review,true)
    await rename('启动复核')
    await wire(source,review)
    await rename('输入数据')
    await wire(review,decision)
    await rename('核对误差')
    await wire(decision,event)
    assert.equal(await el('.flow.active .flow-label').textContent(),'是')
    await wire(decision,revise)
    assert.equal(await el('.flow.active .flow-label').textContent(),'否')
    await title('自动排版').click()
    await sleep(350)
    const reviewBox = await node(review).boundingBox()
    const decisionBox = await node(decision).boundingBox()
    assert.ok(reviewBox.x+reviewBox.width < decisionBox.x)
    assert.ok((await node(event).boundingBox()).y < (await node(revise).boundingBox()).y)
    console.log('PASS directed port drag, click connection, labels, decision branches and layered layout')

    await label('核对误差').click()
    await page.keyboard.press('F2')
    await answer('计算误差')
    await label('计算误差').waitFor()
    const saved = await snapshot()
    assert.equal(saved.nodes.length,6)
    assert.equal(saved.flows.length,5)
    await title('删除连线').click()
    await label('计算误差').waitFor({state:'detached'})
    assert.equal(await el('.flow').count(),4)
    await page.keyboard.press('Control+z')
    await label('计算误差').waitFor()
    assert.deepEqual(await snapshot(),saved)
    await node(decision).click()
    await page.keyboard.press('Delete')
    await node(decision).waitFor({state:'detached'})
    assert.equal(await el('.flow').count(),5)
    assert.equal(await el('.endpoint-handle.loose').count(),3)
    const free=await snapshot()
    await screenshot('flow-free')
    await page.getByPlaceholder('搜索目录、文件或事件').fill('plot_case.m')
    const replacement=el('.shelf button').filter({hasText:'plot_case.m'}).first()
    const box=await replacement.boundingBox()
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
    await page.mouse.down()
    await page.mouse.move(decisionBox.x+decisionBox.width/2,decisionBox.y+decisionBox.height/2,{steps:12})
    await page.mouse.up()
    await node('plot_case.m').waitFor()
    assert.equal(await el('.endpoint-handle.loose').count(),0)
    assert.deepEqual((await snapshot()).flows.map(f=>f[0]),saved.flows.map(f=>f[0]))
    assert.equal((await snapshot()).flows.filter(f=>f[1].includes('plot_case.m')).length,3)
    await title('撤销').click()
    assert.deepEqual(await snapshot(),free)
    await title('撤销').click()
    await node(decision).waitFor()
    assert.deepEqual(await snapshot(),saved)
    await node(decision).click()
    await screenshot('flow')
    await page.setViewportSize({width:930,height:650})
    await sleep(350)
    await label('计算误差').click()
    await title('编辑连线').waitFor()
    await screenshot('flow-narrow')
    await page.setViewportSize({width:1440,height:900})
    console.log('PASS flow selection, F2, edge delete, retained wires, full undo and narrow viewport')

    await add('新建专题图',relationName,'topic')
    await hit('.shelf .switch','关系')
    const relation = el('.shelf .material-link').filter({hasText:'生成自'}).first()
    await relation.click()
    await el('.node').filter({hasText:'曲线对比'}).waitFor()
    const script = node('plot_case.m')
    await script.waitFor()
    await relation.click()
    assert.equal(await el('.node').count(),3)
    assert.equal(await el('.flow').count(),0)
    await el('.world svg text').filter({hasText:'生成自'}).waitFor()
    await screenshot('flow-relations')
    await script.dblclick()
    await el('.dialog pre').waitFor()
    assert.match(await el('.dialog pre').innerText(),/caseId/)
    await page.keyboard.press('Escape')
    await el('.dialog').waitFor({state:'hidden'})
    const materials = await snapshot()
    console.log('PASS material relationship, duplicate prevention, script preview and flow isolation')

    await sleep(600)
    await stop()
    await launch()
    await el('.bar select').selectOption({label:boardName})
    await node(decision).waitFor()
    assert.deepEqual(await snapshot(),saved)
    await el('.bar select').selectOption({label:relationName})
    await node('plot_case.m').waitFor()
    assert.deepEqual(await snapshot(),materials)
    await el('.world svg text').filter({hasText:'生成自'}).waitFor()
    console.log('PASS restart restores node IDs, shapes, positions, flow directions, labels and real file links')
  } catch (error) {
    if (page && !page.isClosed()) await screenshot('flow-error').catch(()=>{})
    throw error
  }
}
