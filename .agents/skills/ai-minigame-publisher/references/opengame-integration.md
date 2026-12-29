# 配合 OpenGame 使用：3 分钟造 3D/H5 小游戏 + 一键多端发布实战指南

[OpenGame](https://github.com/nexu-io/opengame)（`nexu-io/opengame`）负责**上游极速造游 / 改皮 / 美术与音频生成**，`ai-minigame-publisher` 负责**下游体检、合规打包、官方 CLI 直发与多端发行**。两者组合后，形成完整的「造游戏 → 换皮 → 一键上架国内+出海平台」闭环。

---

## 一、分工与互补

| 阶段 | 工具 | 核心职责 |
| :--- | :--- | :--- |
| **上游创作** | **OpenGame** (`nexu-io/opengame`) | 3D/2D 高完成度模板库（如 `skyline-courier`、`tidebreaker`）、自然语言换皮/改规则、内置程序化纹理与 WebAudio 音效、`DESIGN.md` / `game.json` / `cover.webp` 规范目录 |
| **下游发行** | **ai-minigame-publisher** | 自动识别 OpenGame 工程结构、读取 `game.json` 与 `DESIGN.md` 推导标题简介、告警 `cover.webp` 格式与外链风险、一键执行 `--preset opengame-combo` 打包/上传/打开 `launchpad.html` |

---

## 二、5 步端到端实战流程

### 第 1 步：用 OpenGame 选模板并完成 3 分钟改皮

按 OpenGame 官方流程克隆或通过 OpenGame Skill 从模板创建你的游戏目录（以 `templates/games/skyline-courier` 为例），典型导出目录结构为：

```text
my-skyline-game/
├── index.html          # 游戏入口
├── game.json           # OpenGame 元数据（标题、简介、配置）
├── DESIGN.md           # 设计文档（# 标题 + 核心玩法摘要）
├── cover.webp          # 默认 WebP 封面
├── sdk.js              # 可选平台/广告 SDK 胶水层
└── assets/ heroes/ skins/ themes/
```

### 第 2 步：零配置自动体检（自动识别 OpenGame 工程）

把目录交给 `ai-minigame-publisher`：

```bash
node ~/.agents/skills/ai-minigame-publisher/scripts/publish.mjs inspect ./my-skyline-game --json
```

`publish.mjs` 会自动完成：
1. 识别 `isOpenGame: true`（基于 `DESIGN.md` + `game.json` + `cover.webp` / `sdk.js` / `heroes|skins|themes`）。
2. 自动从 `game.json` → `DESIGN.md` → `<title>` 依次推导 `inferredTitle` 与 `inferredSummary`，无需手写 `publish.config.json`。
3. 扫描外链、总包体大小、`index.html` 体积（检查 Bilibili Toy 1 MB 上限），以及 `.webp` 资源数量。

### 第 3 步：处理各平台关键差异（30 秒检查清单）

| 目标平台 | 关键注意事项 |
| :--- | :--- |
| **Bilibili Toy** (`bilibili-toy`) | 入口 `index.html` 解压后须 `<= 1 MB`；封面建议将 `cover.webp` 另存为 `cover.png`。 |
| **TapTap Play** (`taptap-play`) | 首次发布可用 `create-taptap-draft` 创建草稿拿 `appId`，封面建议 `cover.png` / `cover.jpg`。 |
| **抖音小站** (`douyin-xiaozhan`) | 需按随 CLI 安装的 `douyin-interact-bridge-skill` 适配 Feed/详情拆页、安全区与双 DPR 无头自检；封面必须用 PNG/JPG。 |
| **YouTube Playables** (`youtube-playables`) | 必须完全离线化（不能依赖外部 CDN），并在正式提审前接入 `ytgame` / `firstFrameReady`。 |
| **itch.io** (`itch-io`) | 安装官方 `butler` CLI 并填写 `platforms.itch-io.target`（如 `yourname/skyline-remix:html5`）即可直推；不装 CLI 也能直接用生成的 HTML5 ZIP 网页上传。 |
| **CrazyGames** (`crazygames`) | Basic Launch 可直接上传标准 ZIP；要开广告分成可在 `sdk.js` 中接入 CrazyGames SDK v3。 |

> **小技巧（WebP 转 PNG 封面）**：如果 `inspect` 提示 `检测到 OpenGame 默认封面 cover.webp`，可用任意图片工具或一行命令转出 `cover.png`（例如 `ffmpeg -i cover.webp cover.png` 或 ImageMagick `magick cover.webp cover.png`），放入项目根目录即可自动被所有国内平台识别。

### 第 4 步：检查环境 & 一键跑通 `opengame-combo` 黄金 6 平台预设

```bash
# 1) 查看 6 大平台 CLI 与登录状态
node ~/.agents/skills/ai-minigame-publisher/scripts/publish.mjs doctor --preset opengame-combo --auth

# 2) 自动补装缺失的官方 CLI（Bilibili Toy / TapTap / 抖音小站）
node ~/.agents/skills/ai-minigame-publisher/scripts/publish.mjs setup --preset opengame-combo --yes

# 3) 一键打包 + 上传预览/草稿 + 打开可视化 Launchpad（绝不静默送审）
node ~/.agents/skills/ai-minigame-publisher/scripts/publish.mjs run ./my-skyline-game --preset opengame-combo --execute --open
```

执行完成后，你会得到：
- **Bilibili Toy**：自动生成可扫码预览的在线试玩链接；
- **TapTap Play**：自动上传 H5 ZIP（若未填 `appId`，保留合规 ZIP 并附清单）；
- **抖音小站**：自动 `check` → `pack` → `upload` 上传草稿（需已完成抖音小站容器适配）；
- **YouTube Playables / CrazyGames / itch.io**：各生成一个干净离线 ZIP + `UPLOAD_CHECKLIST.md`，全部汇总在自动弹出的 `launchpad.html` 一键发布台里。

### 第 5 步：人工确认后正式提审 / 推送

核对各平台预览无误后，用一次命令完成所有 CLI 平台的正式提审与 `butler push`：

```bash
node ~/.agents/skills/ai-minigame-publisher/scripts/publish.mjs run ./my-skyline-game --preset opengame-combo --execute --confirm-submit
```

或者直接对你的 AI Agent 说一句：

```text
这个小游戏是用 OpenGame 做的，帮我用 ai-minigame-publisher 的 opengame-combo 预设检查一下环境、打包并上传预览，打开 launchpad.html 给我核对，确认后再送审。
```
