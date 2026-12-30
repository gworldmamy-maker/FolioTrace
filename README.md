<h1><img src="art/icon.png" width="44" alt="" align="absmiddle"> FolioTrace</h1>

**把本地文件、项目历程和交付版本放在一起。** FolioTrace 是一款 Windows 桌面应用。关联已有文件夹，就能在原有目录上整理资料、画流程图、记录关键决策，回看某次汇报用过的文件。

[下载 Windows x64 安装版](https://github.com/gworldmamy-maker/FolioTrace/releases/download/v1.15.1/FolioTrace-1.15.1-setup.exe) · [下载免安装版](https://github.com/gworldmamy-maker/FolioTrace/releases/download/v1.15.1/FolioTrace-1.15.1-windows-x64.zip) · [最新发布](https://github.com/gworldmamy-maker/FolioTrace/releases/latest) · [使用指南](docs/使用指南.md) · [接入 AI Agent](docs/Agent接入.md)

![项目首页，可按分类展开项目，查看置顶项目、当前阶段与最近进展](docs/images/projects.png)

## 选择界面风格

打开「设置 → 常规」，可以预览经典、液态玻璃和纸感三种风格，搭配明暗模式和十种主题色。

![液态玻璃风格与主题色设置](docs/images/appearance.png)

## 从一个文件夹开始

选择「从文件夹创建项目」，添加一个或多个本地目录。可按课题、论文或个人作品自定义分类，给每个项目设置封面和阶段。以下截图来自实际运行的应用，使用虚构的「海岸观测站」示例。首次启动为空资料库。

### 浏览和整理原件

在目录树中展开「原始数据」，按月份查找采样记录。可预览 Markdown、文本和常用 Office 文档。将外部文件拖到目标文件夹会复制到磁盘，移动、重命名和移到回收站也会作用于真实文件。只想归类时，可以使用分组。

在资料页按 Ctrl+L 输入项目路径，用 Tab 补全。按住 Ctrl 或 Shift 可同时选中文件和文件夹，也可以从空白处拖动框选。把所选原件拖出窗口，放到 Windows 资源管理器中即可复制。项目内拖动时留意指针旁的提示，同卷移动需要确认，按住 Ctrl 可以复制。详见[资源管理器操作](docs/使用指南.md#资源管理器操作)。

双击画布里的文件夹节点，可直接跳到资料页的对应位置。右键单击资料页目录树、列表或缩略图中的文件夹，选择「在文件夹中定位」，即可在 Windows 资源管理器中选中它。

![项目资料页，左侧展开文件夹，右侧查看文件和修改日期](docs/images/files.png)

### 把文件连成一张图

可以让 Agent 根据项目资料自行组织画布，也可以指定一张已有画布作为参考。同一份文件可以连接多个来源。也可以从目录树拖入文件夹、文件或事件，每次只添加所选节点。用连线标出数据、脚本与成果之间的关系，拖动线条调整弯曲或改接端点。单独删除节点会保留流程线和分支线，拖入新节点即可接回。左键框选节点和连线，中键平移，双击文件节点预览。

连线时把鼠标停在画布边缘，视图会自动平移。鼠标越过窗口边缘后，预览箭头仍保持可见，回到画布即可接上目标节点。「画布检查」能定位连线交叉、文字遮挡和节点重叠。按 Shift+1 看全图，Shift+2 聚焦所选。

![项目画布将观测计划、原始数据、分析脚本和成果报告关联到具体文件](docs/images/canvas.png)

### 让 Agent 看图调整

在「设置 → AI 与 MCP」开启直接控制，选择项目后点击「复制整理任务」，发给已连接的 Agent。可以写下想弄清的问题，也可以让 Agent 自行判断。Agent 可通过 `foliotrace_project_brief` 查找资料线索，核对正文、版本和事件，再用 `foliotrace_board_sketch` 预演不同构图。选定的草稿可通过 `foliotrace_save_sketch` 保存为新专题图。

支持图片的 Agent 可通过 `foliotrace_board_screenshot` 获取当前视野、全图或局部，检查箭头、节点间距和文字遮挡，再直接调整。下图是 MCP 从示例项目返回的实际截图。

![水质监测示例的采样、分析与报告阶段，以及共享文件和输出关系](docs/images/research-map.png)

### 回看一次汇报

在历程里记录日期、结论和相关文件，把对外报告与内部依据分开。事件默认引用当前文件。需要保留当时的内容时，保存快照，之后可以对比版本或生成交付包。

只记得文件名时，在「历程」或「版本与交付」按 Ctrl+F 搜索。选中结果后，清单会自动展开并定位到对应文件。即使原件后来改名，也可以按留存时的文件名查找快照。点击交付记录中的版本名，可回到当时使用的快照。

![项目历程中查看采样位置确认和秋季数据校验记录](docs/images/timeline.png)

### 解除目录关联

在「资料 → 原始目录」右键单击已关联的**根目录**，选择「解除关联」并确认。磁盘原件、历史记录、画布节点和快照都会保留。仍被其他关联目录覆盖的文件会继续显示。单独关联的文件也能在「关联资料」中解除。

![从原始目录的右键菜单解除与当前项目的关联](docs/images/unlink.png)

## 用 AI Agent 操作项目

**在 Codex 里使用 `@FolioTrace`**。安装版和免安装版都带有 FolioTrace 的本地 Codex 插件、操作技能和 MCP 服务。请使用支持本地插件的 Windows 版 Codex 和 CLI。

1. 在「设置 → AI 与 MCP」开启直接控制，保持 FolioTrace 运行。
2. 点击「复制给 Agent」，粘贴到本机 Codex 并发送。按提示允许安装，等待它核对插件状态。无需另装 Node.js 或编辑配置文件。
3. 在新会话里输入 `@FolioTrace`，从候选里选中插件，再说明任务。若候选未刷新，请重启 Codex。其他 MCP 客户端可在同一设置页展开配置并选择「通用 JSON」。

> 打开海岸观测站，按月份把潮位数据、处理脚本和报告连到一张新画布上。保留文件原来的位置。

直接控制允许客户端读取资料和修改磁盘原件，请只连接可信客户端。可随时断开连接。[查看工具清单与配置方法](docs/Agent接入.md)

## 安装与更新

- 安装向导支持自选目录。免安装版请完整解压，再打开 `FolioTrace.exe`。两种版本共用当前 Windows 用户的本地资料库，请避免同时运行。
- 需要 Microsoft Edge WebView2 Runtime。基础功能可离线使用，Office 原版预览需要对应的本机预览插件。
- 从 1.6.0 起，程序默认自动检查 GitHub Releases 并下载新版。打开「设置 → 软件更新」也能手动检查。保存工作后点击「重启并更新」，程序将在原目录完成升级。更早版本请先手动安装。
- 首次使用时，资料库默认建在 `FolioTrace.exe` 所在目录下的 `Library\FolioTrace`，存放项目记录、快照和预览缓存。请选用自己的可写目录。若无法创建该目录或位置已被占用，则使用 `%LOCALAPPDATA%\FolioTrace`。资料库路径配置、Agent 连接信息和软件更新缓存仍在当前用户目录。
- 升级、重装和更换程序位置都会沿用原资料库。要换盘，请在「设置 → 资料库」中选择「更改位置」。卸载会保留资料库，手动删除或移动整个程序文件夹前请先迁移资料库，重要原件请另行备份。
- 更新时验证 Ed25519 清单签名和程序包 SHA-256。Windows 可执行文件未使用 Authenticode 签名。更新请求不上传项目资料。

## 从源码构建

使用 Windows x64、PowerShell 7、Node.js 24.16.0、Rust stable 的 `x86_64-pc-windows-gnu` 工具链及 MinGW-w64。原生辅助程序使用 .NET Framework 4.x 的 C# 编译器。制作安装包还需要 NSIS，将 `makensis.exe` 加入 PATH 或设置 `NSISDIR`。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run pack
npm.cmd start
npm.cmd run installer
```

构建结果写入 `release/`。前端使用 Svelte 5 和 TypeScript，桌面窗口使用 Tauri 2，Node.js 资料进程管理 SQLite 索引、预览和快照。[构建与发布说明](docs/本地发布.md)

## 许可证

采用 [MIT 许可证](LICENSE)，允许商用和修改，分发时请保留版权和许可声明。第三方组件遵循各自的许可证。
