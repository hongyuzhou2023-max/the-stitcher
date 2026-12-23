# 拼图圣手开发与发布

- 保持单文件离线可用，图片处理留在用户本机。界面变更同步检查中英文、桌面三栏和手机底部抽屉。
- 修改前核对 `origin/main`，设计室可能已经单独更新 `ui.json`。先同步线上设置，保留用户已发布的样式。避免将落后的本地配置覆盖到主站。
- 设计室只在修改其源文件时使用 `node scripts/build-studio.mjs` 生成封装页。私人入口、访问密钥、授权信息及 `.local-studio/` 保持在版本控制外，不打印或提交。后续可用本地密钥与 `--recover` 恢复已封装的编辑器。
- 使用 `npm run build:check`、`npm run lint`、`npm test` 验证更新，运行 `npm run build` 重新生成根目录的 `index.html`。在 `project_state.md` 记录开发进度。
- 默认在每次应用更新完成并验证后直接提交本次改动和发布文件，推送到本项目的 `origin/main`。GitHub Pages 从该分支根目录发布。核对 [线上版本](https://hongyuzhou2023-max.github.io/the-stitcher/) 后报告结果。用户另有要求时按当次指示执行。
