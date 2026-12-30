const {z}=require('zod')
const id=z.string().trim().min(1).max(128),text=z.string().max(12000),name=z.string().trim().min(1).max(240),str=text.optional(),opt=id.optional(),flag=z.boolean().optional(),coord=z.number().min(-50000).max(50000),ids=z.array(id).max(500),project_id=id,board_id=id
const pager={offset:z.number().int().nonnegative().optional(),limit:z.number().int().min(1).max(100).optional()}
const page=z.enum(['home','recent','public','archived','removed','overview','files','board','history','versions','settings','appearance','search'])
const operations={}
function op(key,label,shape={},read=false,destructive=false){operations[key]={label,schema:z.strictObject(shape),read,destructive}}
const choice=(...keys)=>z.enum(keys)
op('status','读取连接状态。应用关闭时请先启动 FolioTrace。',{},true)
op('state','查看当前页、活动项目、选中文件和节点、弹窗与最近操作。',{},true)
op('ui','读取当前界面文字和可操作控件。ref 仅适用于当前界面，界面变化后重新读取。',{query:str,...pager},true)
op('interact','操作当前界面。click/double/context/fill/select/toggle/focus/scroll/drag/key，使用 ui 的 ref。下拉选项填显示文字，drag 用目标 ref 或 dx、dy。系统文件选择框可用 paths 在点击时直接传入。',{action:choice('click','double','context','fill','select','toggle','focus','scroll','drag','key'),ref:opt,target:opt,value:str,dx:coord.optional(),dy:coord.optional(),ctrl:flag,alt:flag,shift:flag,paths:z.array(name).min(1).max(100).optional()},false,true)
op('navigate','切换页面，并可聚焦指定项目、画布、节点、事件、文件或版本。',{page,project_id:opt,file_id:opt,board_id:opt,node_id:opt,event_id:opt,version_id:opt,query:str})
op('list_projects','列出项目和分类，含已归档。removed 为 true 时列出已移除项目。',{query:str,removed:flag,...pager},true)
op('project','读取项目、关联根目录、分组、画布清单或分页读取事件、资料关系、研究记录、版本。',{project_id,section:choice('overview','events','relations','research','versions').optional(),...pager},true)
op('category','新建、修改、移动或删除空分类。',{action:choice('create','edit','remove'),category_id:opt,name:name.optional(),parent_id:z.string().max(128).optional(),color:z.string().regex(/^#[0-9a-f]{6}$/i).optional()},false,true)
op('create_project','建立项目并打开。type 按工程、论文、网站、自定义分别为 0 至 3。可指定本地文件或目录路径进行索引。',{name,type:z.number().int().min(0).max(3).optional(),category_id:opt,paths:z.array(name).max(100).optional()})
op('update_project','修改项目字段、分类、置顶、归档、移除或恢复。tags 为逗号分隔的字符串。',{project_id,name:name.optional(),description:str,stage:name.optional(),tags:str,category_id:opt,pinned:flag,archived:flag,removed:flag,fields:z.array(z.object({name,value:text})).max(100).optional()},false,true)
op('files','搜索项目资料，返回文件 ID、来源根 ID、相对路径、分组和备注。',{project_id,query:str,group:str,root_id:opt,issues:flag,hidden:flag,...pager},true)
op('folders','列出目录树相对路径，含空文件夹。',{project_id,root_id:opt,query:str,...pager},true)
op('read_sources','读取指定资料的文本或新版 Office 正文。长文用 next 作为 offset。',{project_id,file_ids:ids.min(1).max(5),offset:pager.offset,max_chars:z.number().int().min(100).max(24000).optional()},true)
op('preview','在软件中打开资料预览，支持原文定位或本机 Office 插件。',{project_id,file_id:id,locator:str,native_office:flag,version_id:opt})
op('bind','关联新的本地目录或文件并扫描，保留已有来源。',{project_id,paths:z.array(name).min(1).max(100)})
op('unbind','解除本项目一个根目录或独立文件的关联，保留磁盘原件和历史记录。',{project_id,root_id:id},false,true)
op('scan','重新扫描原件和目录。',{project_id})
op('group','新建、重命名或删除虚拟分组。',{project_id,action:choice('create','rename','remove'),name,new_name:name.optional()},false,true)
op('update_files','批量修改显示名、备注、固定、标签、分组或隐藏及恢复资料引用。保留磁盘原件。',{project_id,file_ids:ids.min(1),alias:str,note:str,tags:str,pinned:flag,hidden:flag,add_group:str,groups:z.array(name).max(150).optional(),public:flag},false,true)
op('reference','将另一个项目中的资料引用到本项目。',{project_id,source_project_id:id,file_id:id,version_id:opt})
op('relation','建立、更新或移除资料之间的引用关系。',{project_id,action:choice('set','remove'),from:id,to:id,type:choice('引用','生成自','取代','反馈于','用于'),note:str},false,true)
op('disk','真实磁盘操作。根目录下使用相对路径。mkdir 和 import 使用 root_id 及 folder 作为目标，import 复制 paths。move、rename、trash 使用 file_id 或 root_id 加 relative 指定来源。move 的目标为 destination_root 和 folder。trash 进入回收站。',{project_id,action:choice('mkdir','import','rename','move','trash'),file_id:opt,root_id:opt,destination_root:opt,relative:str,folder:str,name:name.optional(),paths:z.array(name).min(1).max(100).optional()},false,true)
op('event','记录或修改事件、移除或恢复。file_ids 用于关联资料。',{project_id,event_id:opt,title:name.optional(),date:z.union([z.literal(''),z.iso.date()]).optional(),type:choice('汇报','来件','会议','修改','反馈','发布','交付','里程碑','记录').optional(),note:str,tags:str,file_ids:ids.optional(),removed:flag},false,true)
op('board','读取画布。guide 提取主阶段、颜色、间距和弧高；nodes 返回位置、尺寸和引用；branches、flows、relations 返回分支、流程和资料连线及弯曲。',{project_id,board_id,section:choice('nodes','flows','branches','guide','relations').optional(),...pager},true)
op('canvas','新建、改名、自动排版、移除或恢复专题画布。',{project_id,action:choice('create','rename','layout','remove','restore'),board_id:opt,name:name.optional()},false,true)
const tint=z.string().regex(/^(#[a-f0-9]{6})?$/i).optional(),pattern=choice('','solid','dash','dot','dashdot').optional()
op('node','添加或编辑节点。root_id 和 relative 关联真实文件夹，留空 relative 表示根目录。parent_id 新增一个来源并可设置该分支样式，空字符串清空来源。parent_ids 一次替换全部来源。width、height 为画布像素，null 恢复自动大小。remove 仅从画布移除节点。',{project_id,board_id,node_id:opt,parent_id:z.string().max(128).optional(),parent_ids:ids.optional(),width:z.number().int().min(64).max(1600).nullable().optional(),height:z.number().int().min(32).max(1000).nullable().optional(),shape:choice('','rect','round','pill','diamond','oval').optional(),color:tint,branch_color:tint,branch_pattern:pattern,root_id:opt,relative:str,label:name.optional(),kind:choice('topic','step','decision','start','end').optional(),x:coord.optional(),y:coord.optional(),file_id:opt,event_id:opt,detach:flag,locked:flag,folded:flag,remove:flag},false,true)
const point=z.strictObject({x:coord,y:coord})
const flowEnd=z.union([id,point.extend({anchor:point.optional()})]).optional()
op('flow','创建、重接、编辑或删除连线。from 和 to 分别传节点 ID 或画布坐标 {x,y}，可省略未修改的端点。branchLine 连回两个节点后恢复为分支。bend 为相对中点的偏移量，null 恢复自动走线。',{project_id,board_id,flow_id:opt,from:flowEnd,to:flowEnd,color:tint,pattern,label:str,bend:z.object({x:coord,y:coord}).nullable().optional(),remove:flag},false,true)
op('snapshot','保存带文件的版本快照，或校验已保存版本。',{project_id,action:choice('create','verify'),title:name.optional(),file_ids:ids.optional(),event_id:opt,version_id:opt})
op('delivery','导出已留存版本的交付包到指定本地文件夹。',{project_id,version_id:id,file_ids:ids.min(1),directory:name})
op('backup','将当前资料库备份到指定本地文件夹，可选附带原始文件。',{directory:name,originals:flag})
op('activity','列出当前会话中最近执行的操作及结果。',{},true)
const bend=z.object({x:coord,y:coord}).nullable().optional()
op('branch','用来源和目标节点 ID 添加、调整或移除一条分支，不影响其他来源。bend 为中点偏移，null 重置。relation_type 指定已有资料关系时仅编辑其画布样式。',{project_id,board_id,from:id,to:id,color:tint,pattern,bend,remove:flag,relation_type:opt},false,true)
op('board_screenshot','截取当前画布并返回 PNG 图片与坐标，默认 viewport 当前视野，full 全部展开内容，region 指定画布坐标左上角及宽高。可直接调用，指定项目和画布时先打开。每次编辑后重新截图检查。',{project_id:opt,board_id:opt,mode:choice('viewport','full','region').optional(),region:z.strictObject({x:coord,y:coord,width:z.number().min(1).max(100000),height:z.number().min(1).max(100000)}).optional(),max_size:z.number().int().min(400).max(2560).optional()})
op('board_action','操作当前项目画布。select、copy、cut、duplicate、delete 可指定 node_ids 或 flow_ids，也可同时指定两者。paste 可指定中心 x、y。zoom 为绝对倍率，fit_selection 聚焦选区，separate 仅错开当前可见的重叠节点，保留锁定位置，可撤销。',{project_id,board_id,action:choice('select','select_all','copy','cut','paste','duplicate','delete','undo','redo','fit','fit_selection','separate','zoom'),node_ids:ids.optional(),flow_ids:ids.optional(),x:coord.optional(),y:coord.optional(),zoom:z.number().min(.01).max(2.3).optional()},false,true)
op('library','查看当前资料库路径、恢复库和存储位置。',{},true)
op('move_library','将全部库复制到 directory 下新建的 FolioTrace 文件夹，原库保留，校验后自动重启。重连后用 library 核对。',{directory:name},false,true)
op('purge_project','永久删除已移除项目的软件记录，保留磁盘原件。',{project_id},false,true)
op('project_brief','整理项目的第一步。只读返回跨分组阅读清单、真实 ID、事件和版本线索、关系及同名和缺失风险。候选不代表已读正文。',{project_id,query:str,limit:z.number().int().min(1).max(40).optional()},true)
op('board_audit','只读检查画布节点重叠、交叉、穿线、孤立、悬空及来源覆盖。返回问题 ID、局部截图区域与修复建议。对当前画布采用实测尺寸。',{project_id,board_id},true)
// The agent owns composition and semantics. Never infer edges from input order.
const key=z.string().trim().min(1).max(80)
const annotation=z.string().trim().max(500).optional()
const card=z.strictObject({
 key,label:name.optional(),x:coord.optional(),y:coord.optional(),file_id:opt,event_id:opt,root_id:opt,relative:str,
 width:z.number().int().min(64).max(1600).optional(),height:z.number().int().min(32).max(1000).optional(),
 shape:choice('rect','round','pill','diamond','oval').optional(),color:tint,caption:annotation
})
const wire=z.strictObject({key,from:key.optional(),to:key.optional(),kind:choice('branch','flow').optional(),label:name.optional(),color:tint,pattern,bend,routing:choice('curve','rail').optional(),caption:annotation})
op('board_sketch','自由构图，返回真实画布 PNG、尺寸、质量检查及临时 draft_id。不会保存或改动现有图。首次给 name 和 nodes，每个新节点给唯一 key、中心 x/y 及 label 或真实来源。root_key 指中心节点，默认首项。links 仅连接明确关系，branch 表归属，flow 为有向线。caption 写依据、位置或疑点，intent 简述整理目标。再次传 draft_id 和按 key 的局部变动即可迭代，omit_nodes 自动移除相连的旧线，omit_links 可单独删除线。保留最近 8 份草稿，断开即清空。',{
 project_id,draft_id:opt,name:name.optional(),intent:annotation,root_key:key.optional(),
 nodes:z.array(card).max(180).optional(),links:z.array(wire).max(300).optional(),
 omit_nodes:z.array(key).max(180).optional(),omit_links:z.array(key).max(300).optional(),
 max_size:z.number().int().min(400).max(2560).optional()
},true)
op('save_sketch','将已查看的草稿保存成一张新专题画布，返回节点和线的实际 ID。不会覆盖旧画布或改动磁盘原件。',{project_id,draft_id:id})
op('research_map','仅用于用户明确要求按研究阶段绘图的场景。自由整理项目优先用 board_sketch。按顺序传 stages，并列主题设 sequence=false。items 以唯一 key、parents 绑定阶段与来源，links 用 key 连接。',{
 project_id,name,title:name.optional(),sequence:flag,reference:z.strictObject({project_id,board_id}).optional(),
 stages:z.array(z.strictObject({key:id,label:name,transition:z.string().trim().max(10).optional()})).min(2).max(12),
 items:z.array(z.strictObject({key:id,parents:ids.min(1),label:name.optional(),file_id:opt,event_id:opt,root_id:opt,relative:str})).max(150),
 links:z.array(z.strictObject({from:id,to:id,label:z.string().max(240),pattern,color:tint,bend})).max(200).optional()
})
module.exports=operations
