<div align="center">

[English](README.md) · **简体中文** · [日本語](README.ja.md)

# Trivium

**一个用于编程的桌面工作区，由 pi Agent 驱动。**

你的 pi 会话和登录信息都在一个窗口里，Agent 的步骤、差异、终端和浏览器一目了然。

[![Built on pi](https://img.shields.io/badge/built%20on-pi%20SDK-5457E8?style=flat-square)](https://www.npmjs.com/package/@earendil-works/pi-coding-agent)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-16171B?style=flat-square)](#系统要求)
[![Status](https://img.shields.io/badge/status-early%20preview-A65A08?style=flat-square)](#路线图)
[![License: MIT](https://img.shields.io/badge/license-MIT-0B7A6E?style=flat-square)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/SkarnerV/Trivium?style=flat-square&color=0B7A6E)](https://github.com/SkarnerV/Trivium/stargazers)

[功能](#功能) · [快速开始](#快速开始) · [工作原理](#工作原理) · [扩展](#扩展) · [路线图](#路线图) · [参与贡献](#参与贡献)

<img src="docs/screenshots/hero.png" alt="Trivium 的代码模式：一次完成的 bug 修复，包含步骤、Agent 的回答，以及带可审阅差异的源代码管理面板" width="100%">

</div>

## 为什么选择 Trivium

终端里的 Agent 很好用，直到你想看清它到底做了什么。Trivium 让 Agent 的工作始终可见：它执行的每一步、
每一步花了多久、它正在等待你回答的问题，以及它留下的精确差异。

底层是通过 SDK 嵌入的 [pi](https://github.com/earendil-works/pi)。你的会话就是普通的 pi 会话，
也可以在 pi CLI 中打开；所有 pi 扩展、技能和提供商在这里都能使用。

## 功能

### 代码，一个窗口

Trivium 专为修复和构建软件而设计。Agent 默认可以使用 `read` `bash` `edit` `write` 和 `browser`，
对话旁的标签页面板包含源代码管理、文件、预览、服务、终端和浏览器。会话会在后台继续运行，你可以同时在另一个会话中工作。

### 看到工作过程，而不只是答案

- **步骤可折叠也可展开。** Agent 工作时，进度说明会留在对话中；最终回答给出后，进度说明和中间步骤会折叠在“已完成 用时 6.4s · 8 个步骤 · 1 个失败”下。展开即可看到每次读取、搜索、编辑和命令，以及它们的结果和耗时。
- **正在做什么。** “工作中”下方有一行低调的文字，写明当前步骤，命令则显示其最新一行输出。
- **子 Agent 像真正的 Agent 一样工作。** `pi-subagents` 调用会显示委派给了谁、每个子 Agent 在做什么，并行时每个子 Agent 一行；展开后可以看到任务、结果、模型和 token。后台结果会作为一次独立的运行送达。
- **代码模式的编排工作方式。** 在项目会话的消息框中选择，或在设置 → 智能体中设置新会话的默认值。Agent 先勘察大型任务，默认只安排一个编写代理，并为互不冲突的并行编写任务分配独立的托管工作树，之后应用补丁并在项目中检查结果。默认方式保留原有指引。对话显示计划和每个子 Agent；打开任意子 Agent 可在对话旁或独立窗口中阅读其会话，并可停止工作流中或后台运行的子 Agent。子 Agent 在项目中的更改会出现在源代码管理中，且子 Agent 运行在代码的权限关卡之下，不会自行弹出审批提问。分叉会话继承工作方式。
- **回复中的图表。** Agent 回复中的 Mermaid 和 PlantUML 代码块会直接在对话中绘制为交互式图表：支持缩放和平移、全屏放大、在预览中打开，或下载为 SVG 或 PNG。
- **运行中排队或引导。** Agent 工作时也可以输入：`↵` 会将后续消息加入消息框上方的可见队列（可对每条排队消息执行引导、编辑或删除），`⌥↵` 引导当前运行，`esc` 停止。
- **上下文一目了然。** 一个小圆环显示上下文窗口用了多少；悬停可查看明细以及何时会自动压缩。
- **回复耗时。** 指向一条回复，即可看到回答时间、总耗时、首个 token 用时和每秒 token 数。
- **用平实的语言说明限额。** 当提供商的用量上限或余额用尽时，Trivium 会说明发生了什么、何时重置、去哪里充值，提供商的原始消息一键可见。

### 对话

- **分屏视图。** 可通过侧边栏菜单、`⌘`+点击会话、将会话拖到窗口左半或右半，或按 `⌘⇧\` 并排打开两个会话。可拖动调整分屏宽度，重启后会记住分屏布局；窗口较窄时自动切换为两个标签页。
- **编辑、分叉或复制任意消息。** 编辑会就地打开一条消息，发送后从这里重新开始；pi 会把旧的回复保留在单独的分支上。分叉会把对话截至某条消息的内容复制到一个新会话中。复制会按原样复制消息或回复的 Markdown。
- **无项目的聊天。** 在“新会话”中选择**无项目**，即可开始不需要文件夹的对话。这些聊天位于侧边栏的“聊天”下。
- **置顶与整理。** 右键点击项目或会话，可以将其置顶、新建会话、将消息导出为 Markdown、复制会话 ID、归档或删除。超过 8 个会话的项目会将较早的会话折叠在**显示更多**后面。归档的会话会离开侧边栏和搜索，移到**已归档**，按工作区列出，可在此还原或删除。
- **线程收件箱（测试版功能）。** 在**设置 → 通用**中开启后，所有项目的会话会列在一起，最新的在最前，代替按项目分组，并改称为线程。Agent 工作期间，线程会折叠到底部的**工作中**里，完成或向你提问时回到列表最前。处理完后点击线程的 ✓ 标为已处理：它会移到侧边栏底部折叠起来的**已处理**中，仍可打开和搜索，有新消息时会回到列表最前。7 天没有新消息的线程会自动标为已处理，已置顶、正在运行或等待你回答的除外。
- **一个按钮管理模型和思考强度。** 消息框中的模型按钮会打开一个菜单，用滑块调节思考强度，并提供可搜索的模型列表。

<p align="center">
  <img src="docs/screenshots/ask.png" alt="一次运行停在 Agent 的提问上，下面是带编号的选项" width="85%">
</p>

### 附件

点击回形针附加文件、将文件拖到消息框，或直接粘贴截图。图片的转换和缩放方式与 pi CLI 相同；文本文件以 `<file>` 块的形式加入。对话中会显示附加了什么；当所选模型无法读取图片时，消息框会给出提示。

### 项目信任

带有自己 `.pi` 文件夹（设置、扩展、技能、提示、MCP 服务器）的项目可以运行代码。Trivium 会像 pi CLI 一样在加载前询问：**信任**、**仅此一次**或**不信任**。选择会写入 pi 的 `trust.json`，pi CLI 也会记住；pi 的 `defaultProjectTrust` 设置同样有效。

### 命令与 MCP

- **输入 `/` 使用命令。** 列表中有扩展命令、提示模板和技能，以及 Trivium 的 `/compact [instructions]` 和 `/name <title>`。提供建议的命令（如 `/mcp login <server>`）也会补全参数。压缩之后（无论是 `/compact` 还是自动压缩），之前的消息仍显示在分隔线上方；智能体此后依据摘要工作。
- **MCP 服务器的用法与 CLI 相同。** Trivium 会加载 pi 内置的 MCP、codemode 和工具搜索扩展，因此会话启动时会连接 `~/.pi/agent/mcp.json` 以及已信任项目的 `.pi/mcp.json` 中的服务器。`/mcp` 可查看它们的状态。
- **用连接器页面管理它们。** **设置 → 连接器** 可以通过命令、URL 或从 Claude、Cursor、VS Code 粘贴的 `mcpServers` JSON 添加服务器，也可以编辑、移除或关闭它们。每个服务器都会显示是否已连接、是否需要登录（带**登录**按钮）或是否出错，并列出其工具。你可以为整个服务器或单个工具选择工具提供给 Agent 的方式：代码模式、按需搜索、始终或关闭。更改会写入 pi 的全局 `mcp.json`，pi CLI 也能看到。

### 在对话中直接回答问题和审批

当扩展提出问题（`select`、`confirm`、`input`、`editor`）时，问题会以卡片形式出现在对话中。
用 `1`–`9`、`⌘↵` 或 `esc` 回答。如果后台的某个会话需要你，你会收到通知。

### 审阅每一处更改

代码模式的侧边面板以标签页形式承载各个视图（就像浏览器标签页），可从**控制中心**打开，它是会话标题栏中唯一的按钮。点击后列出的清单可以启动和停止项目的服务、查看会话的子 Agent，并打开源代码管理、文件和在对话中查找。按钮会显示有多少个子 Agent 正在工作，有服务运行时还会带一个绿点。

- **源代码管理。** 一个标签页整合 git 状态、提交和历史：分支及推送/拉取、可由当前会话模型起草的提交信息输入框（支持选择在 `Trivium-Session` trailer 中关联会话）、已暂存与未暂存文件（可暂存、取消暂存和放弃更改）、合并冲突，以及所有分支的提交图。点击提交可查看作者、提交信息、更改的文件和差异（合并提交对比第一个父提交），并跳回关联的会话。Trivium 也会在 Agent 首次改动某个文件之前记录其内容，无论是通过 `edit`/`write` 还是 shell 命令（通过私有 git 快照完成，不会写入你的 `.git`，跳过 git 忽略的文件、超过 10 MB 的文件、项目之外的文件以及后台命令的写入），因此可以逐个还原本会话的编辑；在非 git 仓库中，源代码管理会列出本会话的编辑（支持逐文件还原）并提供初始化仓库的入口。选中文件会在同一标签页的列表下方打开差异（或标出改动行的完整文件），任何文件都可以在 VS Code 中打开。
- **文件。** 以文件树浏览整个项目，带有 git 状态标记、名称筛选，并可按需显示 git 忽略的文件夹。用 `@` 在消息框中提及文件、在 VS Code 中打开，或点击以在同一标签页的文件树下方阅读完整文件（已修改时可查看差异）。
- **预览。** 以标签页打开项目文件：HTML 页面在沙盒框架中显示，带有自己的样式、图片和脚本（网络被阻止；可在标签页菜单中关闭脚本），还支持设计画布（`canvas.json` 把多个 HTML 页面排成可平移、缩放的画板，Agent 会在实现界面前画出方案供你选择）、Markdown（含 Mermaid 和 PlantUML 图表，PlantUML 需要在本机安装）、CSV 表格、PDF、演示文稿（PPT 文件需要安装 LibreOffice，Windows 上也可使用 PowerPoint）、带行号的文本和图片。在文件中选中文字，点击**提及**即可引用到消息中。文件在磁盘上变化时会自动重新加载，也可在访达或文件资源管理器中显示。可以从步骤上的眼睛图标或回复中的文件路径打开。回复中的图表也可以在这里打开，或在应用上方放大查看：滚轮缩放，拖动移动，并可下载为 SVG 或 PNG。
- **服务。** 开发服务器、监视进程、数据库，以及命令留下的任何其他进程，例如 `npm run dev &`。运行超过 10 分钟仍未结束的命令也会自动转入这里的后台继续运行（由**设置 → 扩展**中的 `long-commands` 扩展控制），并在结束时向会话汇报。每个服务都会显示其命令、进程、监听的端口和最新输出，并提供**停止**按钮，停止它以及它启动的所有进程。可以在预览或浏览器中打开它的地址。标题栏和侧边栏中的绿点表示某个会话有服务在运行。会话被卸载时服务继续运行，会话被删除或 Trivium 退出时服务会停止（退出前会询问）。如果 Trivium 崩溃，下次启动时它们会再次显示。
- **终端。** 在会话的项目文件夹或工作树中打开一个属于你自己的 Shell：Windows 上是 PowerShell（已安装 PowerShell 7 时使用它），macOS 上是你的登录 Shell。可从新标签页打开，或按 `Ctrl` `` ` ``，再按一次回到消息框。切换标签页或会话、隐藏面板或重新加载窗口时它会继续运行；关闭它的标签页、删除会话或退出 Trivium 时结束。`⌘C` 复制选中内容，`⌘V` 粘贴（Windows 上未选中内容时 `Ctrl+C` 会中断命令）；Shell 保留自己的 `Ctrl` 快捷键，例如 `Ctrl+R` 和 `Ctrl+K`。右键可以复制、**添加到消息**（把选中内容作为代码块放进消息框）、清除或重启。
- **浏览器。** 面板标签页中的网页，由你和 Agent 共用。输入地址，或从新标签页打开；每个页面都有后退、前进、重新加载和地址栏，登录状态在会话之间保留，存储与 Trivium 自身分开（右键标签页可以清除浏览数据、在你自己的浏览器中打开页面或打开开发者工具）。Agent 的 `browser` 工具驱动这些页面来做端到端测试和界面检查，而不是自己另开浏览器：它打开页面并把页面读成可操作元素的列表，点击、输入、按键、选择选项、滚动、等待、截图（模型能读图时）、读取控制台和网络请求、运行 JavaScript，以及按手机尺寸排版页面，输入方式与你的操作无从区分。它打开的页面会显示在面板中，边框和指针标记它正在做什么；你查看别的标签页或会话时它也会继续工作。本机页面直接打开；其他网站或在页面中运行脚本，按命令的规则询问。会在 Trivium 之外打开浏览器的命令（如带界面的 Playwright 运行）也会询问，「跳过权限检查」模式除外；无界面的测试套件照常运行。

### 其他 Agent

会话默认在 pi 上运行，也可以换用其他 Agent。Trivium 支持任何兼容
[Agent Client Protocol](https://agentclientprotocol.com)（ACP）的 Agent，例如 Codex、Claude Agent、Gemini CLI 和
DeepSeek Harness，登录、模型和工具都用它们自己的。

- **在设置 → 智能体中添加。** 从开放的 Agent 列表 [ACP Registry](https://agentclientprotocol.com/registry) 中选择，输入启动它的命令，或选择**让 Trivium 添加**并填写名称或链接：Trivium 会在新会话中找出启动方法，在你同意所用的命令后添加。只有在你操作时，Trivium 才会下载、更新或登录 Agent；列表中有新版本时会提示。
- **和模型一起选。** 添加后，“新会话”的模型菜单中会出现一列图标，每个 Agent 一个，点击即可查看它的模型和思考强度。在已打开的会话中，也可以在两次运行之间换一个 Agent，它会从你的下一条消息开始接手。
- **同一个窗口。** 步骤、差异、提问、消息队列、源代码管理、分屏视图和导出都与使用 pi 时一样。之后重新打开会话时，只要 Agent 支持，就会从上次停下的地方继续；否则，会像下面所说的那样重新把对话提供给它。
- **规则由 Agent 自己定。** 它按自己的方式请求许可，它自己的模式显示在消息框中。Trivium 的权限模式对它不起作用，也不会阻止它访问 `.env` 文件。
- **对话会一起移交，但有上限。** Agent 读不到其他 Agent 的记忆，因此接手的 Agent 会随你的下一条消息收到一份对话记录：约 16,000 个 token 以内时完整移交，超出时优先保留你最初的请求、最新的消息和最近的更改。思考过程和图片不会移交，放不下的内容保存在一个文件中，Agent 可以查阅。换回之前的 Agent 时，它只会收到自己错过的部分。pi 会自己读取整段对话。发送之前以及移交发生的位置，对话中都会说明：从哪个 Agent 交给哪个 Agent、用什么模型、移交了多少条消息和步骤。
- **从 pi 给它分派任务。** 在设置 → 智能体 → 编辑中打开**接受 Trivium 分派的任务**，然后在 pi 的项目会话中按名称指定它，也可以带上模型和思考强度，例如“让 Codex 用 GPT-6 Luna、medium 审阅这些更改”。它会作为子代理工作，有自己的会话，可以打开查看，也可以停止。主代理会等待它的回答；如果你要求在后台进行，或者还有别的事要做，也可以让它在后台继续。这时它所在的行会显示它正在做什么，你可以继续对话，它的回答会作为单独的消息送达。停止后台任务、编辑引出它的那条消息或关闭 Trivium，任务都会结束。它能看到任务和项目，但看不到对话，用的是它自己的套餐。它请求许可时，按 Trivium 的权限模式处理，`.env` 文件仍然会被阻止；计划模式下不会分派任务。Trivium 只能回应 Agent 提出的请求：它自己的模式无需询问就能做的事，在这里也不会询问。
- **只有 pi 支持的功能。** 编辑和分叉消息、引导、工作方式、目标、扩展、技能，以及 Trivium 的 `browser` 工具。“重试”会在对话末尾再次发送你的消息。

### 记忆

Trivium 通过内置的 [`@pify/memory`](https://www.npmjs.com/package/@pify/memory) 跨会话记住内容：
一个全局的 `MEMORY.md`、每个项目一个 `.pi/memory/MEMORY.md`，以及每日日志。它拒绝保存凭据。
从侧边栏打开的**记忆**页面会显示 Agent 在所有位置、各个工作区以及每日日志中记住的内容。可以添加、编辑、
移到顶部或删除条目，支持撤销，并有“最近删除”列表。一个计量条显示每个文件有多少内容会加载到新会话中。
每个工作区都有一个开关，决定其会话是否加载该文件，并且可以在这台电脑上将它排除在 git 之外。

### 限额

**设置** 旁的小圆环显示当前模型的额度已用多少：以最接近用完的那项限额为准，达到 80% 变为琥珀色，用完变为红色。
点击可查看每项限额及其重置时间。**设置 → 限额** 列出所有会报告限额的提供商。OpenRouter 会报告密钥限额、预算和每日免费请求。
OpenAI 只在 ChatGPT 的用量页面上显示 ChatGPT 套餐的限额，因此圆环会链接到那里。没有适配器的提供商不显示圆环；
添加一个适配器只需在 `src/main/quota-adapters.ts` 中写一个函数。

### 用量

**设置 → 用量** 汇总过去 7 天、30 天或全部时间内所有会话的 token 和预估费用：总量及与上一周期相比的变化、
从缓存读取的输入占比、每天的柱形图，以及按模型和用量最大的会话的明细。一个过去 12 个月的日历会显示你的活跃日和连续天数。
指向某个模型的响应次数，可查看其平均首个 token 用时和输出速度。通过订阅登录使用的模型显示“订阅”而不是费用。

### API 代理

**设置 → API 代理**会运行一个本地服务，让其他应用使用你在 Trivium 中配置的模型。它在
`http://127.0.0.1:8787/v1` 响应 OpenAI Chat Completions 请求，在 `http://127.0.0.1:8787`
响应 Anthropic Messages 请求，支持流式与非流式、工具调用、图片和思考。默认情况下，应用无需
Key，或使用任意占位 Key 即可连接；开启**要求使用 API Key** 后，只有持有你在那里创建的 Key 的应用
才能连接，完整的 Key 只显示一次。关闭时，代理只检查请求到达时的 `Host` 和 `Origin`：没有有效 Key 的
请求，如果 `Host` 不是 `localhost`、`host.docker.internal` 或（允许网络访问时）本地 IP 地址，或者
`Origin` 属于其他网站，就会被拒绝。这只能防范网页，不能阻止其他客户端；如果反向代理把 `Host` 改写为
`localhost`，经由它的任何人都无需 Key 即可连接。要限定哪些应用可以连接，请开启**要求使用 API Key**，
它不受 `Host` 影响。无论有没有 Key，浏览器都不会让其他网站的网页调用代理。各供应商自己的登录信息和密钥
都留在 Trivium 中。模型以
`provider/id` 的形式请求，与 `/v1/models` 列出的一致；如果某个应用只会请求它自己的模型名称
（例如 `gpt-4o`），可以为模型另起一个名称。代理默认只在本机监听；允许网络访问后使用明文
HTTP，请只在可信网络中开启，并要求使用 Key，否则网络中的任何设备都能使用你的模型。代理运行时，
**请求**视图会显示每个应用发给模型的请求和收到的内容，以及 Trivium 发给供应商和从供应商收到的内容；可在**设置**中
关闭**记录请求**。它们只保存在内存中，直到 Trivium 退出，密钥会被遮盖。设置中还有一段可复制到智能体指令中的提示词，
智能体可以通过三个 GET 路由读回自己的请求。

### 为你所用

<p align="center">
  <img src="docs/screenshots/settings.png" alt="设置 → 扩展：代码模式带开关的扩展，以及 Trivium 附带的包" width="85%">
</p>

- **自己的扩展。** 将文件放入 `~/.trivium/apps/code/extensions/`，从任意位置添加一个，或关闭 pi 会加载的任何扩展。“添加扩展”对话框会推荐 pi 包。
- **自己的技能。** **设置 → 技能**会列出已加载的技能、它们的来源以及对应的 `/skill:` 命令。你可以关闭任意技能，创建或编辑 `SKILL.md`，上传文件夹、`.md` 文件或 `.zip`/`.skill` 压缩包，或将内置技能自定义保存到 `~/.trivium/apps/code/skills/`。
- **内置的包。** 代码模式自带可移除的 pi 包：记忆、子 Agent 和 `/plan`（以及 `long-commands`）。
- **权限模式。** 由 Trivium 自己的权限关卡执行，除了每个模式所写的规则外没有其他规则：**Plan 模式**（不能编辑；命令会询问，只读命令除外）、**始终询问**（每次编辑和每条命令，只读命令除外）、**接受编辑**（项目内的编辑直接运行，命令会询问）、**替我批准**（默认：只在 `rm -r`、`sudo`、`git push` 和修改项目外的文件前询问）或**跳过权限检查**。更改会从运行中会话的下一步开始生效，`.env` 文件在所有模式下都被阻止。
- **代码模式的模型。** 在**设置 → 智能体**中选择，或使用新会话的默认模型。
- **内置登录。** 使用 pi 自己的登录流程连接提供商：API 密钥、浏览器登录、设备码。每个提供商都会显示其标志。
- **自定义端点。** 添加 Ollama、LM Studio、vLLM、代理，或任何兼容 OpenAI、Anthropic 或 Gemini 的服务器。Trivium 会获取其模型，以及服务器提供的上下文窗口、输出上限、图片和思考支持信息，你也可以逐个设置。内置提供商也有同样的模型列表，可用于代理 Base URL、按模型覆盖设置或按 ID 添加模型。所有设置都写入 pi 的 `models.json`，pi CLI 也会提供这些模型。
- **外观与更新。** 在**设置 → 通用**中设置对话宽度（标准、宽、更宽或全宽）和文字大小，并在**设置 → 关于**中通过 SHA-256 校验直接在应用内更新打包版本。
- **会话自我管理。** 闲置的会话会在一段时间后卸载，打开时再从磁盘重新加载。
- **你的语言。** 界面提供 English、简体中文和日本語，默认跟随电脑的语言，也可以在**设置 → 通用**中选择。

## 快速开始

### 系统要求

- macOS（Apple Silicon 或 Intel），或 Windows x64
- 至少一个模型提供商。可在**设置 → 模型与登录**中连接，或使用 pi CLI（运行 `pi`，然后输入 `/login`）。
- 编程工具需要 shell 和项目自身的工具链。在 Windows 上，请安装 Git for Windows 以获得 Bash。

### 下载

从 [GitHub Releases](https://github.com/SkarnerV/Trivium/releases/latest) 下载最新版本。各版本的变化见[更新日志](CHANGELOG.zh-CN.md)。
在 macOS 上，选择 `arm64`（Apple Silicon）或 `x64`（Intel）的 DMG，并将 Trivium 拖到“应用程序”文件夹。
在 Windows 上，下载 ZIP，一次性解压整个压缩包，然后运行解压文件夹中的 `Trivium.exe`。
请将随附的文件放在一起。应用已包含其运行时。较早的自解压便携版 EXE 仍可在 v0.1.0 中获取，但启动较慢。
这些预览版本未签名；macOS 版本未经公证。如果 macOS 阻止首次启动，请在**系统设置 → 隐私与安全性**中允许 Trivium。

### 从源代码运行

从源代码构建需要 Node.js 22.19 或更高版本。

```bash
git clone https://github.com/SkarnerV/Trivium.git
cd Trivium
npm install --ignore-scripts
npm run setup:dev
node node_modules/electron/install.js
npm start
```

`npm install --ignore-scripts` 会跳过依赖的安装脚本；Electron 安装命令会下载固定版本的 Electron 运行时。

在 Windows 上，`npm start` 会在 `dist/runtime/` 下创建并缓存一个私有的 `Trivium.exe` 运行时，带有 Trivium 的可执行文件图标和产品名称。
它不会修改 `node_modules` 中的 Electron。请使用 `npm start` 而不是 `electron .`，以避免显示 Electron 默认的可执行文件和任务栏图标。
这个开发运行时未签名；它不是安装程序，也不是签名的发布版本。启动时，Trivium 会注册其开始菜单快捷方式，
并将旧的、属于 Trivium 的快捷方式和任务栏标识从默认的 Electron 品牌迁移过来。其他 Electron 应用的快捷方式不受影响。
重启前请关闭现有的 Trivium 窗口，以便旧的任务栏分组能够退出。

### 键盘快捷键

| 按键           | 操作                                   |
| -------------- | -------------------------------------- |
| `⌘N`           | 新会话                                 |
| `⌘K`           | 搜索会话                               |
| `⌘\`           | 折叠或展开侧边栏                       |
| `⌘⇧\`          | 打开或关闭分屏                         |
| `⌘,`           | 设置                                   |
| `Ctrl` `` ` `` | 打开终端，或从终端回到消息框           |
| `↵` / `⌥↵`     | 发送（运行进行中时排队）/ 引导当前运行 |
| `/`            | 命令及建议；`tab` 补全                 |
| `esc`          | 停止运行、忽略问题、关闭对话框         |

在 Windows 上，`⌘` 对应 `Ctrl`，`⌥` 对应 `Alt`。

## 工作原理

```mermaid
flowchart LR
  subgraph Window["Renderer (React)"]
    UI["Sidebar · Transcript · Composer<br/>Source Control · Files · Preview · Services · Terminal · Browser<br/>Memory · Settings"]
  end
  subgraph Main["Main process (Node)"]
    Host["Session host<br/>one AgentSession per open session"]
    Tracker["Run tracker<br/>events → steps"]
    Changes["Change tracker<br/>baselines → diffs"]
    Git["Git reader<br/>status · commits · history"]
    Dialogs["Dialog bridge"]
  end
  subgraph Pi["pi SDK"]
    Session["AgentSession"]
    Ext["Extensions · skills · prompts"]
    Models["Model runtime · logins"]
  end
  subgraph Agents["Other agents (a process each)"]
    Acp["Any agent that supports ACP"]
  end
  UI <-- "IPC (window.trivium)" --> Host
  Host --> Session
  Host <-- "ACP over stdio" --> Acp
  Session -- events --> Tracker --> UI
  Ext -- "tool_call (edit, write)" --> Changes --> UI
  Tracker -- "run ended" --> Git --> UI
  Ext -- "ui.select / confirm / input" --> Dialogs --> UI
  Session --> Models
```

- **pi 在进程内运行。** 主进程使用 pi SDK 创建 `AgentSession`，没有 CLI 子进程，也没有 RPC 封装。
- **其他 Agent 各有自己的进程。** 使用其他 Agent 的会话会启动该 Agent 的程序，并通过 ACP 与它通信。它的消息会转换成与 pi 会话相同的事件，因此对话、源代码管理和导出对两者一视同仁。
- **代码模式是一个 Agent 配置：** 一份工具白名单、一段追加到系统提示的内容，以及扩展和技能文件夹，在会话加载时生效。
- **你的数据留在 pi 存放它的地方。** 会话位于 `~/.pi/agent/sessions`，登录信息位于 `~/.pi/agent/auth.json`。Trivium 只在 `~/.trivium` 中添加自己的偏好设置，以及与其他 Agent 的对话。

| 路径                                          | 内容                                                                                         |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `~/.pi/agent/`                                | pi 的设置、登录信息、模型和会话，与 pi CLI 共用                                              |
| `~/.trivium/apps/code/extensions/`            | 仅在 Trivium 中加载的扩展                                                                    |
| `~/.trivium/apps/code/skills/`                | 仅在 Trivium 中加载的技能，可覆盖同名的 pi 技能                                              |
| `~/.trivium/settings.json`                    | 语言、文字大小、对话宽度、闲置卸载、通知、代码模式的模型、扩展和技能开关，以及你添加的 Agent |
| `~/.trivium/theme.json`                       | 浅色和黑色的所有颜色。保存文件后立即生效；旁边的 `theme.schema.json` 说明了每种颜色          |
| `~/.trivium/themes/`                          | 你保存的主题预设，每个一个文件                                                               |
| `~/.trivium/session-apps.json`                | 每个会话开始时所在的模式。已移除的研究和写作模式的会话仍留在磁盘上，但不再显示在 Trivium 中  |
| `~/.trivium/changes/`                         | Agent 更改之前的文件内容，直到你还原或提交；以及每个会话为其项目保存的快照，保留到会话被删除 |
| `~/.trivium/chats/`                           | 以“无项目”启动的会话的工作文件夹                                                             |
| `~/.trivium/sessions/`                        | 与其他 Agent 的对话，每个 Agent 一个文件夹。Agent 自己的记忆仍保存在它原来的位置             |
| `~/.trivium/handovers/`                       | 其他 Agent 只收到部分内容时的完整对话，删除会话时一并删除                                    |
| `~/.trivium/agents/`                          | 从 ACP Registry 下载的 Agent，以及上次读取的列表                                             |
| `~/.trivium/proxy.json`                       | 本地 API 代理配置、模型别名和 SHA-256 密钥摘要                                               |
| `~/.trivium/usage-cache.json`                 | 每个会话的用量合计，只有在其文件变化时才重新统计                                             |
| `~/.pi/agent/memory/`、`.pi/memory/MEMORY.md` | 由 `@pify/memory` 保存的全局记忆和项目记忆                                                   |

## 扩展

任何 [pi 扩展](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md)
都能在 Trivium 中使用。如果只想在 Trivium 中加载、不在 pi CLI 中加载，把它放进代码模式的文件夹：

```ts
// ~/.trivium/apps/code/extensions/release-check.ts
import type {ExtensionAPI} from '@earendil-works/pi-coding-agent';

export default function (pi: ExtensionAPI) {
  pi.registerCommand('release-check', {
    description: 'Check the project is ready to release',
    handler: async (_args, ctx) => {
      const ok = await ctx.ui.confirm(
        'Release check',
        'Run the tests and the linter?',
      );
      if (ok) ctx.ui.notify('Checking the release…');
    },
  });
}
```

来自 `ctx.ui` 的对话框会以卡片形式出现在对话中；`notify` 会显示一条提示。为 pi 本身安装的扩展
（位于 `~/.pi/agent` 或以 pi 包形式安装）也会在 Trivium 中加载，除非你在**设置 → 扩展**中将其关闭。

## 开发

```bash
npm run check   # type-check
npm start       # build and launch
npm run dev     # launch and rebuild on save
npm test        # run the test suite
npm run package -- --win --x64 --publish never # Windows ZIP
npm run package -- --mac --arm64 --publish never # macOS DMG (run on macOS)
```

打包产物会写入 `release/`。推送 `v0.1.0` 这样的版本标签会在 Windows 和两种 Mac 架构上运行发布工作流。
它会检查并启动每个打包好的应用，然后将 Windows ZIP 和两个 macOS DMG 一起发布到 GitHub Releases。
如果打包好的应用在运行器上 20 秒内没有就绪，Windows 的启动检查会失败。

`npm run dev` 会在渲染进程或 preload 代码变化时重新加载窗口（并重新打开所选会话），无需重新加载即可应用 `styles.css`，
并在主进程代码变化时重启应用。

开发 UI 不需要真实的提供商。`TRIVIUM_DEV_FAUX=1` 会加载一个脚本化的模型 `trivium-faux/scripted`，它会完整演示一次 bug 修复：
读取文件、运行命令、提问、编辑、编写测试并解释。提到“server”的提示则会在后台启动一个小型 Web 服务器，用于服务视图。
请将测试运行与真实数据隔离；`TRIVIUM_HOME` 也会保存这份副本的窗口状态，因此不会改变你自己的已打开会话或布局：

```bash
PI_CODING_AGENT_DIR=/tmp/pi-dev TRIVIUM_HOME=/tmp/trivium-dev TRIVIUM_DEV_FAUX=1 npm start
```

其他 Agent 的会话也有一个脚本化的 Agent：`dev/acp-agent.ts`。在**设置 → 智能体**中用命令
`node <Trivium 的路径>/dev/acp-agent.ts` 添加它。文件开头列出了它的参数，以及能让它提问、失败或崩溃的词。

本 README 中的截图都来自这个脚本化模型。`TRIVIUM_EVAL` 会在页面加载后运行一段脚本，`TRIVIUM_CAPTURE=shot.png` 会保存截图，截图就是这样拍的。

```
src/
  main/       Electron main process: session host, run and change tracking, settings, logins
  preload/    The window.trivium bridge
  renderer/   React UI
  shared/     Types shared across the IPC boundary, and the translations
dev/          The scripted development model
```

界面文字的翻译位于 `src/shared/locales/`，以英文原文为键。代码中用 `t("English text")` 显示文字；
`npm test` 会检查每段文字在各语言中都有翻译。

## 路线图

- [x] 代码模式，带实时步骤、引导、消息队列和上下文圆环
- [x] 对话内的扩展对话框和系统通知
- [x] 设置：登录、自定义端点、模型、扩展和技能
- [x] 记忆，并有记忆页面供查看
- [x] 显示 token、费用和回复速度的用量页面
- [x] 用于 MCP 服务器的连接器页面
- [x] 代码：源代码管理标签页（暂存、AI 起草提交信息、推送/拉取、冲突、提交图）、文件树、预览和服务
- [x] 用 git 快照跟踪通过 `bash` 做出的更改，并将长时间运行的命令转入服务
- [x] 编排工作模式，支持子 Agent 会话抽屉、独立窗口和托管工作树
- [x] 本地 OpenAI 和 Anthropic API 代理
- [x] 分屏视图；编辑、分叉和复制消息；无项目的聊天；归档、置顶的项目和会话
- [x] 回复和 Markdown 预览中的交互式 Mermaid 和 PlantUML 图表
- [x] 英文、简体中文和日文界面
- [x] 通过 Agent Client Protocol（ACP）在其他 Agent 上运行会话
- [ ] 按名称从 npm 安装扩展，以及 `@coresmos` 下的官方插件
- [ ] 深色主题
- [ ] macOS、Windows 和 Linux 的签名版本

## 参与贡献

Trivium 还处于早期预览阶段，欢迎提交 Issue 和 Pull Request。在进行较大的改动之前，
请先开一个 Issue，以便我们就方案达成一致。发送 Pull Request 前请运行 `npm run check`，
UI 改动请附上截图。脚本化模型让截图变得很容易。

## 许可证

[MIT](LICENSE) © SkarnerV。你为 Trivium 编写的插件和扩展可以按你的意愿选择许可证。

## 致谢

Trivium 构建于 Earendil Works 的 [pi](https://github.com/earendil-works/pi) 之上。名字来自 trivium（三艺），
即古典学问的三门基础学科：语法、逻辑和修辞。
