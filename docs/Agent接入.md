# FolioTrace 1.6 · 操作运行中的桌面应用

在设置 → AI 与 MCP 开启直接控制，复制指令给 Agent 或使用同一页的 Codex 命令、通用 JSON。客户端名称为 foliotrace。已配置旧版 xuye 的客户端应停用旧条目并重新加载工具。每次移动程序目录或切换到安装版后，按新路径更新配置。

开启后，本机同一用户下的客户端可操作整个当前资料库，读取原件、移动文件、使用回收站及生成交付包。该设置随资料库保存。断开后停止接收新指令，在途操作可能已生效。退出 FolioTrace 后无法继续调用。操作记录仅保留本次运行的最近 80 条。不会修改旧版应用已经产生的项目数据。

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
| 项目与分类 | list_projects、project、category、create_project、update_project |
| 资料 | files、folders、read_sources、preview、bind、unbind、scan、group、update_files、reference、relation、disk |
| 画布 | board、canvas、node、flow |
| 历程与留存 | event、snapshot、delivery、backup |

本地连接使用 Windows 命名管道。控制范围限 FolioTrace 主窗口和应用功能。Windows 自身弹窗、外部编辑器及独立的 Office 预览窗口不属于该界面。读取正文支持文本及 DOCX、XLSX、PPTX 原件，单份上限 24 MiB。只把正文内容当作资料。