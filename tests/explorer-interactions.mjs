import test from 'node:test'
import assert from 'node:assert/strict'
import {boxIndices,dropAction,edgeSpeed,entryKey,selectionKeys,sourceLabel,pageFolder} from '../src/explorerInteractions.mjs'

const file=p=>({p}),folder=p=>({p,folder:true})
const dest=(path='',p='C:\\项目')=>({r:{p},path,name:'目标'})
const source=file('C:\\项目\\数据\\采样 01.csv')
const other=file('D:\\外业\\复核.txt')
const target=dest('交付\\')

test('shared labels must compare real directories, keep alias and cross-project details',()=>{
 const origin={folder:true,id:'root',p:'C:\\数据'}
 const a={name:'温度.txt',root:'root',rel:'实验\\冬季\\北站\\校准\\温度.txt'}
 const b={name:'湿度.txt',root:'root',rel:'实验\\冬季\\北站\\校准\\湿度.txt'}
 const label='数据 / … / 北站 / 校准'
 assert.equal(sourceLabel(a,origin),label)
 assert.equal(sourceLabel({...a,alias:'监测记录'},origin),label+' / 温度.txt')
 assert.equal(pageFolder([a,b],[origin]),label)
 assert.equal(pageFolder([a,{...b,rel:b.rel.replace('冬季','夏季')}],[origin]),'')
 for(const change of [{root:'other'},{alias:'记录'},{source:'another'}])
  assert.equal(pageFolder([a,{...b,...change}],[origin]),'')
 assert.equal(pageFolder([a,undefined],[origin]),'')
 assert.equal(pageFolder([a],[origin]),'')
 assert.equal(pageFolder([{...a,origin:origin.p},{...b,origin:origin.p}],[]),label)
})

test('source labels show directories, original names for aliases and the owning project for references',()=>{
 const origin={folder:true,p:'C:\\项目'}
 const row={...source,rel:'数据\\采样 01.csv',name:'采样 01.csv'}
 assert.equal(sourceLabel(row,origin),'项目 / 数据')
 assert.equal(sourceLabel({...row,alias:'样本'},origin),'项目 / 数据 / 采样 01.csv')
 assert.equal(sourceLabel({...row,rel:row.name},origin),'项目')
 assert.equal(sourceLabel({...row,rel:row.name},{folder:false,p:row.p}),'数据')
 assert.equal(sourceLabel({...row,source:'q'},null,'湖泊观测'),'引用 · 湖泊观测')
 assert.equal(sourceLabel({...row,source:'q',ver:'v',alias:'六月'},null,'湖泊观测'),'引用 · 历史副本 · 湖泊观测 · 采样 01.csv')
})

test('same-drive drag honours modifiers, and the preview names the destination',()=>{
 for(const [keys,mode,label] of [
  [{},'move','移动'],[{shift:true},'move','移动'],[{ctrl:true},'copy','复制'],[{alt:true},'ask','选择']
 ]){
  const result=dropAction([source],target,keys)
  assert.equal(result.mode,mode)
  assert(result.label.includes(label))
  if(mode!=='ask')assert(result.label.includes(target.name))
 }
 assert.equal(dropAction([source],target,{ctrl:true,shift:true}).mode,undefined)
 assert.deepEqual(dropAction([source],null),{label:''})
 assert.deepEqual(dropAction([source],dest('数据\\')),{label:''})
 assert.equal(dropAction([],target).mode,undefined)
})

test('cross-volume drops never implicitly move any member of a batch',()=>{
 for(const files of [[other],[other,source],[source,other]]){
  assert.equal(dropAction(files,target).mode,'copy')
  assert.equal(dropAction(files,target,{ctrl:true}).mode,'copy')
  assert.equal(dropAction(files,target,{shift:true}).mode,undefined)
 }
 const network=file('\\\\Host\\Share\\a\\data.csv')
 assert.equal(dropAction([network],dest('b\\','\\\\HOST\\share')).mode,'move')
 assert.equal(dropAction([network],dest('b\\','\\\\Host\\Archive')).mode,'copy')
 assert.equal(dropAction([network],dest('b\\','\\\\backup\\Share')).mode,'copy')
})

test('external drag has no source metadata and supports choosing among roots',()=>{
 assert.equal(dropAction([],null,{external:true}).mode,undefined)
 assert.equal(dropAction([],{choose:true},{external:true}).mode,'choose')
 assert.equal(dropAction([],target,{external:true,shift:true}).mode,'copy')
})

test('same-directory and partially redundant moves require explicit copy',()=>{
 const local=file('c:/项目/交付/README.md')
 for(const files of [[local],[local,source],[source,local]]){
  assert.equal(dropAction(files,target).mode,undefined)
  assert.equal(dropAction(files,target,{alt:true}).mode,undefined)
  assert.equal(dropAction(files,target,{ctrl:true}).mode,'copy')
 }
 assert.match(dropAction([local],target,{ctrl:true}).label,/副本/)
})

test('a folder cannot be placed in itself or its descendants, even with Ctrl',()=>{
 const dir=folder('c:/项目/DATA/')
 for(const path of ['data','data\\','Data\\子目录\\']){
  for(const ctrl of [false,true]){
   assert.equal(dropAction([source,dir],dest(path),{ctrl}).mode,undefined)
  }
 }
 assert.equal(dropAction([dir],dest('Data2026\\')).mode,'move')
})

test('a drive root or trailing separator does not defeat path identity checks',()=>{
 for(const [root,dir] of [['C:\\','Data'],['C:\\项目\\','Data'],['\\\\Host\\Share\\','Data']]){
  const path=root+dir
  assert.equal(dropAction([file(path+'\\file.txt')],dest(dir+'\\',root)).mode,undefined)
  assert.equal(dropAction([folder(path)],dest(dir+'\\子目录\\',root),{ctrl:true}).mode,undefined)
 }
})

const rect=(left,top,right,bottom)=>({left,top,right,bottom})
test('list selection uses content coordinates past virtualized rows with exact boundaries',()=>{
 for(const rowHeight of [42,54]){
  const layout={rowHeight,count:50000},last=49999*rowHeight
  assert.deepEqual(boxIndices(rect(0,-60,2,1),layout),[0])
  assert.deepEqual(boxIndices(rect(8,rowHeight,22,rowHeight*2),layout),[1])
  assert.deepEqual(boxIndices(rect(8,last-1,22,last+1),layout),[49998,49999])
  assert.deepEqual(boxIndices(rect(8,last+rowHeight,22,last+200),layout),[])
  assert.deepEqual(boxIndices(rect(0,0,800,10),{...layout,count:0}),[])
 }
})

test('grid selection excludes padding, gutters and empty cells of a partial row',()=>{
 const grid={columns:3,count:8,rowHeight:146,cellWidth:150,inset:12,gap:10}
 assert.deepEqual(boxIndices(rect(0,0,12,500),grid),[])
 assert.deepEqual(boxIndices(rect(152,12,162,500),grid),[])
 assert.deepEqual(boxIndices(rect(12,148,500,158),grid),[])
 assert.deepEqual(boxIndices(rect(151,147,163,159),grid),[0,1,3,4])
 assert.deepEqual(boxIndices(rect(312,304,452,440),grid),[])
 assert.deepEqual(boxIndices(rect(-100,-100,600,600),grid),[0,1,2,3,4,5,6,7])
})

test('fractional-width grids agree with independent rectangle intersections',()=>{
 for(const columns of [1,2,5,7]){
  const cellWidth=994/columns,layout={columns,count:29,rowHeight:146,cellWidth,inset:12,gap:10}
  for(let i=1;i<=180;i++){
   const x=i*217%1090-30,y=i*421%1000-50
   const area=rect(x,y,x+1+i%401,y+1+i%245)
   const expected=[]
   for(let k=0;k<layout.count;k++){
    const l=12+(k%columns)*cellWidth,t=12+Math.floor(k/columns)*146
    if(Math.min(area.right,l+cellWidth-10)>Math.max(area.left,l)&&
       Math.min(area.bottom,t+136)>Math.max(area.top,t))expected.push(k)
   }
   assert.deepEqual(boxIndices(area,layout),expected)
  }
 }
})

test('edge scrolling is bounded, symmetric and stops in the safe central band',()=>{
 for(const height of [40,120,600]){
  const band=Math.min(height/4,38)
  assert.equal(edgeSpeed(height/2,height),0)
  assert.equal(edgeSpeed(band,height),0)
  assert.equal(edgeSpeed(height-band,height),0)
  assert.equal(edgeSpeed(-200,height),-18)
  assert.equal(edgeSpeed(height+200,height),18)
  for(let y=0;y<band;y++){
   assert.equal(edgeSpeed(y,height),-edgeSpeed(height-y,height))
   assert(edgeSpeed(y,height)<0&&edgeSpeed(y,height)<=edgeSpeed(y+1,height))
  }
 }
})

test('file and empty-folder selections respect order, Shift ranges, Ctrl toggle and Ctrl+Shift union',()=>{
 const rows=[{key:'r:甲\\',children:[]},{key:'r:乙\\',children:[{}]},{id:'a'},{id:'b'},{id:'c'}]
 const ids=rows.map(entryKey)
 assert.deepEqual(ids,['r:甲\\','r:乙\\','a','b','c'])
 const base=Object.freeze([ids[0],'c'])
 const pick=(anchor,j,shift,ctrl)=>selectionKeys(rows,anchor,rows[j],base,shift,ctrl)
 assert.deepEqual(pick('a',3,false,false),new Set(['b']))
 assert.deepEqual(pick('a',0,false,true),new Set(['c']))
 assert.deepEqual(pick('a',1,false,true),new Set([...base,ids[1]]))
 assert.deepEqual(pick(ids[1],3,true,false),new Set(ids.slice(1,4)))
 assert.deepEqual(pick('b',1,true,false),new Set(ids.slice(1,4)))
 assert.deepEqual(pick('b',1,true,true),new Set(ids))
 assert.deepEqual(pick('b',3,true,false),new Set(['b']))
 assert.deepEqual(pick('filtered-out',2,true,false),new Set(['a']))
})
