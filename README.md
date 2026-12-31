<h1><img src="art/icon.png" width="40" alt="" align="absmiddle"> FolioTrace</h1>

**Windows 本地项目资料管理器。** 关联已有文件夹，在画布上梳理文件关系，按项目历程找回每次交付的版本。

[下载 Windows x64 安装版](https://github.com/gworldmamy-maker/FolioTrace/releases/download/v1.15.1/FolioTrace-1.15.1-setup.exe) · [免安装版](https://github.com/gworldmamy-maker/FolioTrace/releases/download/v1.15.1/FolioTrace-1.15.1-windows-x64.zip) · [更新日志](https://github.com/gworldmamy-maker/FolioTrace/releases/latest) · [使用指南](docs/使用指南.md)

![FolioTrace 1.15.1 项目首页，展示自定义封面、项目阶段和最近进展](docs/images/projects.png)

## 让 AI 把项目资料画成图

> `@FolioTrace` 把海岸观测站的十月潮位资料画成一张图，点开节点就能查看对应文件。

[![Agent 从潮位复核事件出发，逐步连接四个分支和八份文件](docs/images/agent-map.gif)](docs/images/canvas.png)

**13 个节点，12 条连线，本机绘制约 1 秒。** 仅计本次 MCP 绘图指令的执行时间，不含模型阅读和思考。动图以约 1/3 速度播放。

## 把复核意见和报告一起留存

北岸站更换电池那天没有完整记录。Agent 定位到「缺测值保留为空」的复核意见，记入项目历程，再把简报和依据一起保存为快照。

![Agent 读取资料、定位复核原文、记录里程碑并留存四份文件，最后展开操作记录](docs/images/agent-review.gif)

两段演示均在 FolioTrace 1.15.1 中用虚构资料和预先编写的 MCP 指令实录。协作演示在各步之间留有阅读停顿。

**接入 Codex**　打开「设置 → AI 与 MCP」，开启直接控制，点击「复制给 Agent」并发送给 Codex。直接控制允许读取资料和修改原件，请只连接可信客户端。[接入指南](docs/Agent接入.md)

<details>
<summary>查看资料、画布和历程的完整界面</summary>

**资料**　可以框选文件，也能在这里和 Windows 资源管理器之间双向拖放。移动、改名和移到回收站会改变磁盘原件，解除关联会保留原件。

![资料页按月份展开观测数据，显示每份文件的来源、日期和大小](docs/images/files.png)

**画布**　双击文件节点预览原件。连线时将鼠标停在边缘，画布会自动平移。

![十月潮位复核专题图，四个分支分别指向八份资料](docs/images/canvas.png)

**历程**　在历程或版本页按 Ctrl+F，输入文件名就能定位到相关记录。原件改名后仍可按旧名称查找快照。

![秋季汇报和缺测复核的两条事件，附关联文件与留存版本](docs/images/timeline.png)

</details>

<details>
<summary>安装、更新与备份</summary>

需要 Windows x64 和 Microsoft Edge WebView2 Runtime。免安装版请完整解压后运行 `FolioTrace.exe`。首次启动为空资料库，本地管理功能可离线使用。

在「设置 → 软件更新」检查新版。更新程序验证清单签名和文件校验值，Windows 可执行文件未做 Authenticode 签名。升级会沿用原资料库。手动移动或删除程序目录前，请先在「设置 → 资料库」核对位置，必要时迁移资料库，并单独备份重要原件。

</details>

<details>
<summary>从源码构建</summary>

使用 PowerShell 7、Node.js 24.16.0、Rust stable（`x86_64-pc-windows-gnu`）和 MinGW-w64。原生辅助程序需要 .NET Framework 4.x 的 C# 编译器，制作安装包还需 NSIS。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run pack
npm.cmd start
```

用 `npm.cmd run installer` 生成安装程序。构建结果在 `release/` 目录。[构建与发布说明](docs/本地发布.md)

</details>

[MIT 许可证](LICENSE) · 第三方组件遵循各自的许可证。
