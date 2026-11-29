# AGENTS.md

本文件用于约束和指导参与本项目的 AI 代理与协作者。

## 文档约束

- **技术栈与背景**：优先参考 `README.md`。
- **移动端平台边界**：Android 客户端位于 `apps/mobile`，使用 Expo / React Native 实现；iOS 客户端位于 `apps/ios`，使用 Swift / SwiftUI 原生实现。
- **双语同步**：修改中文文档时必须同步更新对应的英文文档。修改根目录 README 时必须同步 `README.md`、`README.zh-CN.md`、`README.zh-TW.md`、`README.es.md`、`README.de.md`、`README.fr.md`、`README.ja.md`、`README.pl-PL.md`、`README.ru.md`。
  - **内部巡检细则例外**：`docs/agent-issue-patrol.zh-CN.md` 和 `docs/agent-pr-review.zh-CN.md` 仅维护中文版，不创建英文副本。

## 变更风险评估

- **面向所有用户修复**：用户要求解决问题时，必须把修复写进仓库的产品代码，让后续版本里的所有用户生效；不得只处理维护者本机的配置、进程或临时状态。
- **先评估后实现**：动手前说明功能价值、影响范围、最坏后果、回滚方案和未验证项；低价值但可能扰动成熟链路的需求，默认拒绝或提供低风险替代方案。
- **核心链路从严**：安装器、自动升级、数据存储、认证及迁移的机制或配置变化一律按高风险变更处理，必须验证真实的旧版本到新版本链路，不能只验证新版本自身。
- **禁止无依据保证**：未完成对应平台及跨版本验证时，必须明确标注风险，严禁声称“不影响现有用户”或“不影响自动升级”。

## Android 调测约束

- **USB 真机优先**：Android 功能调测必须使用通过 USB 连接的真实设备和 `adb`，不得启动或使用 QEMU、AVD 等 Android 模拟器；未连接可用真机时，明确标注真机验证未完成，不得以模拟器结果替代。

## PR 评审约束

- 评审 PR 时，一次性把发现的问题反馈清楚，避免零散反馈导致反复返工。

## GitHub 沟通语言

- 回复 Issue、PR 或提交 PR Review（含行内审查意见）时，使用对方正文或当前讨论的主要语言：英文用英文回复，中文用中文回复。
- 对方明确指定沟通语言时，遵循其要求；中英混合或无法判断时，默认使用英文。
- 不得因与仓库维护者的本地对话使用中文，就在英文 Issue 或 PR 中使用中文回复。
- **基于 Issue 的提交**：当前功能若基于某个 Issue 开发，提交并推送时必须关联这个 Issue。
- **PR 合并时的 CI 失败归属**：经核实已存在于 `main`、且非当前 PR 引入的 CI 失败，由仓库维护者负责修复，不得要求 PR 作者承担无关修复，也不得仅因此阻塞 PR 合并；合并前仍须完成与当前改动相关的必要验证。当前 PR 引入的失败由 PR 作者修复。
- **合并后同步本地**：代理把 PR 合并进 `main` 后，若本地就在 `main` 且工作区干净，必须 `git fetch` 并快进到 `origin/main`，再结束本次任务。工作区不干净或不能快进时停下来说明，禁止 reset、rebase 或覆盖本地改动。同步代码不包括执行数据库迁移。
  - **含迁移的本地 DEV 同步**：`git fetch` 后、快进前，用 `git diff --name-only --diff-filter=A HEAD..origin/main -- migrations/` 检查是否有新增 SQL 迁移。如果有且本仓库的本地 DEV 正在运行，先停止 Web 和 API，再快进本地 `main`。同步后使用 `bun run dev` 重启，由启动流程先应用本地 D1 迁移。确认 `/api/health` 报告预期迁移版本，并通过 Web 端口验证 `/api/v1/auth/session` 正常。启动或迁移失败时，明确报告本地 DEV 尚未恢复。

## GitHub Actions 与 Release 约束及流程

1. **Fork 工作流边界**：配置 GitHub Actions 时必须考虑大量用户会 Fork 仓库进行自部署；仅官方仓库需要的 Job 必须使用 `github.repository == 'tianma-if/edgeever'` 门禁，严禁在下游 Fork 中分配 Runner 或执行。
2. **版本号与基线**：正式 Release 使用 `v2.Y.Z`（非 Draft/Prerelease），**主版本号固定为 `2`**。发布须显式选择 `--bump patch` 或 `--bump minor`（脚本不自动选级），禁止使用 `--bump major` 或发布其他主版本。按 SemVer 选择次版本或补丁版本，**禁止因发版节奏把用户可感知的新能力或新平台压成 patch**。递增根目录 `package.json`；含移动端修改时同步 `apps/mobile/app.json` 的 `expo.version` 并递增 `android.versionCode`。上一个正式 Release 为审计基线。
3. **跨平台 Release 资产**：每个正式 Release 页面必须同时包含 macOS arm64 DMG、macOS x64 DMG、Windows x64 Preview 安装包、Linux x64 AppImage Preview 和 Android arm64 APK。Windows Preview 未使用 Authenticode 签名时必须同时提供经仓库外 Ed25519 私钥签名的更新清单；Linux Preview 必须包含 `latest-linux.yml` 更新元数据和独立 SHA-256 清单；两者均须在发布前通过独立下载与摘要审计。若本次未修改对应原生运行时代码、依赖、配置或构建工具，直接复用上一个正式 Release 中已验证的原始资产，保留原文件名与校验和，禁止仅为匹配新版本号而重命名。官方仓库正式 Release 中的 Android APK 必须使用固定的 Google Play 应用签名证书；本地上传证书签名的 APK 只能作为 Draft 临时资产，未经 Play 签名替换和发布前门禁核验不得公开。
4. **验证命令**：必须通过 `bun run typecheck`、`bun run typecheck:mobile` 和 `bun run build:web`。
5. **测试职责边界**：正式 Release 必须先在官方仓库及与下游一致的 Ubuntu 环境通过完整非 E2E 测试，严禁将上游自身的测试失败转嫁给下游 Fork 发现。只读部署 Fork 仅同步产品快照且不运行测试；只有显式保留定制改动的 Fork 才验证合并结果，失败时必须保持 `main` 与生产环境不变。
6. **原生资产构建与复用**：由 `scripts/plan-native-release.mjs` 决定重建或复用；桌面资产包含 `apps/web`。修改判定规则时同步更新测试。移动端重建使用 `bun run build:android:apk:local`，签名配置保存在仓库外。
7. **Draft 内准备资产**：通过带 `release_tag` 的 `workflow_dispatch` 在 Draft 中准备并验证资产；Android 重建时须在 Draft 阶段完成 Google Play 交付、用 Play 签名 APK 替换临时资产并通过独立签名门禁；`published` 事件只审计，禁止重新构建或上传，签名不符时恢复 Draft。
8. **桌面验证职责**：桌面 Release 工作流负责测试、包结构检查、签名与公证；代理不再重复下载 Draft 或执行本地首次启动验收，除非用户明确要求。
9. **发布后更新**：正式发布后，发布流程默认不得下载、覆盖安装或启动 `/Applications/EdgeEver.app`；已安装的 macOS、Windows 与 Linux 桌面端通过应用内自动更新机制获取新版，其中 Linux Preview 必须在 Draft 阶段通过真实 AppImage 跨版本更新门禁。仅在用户明确要求时使用 `--install-desktop` 执行原有安装验收，功能体验由用户在实际使用中验证。
10. **失败处理**：Release 阻塞工作流或资产审计失败时保持或恢复 Draft，修复后重跑；不得公开已知损坏的 Release。GHCR 镜像属于阻塞门禁；腾讯云 TCR 公共镜像由独立工作流在正式发布后异步同步和审计，其耗时或失败不得阻塞 GitHub Release 或将已发布版本恢复为 Draft。
11. **Release 说明结构**：使用中英文双语格式（正文禁止包含字面量 `\n`），只写用户可感知的变化、影响以及必要的升级或迁移提醒。类型检查、构建命令、签名、公证、资产复用等技术验证细节保留在 Actions 和关联 Issue 中，不写入公开 Release 正文。功能/修复关联对应 Issue 并标记 Label，发布后回链并关闭 Issue。正文结构：

```md
## 主要更新

- 面向用户说明本次变化及影响。

关联 Issue：#<issue-number>

## Key Changes

- User-facing summary of changes in English.

Related Issue: #<issue-number>
```

12. **外部贡献者署名**：维护者本人无需署名；外部贡献逐条注明账号与 PR，或集中致谢。正文名单不重复列名，保留 GitHub 原生 Contributors 头像区。参数用法见 `docs/release.zh-CN.md` / `docs/release.md`。

## 环境、部署与组件约束

- **AI 模型 API 优先客户端直连**：所有平台、所有功能的 AI 模型 API 请求优先由客户端直接调用模型服务；Web 端遇到浏览器网络或 CORS 限制时，允许通过 EdgeEver 后端兜底。桌面端及原生移动端保持直连；已有 HTTP 响应或开始接收流式结果后，不得因错误自动切换到后端重复调用。
- **Cloudflare 部署**：严格按 `docs/agent-deploy-cloudflare.md` 执行。
- **Cloudflare 默认部署入口**：保留 Fork + Workers Builds 及现有上游同步机制；未经明确要求，不改用会改变 Fork 同步方式的 Deploy to Cloudflare 模板入口。
- **跨运行时架构**：项目未来将正式支持 Docker 自托管；实现新功能时必须保持业务逻辑与 Cloudflare 解耦，并为其他运行时预留扩展边界。Cloudflare 与 Docker 必须共用同一套业务代码，仅允许保留薄且稳定、不包含业务判断的运行入口和基础设施驱动适配器。
- **数据库 Migration**：数据库或种子变化时，在 `migrations/` 下新增递增编号 SQL，禁止修改已执行的旧 Migration。
- **数据库读取预算**：备份、分页、同步和轮询必须评估整次操作的累计读取量，禁止逐页或逐次轮询重复全量扫描、计数。使用本地代表性数据验证读取量随页数与数据量的增长，并补充回归测试；不得用生产库全量扫描或压测来验证。额度耗尽必须明确诊断，不得只提示稍后重试。
- **发布与实例恢复**：Release 资产通过不代表线上实例可用。发现部署、迁移或额度失败时，必须核查本次涉及实例的实际服务端版本和健康状态，明确报告未部署或未恢复；不得把客户端升级或额度重置等同于服务端修复已生效。
- **本地启动**：默认 `bun run dev`（纯本地环境）。用户要求“启动/重启 Web 端”时，默认含 Web 与 API，必须使用 `bun run dev`；只有用户明确要求“纯前端”或明确指定 `dev:web` 时，才使用 `bun run dev:web`。指定远程实例用 `EDGE_EVER_INSTANCE=<实例名> bun run dev:remote`。
- **Demo 示例同步**：修改示例笔记后，在 `main` 分支干净状态下执行 `bun run demo:sync` 重置公开 Demo。
- **禁止重复造轮子**：严禁重复实现已有成熟方案；优先采用维护活跃、广泛验证的开源组件与依赖，并优先复用 `shadcn/ui`；复杂或重复模块封装为独立组件。
- UI和交互的原则是，产品始终表现得可靠、可预测、确定、被接住。
- **悬停提示**：所有悬停或聚焦提示严禁使用 HTML 原生 `title`；Web 端必须统一使用 shadcn/ui 的 Tooltip 组件，并确保键盘聚焦时同样可见。

## 品牌视觉规范 / Brand Identity

- **品牌色**：复用现有的 UI 黑灰配色，Logo 图形色 `#07130B`。
- 修改 Logo 后执行 `bun run prepare:brand:icons` 同步各平台资源。

## Codebase Map / 代码库速览

Quick orientation so agents don't need to re-survey the repo. Verify paths before relying on them; the rules above take precedence.

- **Code map first:** for codebase questions, query `graphify-out/` (`GRAPH_REPORT.md`, `graphify explain "X"`, `graphify path "A" "B"`) before broad grep/reads. Refresh after code changes with `graphify update .` (local, no LLM). It is git-ignored.

### What it is
EdgeEver: an Evernote-style notes app. One TypeScript business codebase serves the web/PWA client, an Electron desktop shell (macOS/Windows/Linux), an Expo Android client and a native SwiftUI iOS client. The backend runs on Cloudflare Workers (D1 + R2) or self-hosted via Docker/Bun.

### Stack (as of v2.27.x)
- Bun 1.3+ (`packageManager: bun@1.3.14`; workspaces `apps/*`, `packages/*`). Node 22+ is used by a few scripts (`verify:note-print`); CI also uses Node 24.
- TypeScript 6, React 19, Vite 8, Tailwind 4, shadcn/ui (Radix) in `apps/web/src/components/ui`, TanStack Query, Dexie (IndexedDB), TipTap 3.31 (ProseMirror) editor, i18next.
- API: Hono on Cloudflare Workers (`wrangler.toml`), D1 SQL migrations in `migrations/`.
- Desktop: Electron 44 + electron-builder (`apps/desktop/electron-builder.yml`), Rust sidecar in `crates/desktop-sidecar`.
- Lint: oxlint (`--deny-warnings`). Tests: `bun test` (`*.test.mjs` next to sources; `linkedom` for DOM), Playwright E2E in `tests/e2e`.

### Layout
- `apps/web/src` — main client. `components/WorkspaceApp.tsx` (workspace shell/state, ~4k lines), `NotebookPane.tsx` (left sidebar), `MemoListPane.tsx` (note list + context menu), `EditorPane.tsx` (editor, ~5k lines), `components/editor/*` (TipTap extensions, pickers, helpers), `lib/*` (repository, sync, export, prefs), `hooks/*`.
- `apps/desktop/src/main` — Electron main process (IPC, backups, ACP agents, clipboard, updates). Renderer is the web app (`dev:web` on 127.0.0.1:5173).
- `apps/api/src` — HTTP routes and services (`*-routes.ts`, `*-service.ts`).
- `apps/mobile` (Expo/Android), `apps/ios` (SwiftUI), `apps/extension` (web clipper), `apps/site` (marketing site).
- `packages/shared/src` — shared schemas (`schemas.ts`, zod), content types, i18n catalogs (`i18n/*.ts`, 9 locales), note-link helpers (`note-links.ts`), editor link extension (`editor-link.ts`), desktop RPC types.
- `packages/client` (API client), `packages/plugin-api`, `scripts/` (dev, release, deploy tooling), `docs/` (bilingual docs), `migrations/`.

### Commands
- Dev: `bun run dev` (local web + API + local D1), `bun run dev:web` (front end only), `bun run dev:desktop` (Vite + Electron), `EDGE_EVER_INSTANCE=<name> bun run dev:remote`.
- Checks: `bun run typecheck`, `bun run typecheck:mobile`, `bun run lint`, `bun run build:web`, `bun run test:bulk` (unit, skips E2E), `bun run test` (bulk + integration).
- Desktop package/DMG: `bun run build:desktop` (icons → `build:web` → Rust sidecar → `electron-builder` dist). Requires Rust/cargo; signing/notarization is configured outside the repo. Do not touch `/Applications` unless asked.
- Cloudflare deploy: follow `docs/agent-deploy-cloudflare.md` (`bun run deploy:doctor`, `bun run deploy`). Release flow: `docs/release.md`.

### Data, storage and sync
- Server truth: D1 tables (notebooks, memos, memo_contents, resources, revisions, audit) behind `apps/api`.
- Client: `apps/web/src/lib/repository.ts` is the single data API used by UI (`createRepository(localDataScope)`; scope = origin + user id). It reads/writes a Dexie mirror (`lib/local-db.ts`, `lib/local-mirror.ts`) and queues mutations (`lib/sync-queue.ts`; desktop: `lib/desktop-sync.ts`). Offline-created ids start with a local prefix (`isLocalMemoId`) and are remapped on first sync (`MEMO_ID_REMAPPED_EVENT` / `NOTEBOOK_ID_REMAPPED_EVENT` in `lib/sync-events.ts`).
- UI preferences live in `localStorage` (helpers in `lib/app-helpers.ts`, `hooks/useWorkspacePreferences.ts`) and are not synced. There is no synced per-user preference store; adding one needs a migration + API + sync-queue work (high risk per the rules above).

### Editor
- TipTap editor assembled in `EditorPane.tsx` (extensions list near `EdgeEverLink.configure`). Note body is TipTap JSON (`TiptapDoc`); Markdown source mode exists (`useEditorMarkdownMode.ts`).
- Slash menu: `components/editor/SlashCommandMenu.tsx`. Toolbar: `components/EditorToolbar.tsx`. Editor keyboard shortcuts: `lib/editor-shortcuts.ts`; app-level configurable shortcuts: `ShortcutSettings` in `lib/app-helpers.ts`.
- Print/PDF export: `lib/note-print.ts` (serializes the doc and posts it to `note-print.html`), `src/note-print.ts` (print page), `lib/note-print-pdf.ts`, `lib/note-print-appearance.ts`, `styles/note-print.css`. Resizable table columns: `components/editor/table-column-resizing.ts`.

### Note-to-note links
- Format: a normal link mark with `href="#memo=<id>"` and class `edgeever-note-link` (`createMemoLinkHref` / `parseMemoLinkHref` in `packages/shared/src/note-links.ts`). Survives save/sync as plain TipTap JSON; print CSS styles `a[href^="#memo="]`.
- Insert: toolbar link button / slash “note link” → `components/editor/EditorNoteLinkPicker.tsx`; inline pickers on `@` and `[[` → `components/editor/NoteLinkSuggestion.tsx`.
- Open: editor click handlers call `onOpenMemo` → `hooks/useMemoLinkNavigation.ts` (resolves via repository; deleted/missing targets show an error dialog).
- Copy note link: `lib/note-link-clipboard.ts` (rich HTML + Markdown fallback), offered in the note list context menu and the editor “More” menu.

### Text highlight
- Mark `highlight` from `@tiptap/extension-highlight`, wrapped as `EdgeEverHighlight` in `packages/shared/src/highlight.ts` and registered in `document-extensions.ts` (so editor, Markdown codec, share page and print all know it). `attrs.color` is a preset name (`yellow` default, `green`, `blue`, `pink`, `purple`, `orange`) or a validated custom CSS color; presets render as `<mark data-color>` and get theme colors from `apps/web/src/styles/highlight.css` (dark mode uses translucent tones); print/HTML export colors live in `note-print.css` / `note-html-export.css`.
- Markdown: yellow ⇄ `==text==`, other colors ⇄ `<mark data-color="green">text</mark>`, parsed by the mark's own tokenizer (works without a DOM, e.g. in the Worker). Evernote ENEX `--en-highlight` spans are mapped in `note-import/html.ts`.
- Toolbar split button: `components/editor/EditorHighlightControl.tsx` (last color in `localStorage`). The stock Mod-Shift-H shortcut is disabled on purpose. `highlight` is intentionally not in `NATIVE_EDITOR_MARK_TYPES`; native mobile editors keep it via the unsupported-mark fallback.

### Note header, lists and tables
- Note title is edited inline at the top of the note body (`data-note-inline-title` block in `EditorPane.tsx`, `MemoTitleInput`; Enter jumps into the body). The top bar shows a breadcrumb trail in the leading slot (`components/editor/NoteBreadcrumbs.tsx`: notebook ancestors > note; notebook segments open the notebook via `onOpenNotebook`). It uses container queries to drop ancestors, then the note name, when the bar is narrow.
- Bullets: `apps/web/src/styles/list-bullets.css` draws small markers per nesting level (disc, hollow circle, square, repeat) for editor, read-only, print and HTML export (imported by `globals.css`, `note-print.css`, `note-html-export.css`).
- List reordering: `components/editor/list-item-reorder.ts` — hover grip (4 dots) to drag a list/task item with its children, and Mod-Shift-ArrowUp/Down to move the current item. Dragover/drop are handled with document-level capture listeners during a grip drag (so the gutter outside `view.dom` counts and ProseMirror's generic drop, which cannot place a list item mid-line, never runs). Placement is by pointer height only (`pickListDropTarget`): nearest item line, top half = before, bottom half = after at that level, bottom half of a line with sub-items = first sub-item; the green line is drawn there (`moveListItemTo` applies it); the grip must never be hidden while pressed or dragging (Chrome cancels the drag if its source disappears). Hover is tracked on the whole document: the grip stays while the pointer is in the item's first-line row widened left over the bullet/gap/grip (`isInListItemHoverRow`, `LIST_GRIP_OFFSET_PX`), hides after 300 ms otherwise; grip hit area 20x24.
- Tables: header and body cells use body text size, header not bold, no gray fills (no header shading, zebra stripes or row hover) in the default look, print and HTML export; named color palettes/themes keep their colored headers. `components/editor/table-hover-insert.ts` shows "+" on row/column borders (adds row below / column right).

### Note list, note windows and phone layout
- Note order follows the chosen sort only; starred (`isPinned`) notes are not floated to the top. Kept consistent in the server query + keyset cursor (`apps/api/src/memo-list-service.ts`), the desktop sidecar (`crates/desktop-sidecar/src/memo.rs`), `lib/local-mirror.ts`, `lib/memo-list-cache.ts` and `sortMemos` (`app-helpers.ts`, `prioritizePinned` now defaults to false). The server part needs a deploy to apply on web/phone.
- Desktop: double-clicking a note card opens it in its own window (`MemoCard` `onOpenInNewWindow` → `handleOpenMemoInNewWindow` in `WorkspaceApp`).
- Phone web: tapping note text in the read view starts editing at the tapped spot (`isPlainNoteTextTap`; links/buttons/media/checkboxes excluded). With the standalone phone editor page (`mobile-edit.html`, `onRequestMobileNativeEdit`) the tap position is handed over via `writeStandaloneMobileEditorCaret`/`takeStandaloneMobileEditorCaret` in `lib/mobile-editor.ts`; the in-pane plain-text editor uses `estimateMarkdownOffset`.
- Phone-style editing (read view + Edit button + plain-text editor) only applies to small touch screens: `MOBILE_EDITOR_QUERY` = `(max-width: 639px) and (pointer: coarse)` in `editor/editor-pane-helpers.ts`. Narrow desktop windows edit directly.
- Known upstream iOS bug (not fixed here): `apps/ios/.../MemoEditView.swift` overlays a saved `memo:<id>` draft when opening Edit whenever it has text, and those drafts are never cleared after a successful sync, so a newer version saved elsewhere is replaced by the old phone draft. Desktop/web drafts are resolved against the memo revision (`resolveEditorDraftState`) and are not affected.

### Evernote import
- Use the in-app importer (Settings → import, Evernote ENEX). Path: `packages/shared/src/note-import/evernote.ts` (ENEX reader) → `note-import/html.ts` `convertImportHtml` (ENML → Markdown via Turndown) → `apps/web/src/lib/note-import/execute.ts`, which creates notes through the import API and then sends both `contentMarkdown` and client-parsed `contentJson` in the final update (so the deployed server's older codec cannot flatten rich content).
- ENML handling: Evernote's sibling nested lists are re-nested; rich tables (blocks or several lines in cells, spans, unequal column widths) use the HTML-table Markdown form from `packages/shared/src/markdown-table.ts` (`EdgeEverHtmlTableMarkdown`, parsed without a DOM; `markdown-block-start.ts` never splits inside `<table>`); underline `++`, strikethrough `~~`, highlights (`--en-highlight`), `evernote:///` links become plain text. An `en-media` whose resource is missing from the export is a preflight warning (not an error) and imports as an italic "Missing Evernote attachment (TYPE)" line.
- `scripts/evernote-import-dry-run.mjs <folder>` converts every note in a folder of .enex files and reports tables/checklists/images/highlights kept and any raw HTML left; it writes nothing. `scripts/import-evernote-enex-via-mcp.mjs` is the older MCP path (plain Turndown, Markdown only) and flattens tables; don't use it for rich notes.

### Grammarly opt-out
- Grammarly (extension or Grammarly Desktop) draws a floating button that overlaps EdgeEver's selection popup. `GRAMMARLY_OPT_OUT_ATTRIBUTES` in `apps/web/src/lib/grammarly-opt-out.ts` (`data-gramm`, `data-gramm_editor`, `data-enable-grammarly` = `false`) is applied to the TipTap editor (`editorProps.attributes` in `EditorPane.tsx`), the CodeMirror Markdown editor (`EditorView.contentAttributes`), the mobile plain-text textarea, `MemoTitleInput.tsx` and the note-list search inputs. Remove the spreads to let Grammarly back in.

### Sidebar Shortcuts and Recent notes
- Note entries in Shortcuts are the starred notes (`isPinned`, synced; the star in the note list/editor). Notebook and tag entries plus the display order are device-local (`localStorage` per account scope) in `lib/sidebar-shortcuts.ts`; `mergeSidebarShortcuts` combines them. Removing a note from Shortcuts unstars it.
- Recent notes: last opened notes (5 shown, 10 kept), device-local, recorded in `WorkspaceApp` when a note opens; a note that fails to open (deleted) is dropped.
- `WorkspaceApp` provides both through `SidebarShortcutsContext` (also `setMemoPinned`). Ids follow offline→server remaps; tag shortcuts follow renames/deletes.
- UI: `components/SidebarShortcutsSection.tsx`, rendered in `NotebookPane` between “All notes” and “Notebooks” (drag to reorder, right-click/× to remove). `SidebarShortcutsRailMenu` shows both lists as a menu when the sidebar is collapsed to its icon rail. Notebook/tag add/remove: `NotebookTreeItem.tsx` menus and `TagsPane.tsx`.

### Desktop build gotchas
- Personal desktop build: `CSC_IDENTITY_AUTO_DISCOVERY=false bun run build:desktop:custom` (DMG in `release/desktop/`), then reinstall. It is `build:desktop` plus `-c.extraMetadata.edgeeverAutoUpdate=false`, which turns the in-app updater off so the official release never replaces the custom build. Official `build:desktop` builds keep auto-update (`readPackagedAutoUpdateSetting` / `isDesktopAutoUpdateEnabled` in `apps/desktop/src/main/desktop-update-policy.mjs`, checked by `configureAutoUpdater()` in `index.mjs`). electron-updater's macOS download cache is `~/Library/Caches/@edgeeverdesktop-updater` (Squirrel staging: `~/Library/Caches/org.edgeever.desktop.ShipIt`).
- `bun run dev:desktop` and the installed app share the same user-data dir; don't run both at once.

### Conventions and gotchas
- All UI strings go through i18n; add keys to all 9 catalogs in `packages/shared/src/i18n/` in the same position (`catalog.test.mjs` compares key order).
- Hover hints must use shadcn `Tooltip` (no native `title`), keyboard-focus visible.
- `WorkspaceApp.tsx` and `EditorPane.tsx` are very large; prefer new focused modules/components and thin wiring.
- zsh globbing: quote `--include='*.ts'` in grep commands.
