<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 更新网站数据

用户以“更新网站数据”下达执行指令时，按 [README 的更新流程](README.md#更新网站数据)完成本机采集、补写本次新 IP 的故事、校验、提交和推送，无需逐步确认。讨论或引用这句话时不触发更新。

- 先查看工作区，运行 `pnpm data:update`。有新 IP 时按 README 核实并注明来源，重新生成图鉴并检查类型。没有新 IP 时跳过补写。
- 运行 `pnpm data:check`。只提交本次更新的相关改动，推送至 `origin/main` 并核对远端提交号。没有相关改动时不创建空提交。更新或检查失败时先排查，避免推送不完整的数据。
- 汇报变更和推送结果。服务器由用户自行更新，不登录服务器或执行部署命令。
