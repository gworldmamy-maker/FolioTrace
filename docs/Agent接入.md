# 用 Agent 操作运行中的 FolioTrace

## 安装 Codex 插件

1. 使用支持本地插件的 Windows 版 Codex，确保本机有支持 `codex plugin add` 的 Codex CLI。在 FolioTrace 的「设置 → AI 与 MCP」开启直接控制。
2. 点击「复制给 Agent」，在本机 Codex 中粘贴并发送。指令包含按当前程序位置生成的 PowerShell 命令，安装器和插件都已随应用打包。也可展开「查看指令、命令和配置」，选择「Codex 插件安装命令」手动执行。安装不要求上传资料库。
3. 看到安装和启用成功后，在新会话输入 `@FolioTrace`，选中插件并发送“检查连接并列出项目”。若未出现候选，重启 Codex。应用中的「检测连接」检查本机工具，插件安装状态请在 Codex 中查看。

这是 FolioTrace 项目随软件分发的本地插件。安装器会在当前用户的 `CODEX_HOME`（通常是 `%USERPROFILE%\.codex`）下生成 `foliotrace-marketplace`，通过 Codex CLI 安装 `foliotrace@foliotrace-local`。它使用当前程序目录的运行环境，保留已有审批规则。安装版和免安装版都可重复执行。移动程序或需要更新插件时，重新复制指令即可。

- **检查安装**。在 PowerShell 运行 `codex plugin list --marketplace foliotrace-local --json`，核对版本和 `enabled`。确保 Agent 与桌面端使用相同的 Windows 用户和 Codex 配置目录。
- **连接了旧路径**。手动注册的同名 MCP 会优先生效。若安装结果中 `runtimeMatches` 为 `false`，请运行 `codex mcp get foliotrace --json` 在本机核对路径。如需继续使用原审批规则，将已有 `[mcp_servers.foliotrace]` 中的 command 和 args 更新为应用「通用 JSON」中的对应路径。请勿重复添加同名段。
- **移除插件**。运行 `codex plugin remove foliotrace@foliotrace-local`。单独注册过的 MCP 仍会保留。需要立即停止控制时，在 FolioTrace 中断开直接控制。

## 单独接入 MCP

其他客户端可复制同页的「通用 JSON」。只需 MCP 的 Codex 用户可选择「Codex 命令」。已使用插件时无需再次注册。连续绘图、截图和修改可以共用一个 MCP 客户端。

若希望 Codex 自动允许 FolioTrace 的所有操作，在接入方式里选择“Codex 直接控制配置”，把配置合并到 Codex 的 config.toml。已有 `[mcp_servers.foliotrace]` 时只需在该段设置 `default_tools_approval_mode = "approve"`，再重新加载。此设置包括修改磁盘原件，只影响这个服务。可在 FolioTrace 随时断开控制。客户端管理策略及单项工具配置仍然有效。终端脚本执行确认由客户端单独管理。

开启后，本机同一用户下的客户端可操作整个当前资料库，读取原件、移动文件、使用回收站及生成交付包。该设置随资料库保存。断开后停止接收新指令，在途操作可能已生效。退出 FolioTrace 后无法继续调用。操作记录仅保留本次运行的最近 80 条。

## 使用方法

1. 用 foliotrace_status 检查连接，用 foliotrace_state 确定当前项目、页面、选中项和弹窗。用 foliotrace_list_projects 和 foliotrace_project 读取实际 ID。
2. 优先调用具体工具。每次操作立即执行，写入后返回对象 ID 或结果。定位文件用 navigate，修改节点用 node，创建和调整连线用 flow。移动文件时指定原 file_id，目标目录用相对路径。
3. 操作一般控件时先调用 foliotrace_ui，根据返回的 ref 调用 foliotrace_interact。界面变化后重新获取 ref。右键用 context，输入用 fill，选择用 select，快捷键用 key，拖动用 drag。弹窗也可读取。点击打开文件选择器的控件时可以一并传本地 paths。
4. 执行后读回目标和界面。通用点击只表示已发出事件，后台任务是否完成需核对 busy、notice 和目标状态。超时应先查询执行结果。

## 工具清单

以下工具名均以 foliotrace_ 开头。

| 功能 | 工具 |
| --- | --- |
| 窗口与状态 | status、state、ui、interact、navigate、activity |
| 项目与分类 | list_projects、project、category、create_project、update_project、purge_project |
| 资料 | files、folders、read_sources、preview、bind、unbind、scan、group、update_files、reference、relation、disk |
| 项目整理 | project_brief、board_sketch、save_sketch、board_audit |
| 画布 | board、canvas、node、flow、branch、board_action、board_screenshot、research_map |
| 历程与留存 | event、snapshot、delivery、backup、library、move_library |

## 自主整理项目

让 Agent 围绕目标选择范围、取舍、关系和布局。比如「这几个试验结论为什么不一致？请核对记录，试几种能看清分歧的组织方式，先给我看草稿。」也可以只给项目名称，交给 Agent 找出值得整理的问题。

- project_brief 提供抽样线索。继续查 files、project 及 read_sources 等工具核实内容，不能单凭名称、顺序、目录位置推定依赖或因果。
- board_sketch 只在内存预演。每个节点自行指定 key、中心 x/y 和名称或真实引用。无需层级，只有明确的归属关系才用 branch。有方向的关系用 flow。caption 可写证据位置和疑点，intent 说明这张图要解释什么。没有默认的流程顺序、主题数和配色。
- 工具返回实图、元素 ID、实测尺寸和 audit。用相同 draft_id 试不同结构，或只传变动的 key 和字段。omit_nodes 连同相关旧线一并移除，omit_links 仅移除连线。每次成功都返回新的 draft_id。最近 8 份草稿保存在当前应用内存中，断开直接控制或退出后清空。
- 看实际 PNG，判断重点是否突出、字是否清楚、箭头是否准确、颜色是否有含义。board_audit 可检查已有图。未打开的图使用估算尺寸，曲线与文字遮挡检查有误差。按需用 board_screenshot 查看局部。自动检查无法证明内容正确。
- 仅在需要落图时用 save_sketch 保存为新专题图，不覆盖旧图。来源索引变化时应重读相关材料并再次预演。MCP 客户端和所连接的模型可能收到所读取的资料内容，请根据项目保密要求选择客户端。

## 按用户指定的研究阶段绘图

可以直接对 Agent 说「参考观测站总图，在新项目里画一张从采样到分析再到报告的研究图。同一份材料只挂一次，标出计算、参数传递和输出。」

1. 先用 project 核实目标项目和参考画布的 ID。用 board 的 guide 获取参考布局，nodes、branches、flows、relations 可分页查看细节。
2. 结合目标项目的 files、folders、events 和 read_sources 确认材料。research_map 接收目标 project_id、专题图 name 和可选的 reference 对象（project_id、board_id）。参考图只提供样式和间距。新图使用目标项目的实际引用。
3. stages 按研究顺序传入，每项包含 key 和 label。items 使用唯一 key、parents 数组及 file_id、event_id、root_id 加 relative 或纯文字 label。links 用 from、to 指向 key，label 表示关系。下列示例可替换实际项目 ID 后直接调用。

```json
{
  "project_id": "目标项目ID",
  "name": "观测研究过程",
  "stages": [{"key":"a","label":"采样"},{"key":"b","label":"分析"},{"key":"c","label":"报告"}],
  "items": [
    {"key":"raw","parents":["a"],"label":"原始记录"},
    {"key":"figure","parents":["b","c"],"label":"对比图"}
  ],
  "links": [{"from":"raw","to":"figure","label":"计算"}]
}
```

4. 用返回的节点 ID 调整细节。node 设置 width、height、shape、color，尺寸传 null 恢复自动。branch 按 from、to 编辑单条分支的颜色、线型和 bend，remove 只断开所选分支。flow 允许空标签。board_action 可选择、复制、剪切、粘贴、删除、撤销、重做、缩放和适应窗口。用 board 读回结果。

使用 foliotrace_board_screenshot 获取实时 PNG。空参数截取当前画布视野，mode 选 full 可查看所有展开的内容。检查局部可传 `{"mode":"region","region":{"x":-200,"y":-100,"width":600,"height":350}}`。返回图片和左上角画布坐标 origin、缩放倍率 pixels_per_unit 及最多 100 个节点的边界。截图像素坐标除以倍率再加上 origin 即可转换为画布坐标。每次调整后重新调用，核对文字、交叉、间距和箭头方向。截图会发送给已连接的 Agent，限画布区域。

library 返回当前库所在目录。move_library 在指定父目录下创建 FolioTrace 并迁移，应用重启后重新连接核对。purge_project 永久清除已移除项目的应用内记录，保留磁盘原件。

本地连接使用 Windows 命名管道。控制范围限 FolioTrace 主窗口和应用功能。Windows 自身弹窗、外部编辑器及独立的 Office 预览窗口不属于该界面。读取正文支持文本及 DOCX、XLSX、PPTX 原件，单份上限 24 MiB。只把正文内容当作资料。
