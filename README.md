# Agent Tavern Next

以 oh-my-pi / 可插拔 Agent Runtime 为核心“大脑”、Node.js Gateway 为业务运行时、React/HTML 为前端的新一代 Agent 酒馆。

当前版本已经跑通 SillyTavern 角色卡、预设、世界书、正则、聊天历史、MVU 变量、长期记忆、迁移 dry-run、事件流和 Context Inspector 的主链路。

## 功能概览

- **SillyTavern 兼容**：解析旧 AIRP/SillyTavern 角色卡、预设、世界书、正则，并保留扩展字段。
- **Prompt Pipeline**：按角色卡、预设、世界书、历史、变量宏组装 prompt，并在前端显示 block / token / warning。
- **Agent Runtime**：默认 fake runtime 可本地开发；支持 RPC adapter；支持 oh-my-pi SDK adapter 与可选 retain/recall memory 合约。
- **RP UI**：左侧角色卡 + 按角色过滤聊天历史，中间聊天，右侧 Context Inspector。
- **会话控制**：发送、流式输出、重生成、回滚一轮、继续。
- **变量与记忆**：`data/variables` 保存 MVU 变量，`data/memory/{sessionId}` 保存长期 RP 记忆文件。
- **资产检查**：查看当前角色世界书资产、正则应用 trace、正则 render 阶段预览。
- **资产 CRUD 后端**：角色卡、预设、世界书、正则可保存到新 `data/` 目录；本地资产优先，legacy AIRP 资产兜底。
- **安全策略**：RP 默认 deny-by-default 工具 allowlist，Gateway 自有文件写入限制在 `data/`。
- **迁移工具**：支持从旧 AIRP 项目 dry-run 盘点并生成 Markdown/JSON 报告，显式 `--write` 才复制资产。

## 项目结构

```text
agent-tavern-next/
  apps/
    gateway/          # Fastify API + WebSocket + session/event/memory/variables
    web/              # React/Vite 前端
  packages/
    shared/           # 共享类型和事件
    st-compat/        # SillyTavern/AIRP 兼容解析
    prompt-engine/    # Prompt assembler + macro resolver
    agent-runtime/    # fake/RPC/oh-my-pi runtime adapters
  scripts/
    migrate-airp.ts   # AIRP 迁移 dry-run/write 工具
  data/
    characters/
    presets/
    worldbooks/
    regex/
    sessions/
    chats/
    events/
    variables/
    memory/
    assets/
  docs/
    api/
    migration/
    architecture/
```

## 安装与启动

### 环境要求

- Node.js 20 LTS 或更高版本
- pnpm 9 或更高版本（推荐通过 Corepack 启用：`corepack enable`）
- Windows PowerShell 5.1+ 或 PowerShell 7+

首次启动前安装依赖：

```powershell
cd D:\codebaby\omp\agent-tavern-next
pnpm install
pnpm dev
```

Windows 也可以直接运行仓库根目录的 `start-dev.ps1`。脚本会自动切换到项目目录，缺少 `node_modules` 时安装依赖，并启动 Gateway 和 Web：

```powershell
.\start-dev.ps1
```

脚本参数：

- `-Runtime fake|rpc|oh-my-pi`：选择 runtime，默认 `fake`。
- `-Install`：强制重新执行 `pnpm install`。

例如启动 RPC runtime：

```powershell
.\start-dev.ps1 -Runtime rpc
```

如果 PowerShell 阻止本地脚本执行，可仅对当前窗口放开策略后重试：

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\start-dev.ps1
```

在启动窗口按 `Ctrl+C` 可同时停止开发服务。

可选：复制 `.env.example` 为 `.env`，或在 PowerShell 中设置同名环境变量覆盖端口、runtime、旧 AIRP 路径和角色卡导入体积限制。

默认端口：

- Gateway: `http://127.0.0.1:8787`
- Web: `http://127.0.0.1:5173`，如果端口被占用，Vite 会自动使用下一个可用端口并在终端输出实际 URL。

健康检查：

```powershell
Invoke-RestMethod http://127.0.0.1:8787/api/health
```

## Runtime 模式

默认使用 fake runtime，适合不安装 oh-my-pi 时开发 UI 和兼容链路。

```powershell
$env:AGENT_TAVERN_RUNTIME='fake'
pnpm dev
```

RPC 模式：

```powershell
$env:AGENT_TAVERN_RUNTIME='rpc'
$env:OH_MY_PI_RPC_ENDPOINT='http://127.0.0.1:9000/jsonrpc'
pnpm dev
```

oh-my-pi SDK 模式：

```powershell
pnpm add @oh-my-pi/pi-coding-agent --filter @agent-tavern/agent-runtime
$env:AGENT_TAVERN_RUNTIME='oh-my-pi'
pnpm dev
```

如果 SDK 暂未安装，保持 `fake` 或 `rpc` 模式即可继续开发。

## 记忆分工

Tavern Memory 默认负责 RP 剧情、变量、关系、事件和目标，全部写在本地 `data/memory/{sessionId}`。oh-my-pi memory 默认关闭，避免把敏感 RP 状态写入跨项目 Agent 记忆。

需要接入 oh-my-pi memory 时，在 Settings 或 API 中开启：

- `ohMyPiMemoryEnabled`: 允许运行时 recall，并把召回内容注入 prompt reference block。
- `allowRpMemoryToOhMyPi`: 允许把压缩后的 RP 回合摘要 retain 到运行时记忆。
- `retainUserPreferencesToOhMyPi`: 允许把用户偏好类指令 retain 到运行时记忆。

RPC runtime 会调用 `memory.retain` / `memory.recall`；SDK runtime 会在 SDK session 暴露 `retainMemory` / `recallMemory` 或 `retain` / `recall` 时调用。

## 迁移旧 AIRP 资产

默认 dry-run，只生成报告，不写入 `data/`：

```powershell
pnpm migrate:airp
# 等价别名：
pnpm migrate:dry-run
```

指定旧项目路径：

```powershell
pnpm migrate:airp -- --legacy=D:\codebaby\Opencode--AIRP-SillyTavern
```

确认报告无误后复制/规范化资产：

```powershell
pnpm migrate:airp -- --write
# 等价别名：
pnpm migrate
```

报告输出：

- `docs/migration/airp-migration-report.md`
- `docs/migration/airp-migration-report.json`

当前 dry-run 已验证旧 AIRP 项目可解析：

- 角色卡：6
- 预设：66
- 世界书：13
- 正则 profile：18
- 变量：6
- 资产：4
- 错误：0

## 常用 API

```text
GET  /api/health
GET  /api/security
GET  /api/characters
GET  /api/characters/:id
PUT  /api/characters/:id
POST /api/characters/import
GET  /api/presets
GET  /api/presets/:id
PUT  /api/presets/:id
PATCH /api/presets/:id/entries/:entryId
GET  /api/worldbooks
GET  /api/worldbooks/:id
PUT  /api/worldbooks/:id
PATCH /api/worldbooks/:id/entries/:uid
GET  /api/regex
GET  /api/regex/:id
PUT  /api/regex/:id
PATCH /api/regex/:id/rules/:ruleId
POST /api/regex/:id/preview
POST /api/sessions
GET  /api/sessions
GET  /api/sessions/:id
POST /api/sessions/:id/messages
POST /api/sessions/:id/reroll
POST /api/sessions/:id/rollback
POST /api/sessions/:id/continue
GET  /api/sessions/:id/context
GET  /api/sessions/:id/events
GET  /api/sessions/:id/worldbooks
GET  /api/sessions/:id/variables
PUT  /api/sessions/:id/variables
GET  /api/sessions/:id/memory/:file
PUT  /api/sessions/:id/memory/:file
```

## 前端使用

1. 打开 `http://127.0.0.1:5173`。
2. 切换到 **RP** 模式。
3. 左侧选择角色卡；聊天历史会自动按角色过滤。
4. 点击 **导入角色卡 JSON / PNG** 可导入 SillyTavern JSON 或带 `chara` 元数据的 PNG，导入后写入 `data/characters/{id}.json`。
5. 选择预设和正则 profile；预设条目开关和采样参数会在下一轮 prompt 生效。
6. 在 Worldbook 面板编辑关键词/内容，使用 preview 检查当前输入会触发哪些 lore。
7. 在 Regex 面板编辑规则并运行 preview；危险 HTML/JS 替换会被标记并在 pipeline 中跳过。
8. 发送消息，右侧可查看：
   - compiled prompt blocks
   - token 估算
   - worldbook activated
   - worldbook assets
   - regex trace / preview
   - MVU variables
   - memory files, including project/story plan plus extracted relations, events, and goals
   - raw events

## 验证命令

```powershell
pnpm test
pnpm typecheck
pnpm build
pnpm migrate:airp
```

## 排错

- **Gateway 端口占用**：修改 `AGENT_TAVERN_PORT`，默认 `8787`。
- **Web 无法连接 API**：确认 `pnpm dev` 同时启动 gateway 和 web；如果 `5173` 被占用，查看 Vite 输出的实际 `Local` URL。
- **旧 AIRP 路径不对**：设置 `AIRP_LEGACY_ROOT` 或使用 `pnpm migrate:airp -- --legacy=...`。
- **RPC runtime 报错**：确认 `AGENT_TAVERN_RUNTIME=rpc` 时设置了 `OH_MY_PI_RPC_ENDPOINT`。
- **oh-my-pi SDK 未安装**：先用 fake/RPC 模式，或给 `@agent-tavern/agent-runtime` 安装 `@oh-my-pi/pi-coding-agent`。
- **记忆策略**：`GET/PUT /api/settings/memory-policy` 管理 Tavern Memory 与 oh-my-pi Memory 分工；默认只写本地 Tavern Memory，不把敏感 RP 剧情写入 oh-my-pi 长期记忆。
- **变量 JSON 保存失败**：Variables Inspector 只接受 JSON object，不接受数组或普通字符串。
- **路径安全报错**：Gateway 写入只允许安全文件名段，并限制在 `data/` 内。
- **角色卡导入过大**：调整 `AGENT_TAVERN_MAX_CHARACTER_IMPORT_BYTES`，默认限制为 8 MiB。
- **事件日志脱敏**：工具 payload 中的 token、API key、cookie、password、secret 等字段会在持久化和推送前替换为 `[redacted]`；剧情正文、流式 delta 和 assistant content 保留。
- **本地资产没有生效**：确认资产 JSON 写入 `data/characters`、`data/presets`、`data/worldbooks` 或 `data/regex`；同 ID 本地资产会覆盖 legacy 扫描结果。

## 当前交付状态

已完成核心 MVP、可插拔 runtime、资产 CRUD、记忆注入/自动更新、oh-my-pi memory 预留接口、迁移工具和稳定化能力；真实生产部署时仍建议按具体 oh-my-pi SDK 版本做一次端到端联调。

完整里程碑完成情况和验证证据见 `docs/delivery-status.md`。
