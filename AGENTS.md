# 拼图圣手开发与发布

- 保持单文件离线可用，图片处理留在用户本机。界面变更同步检查中英文、桌面三栏和手机底部抽屉。
- 修改前核对 `origin/main`，设计室可能已经更新 `ui.json`、`index.html` 和 `releases.json`。先同步线上设置，保留用户已发布的样式。避免将落后的本地配置覆盖到主站。
- 修改设计室源码、内嵌字库、`scripts/release-notes.mjs` 或 `scripts/release-core.mjs` 后使用 `node scripts/build-studio.mjs` 生成封装页。私人入口、访问密钥、授权信息及 `.local-studio/` 保持在版本控制外，不打印或提交。后续可用本地密钥与 `--recover` 恢复已封装的编辑器。
- 使用 `npm run build:check`、`npm run lint`、`npm test` 验证更新，在 `project_state.md` 记录开发进度。测试打包使用 `npm run build`。每次正式功能发布执行 `npm run release -- "本次更新的中文说明" --note-en "English release notes"`，若同时发布 `ui.json`，附上 `--ui-note "中文界面说明" --ui-note-en "English interface notes"`，再运行 `npm run release:check` 核对版本文件。将生成的 `index.html` 与 `releases.json` 一起提交。版本以登记表为准，保留既有记录，正式站上线后逐一核对这两份文件、`studio/index.html` 和 `ui.json`。
- 若最近的功能记录含 `from`，说明用户恢复过旧程序。先核对恢复前后的源代码差异，确保本次更新从用户选定的程序版本出发。设计室的功能恢复只替换独立运行的 `index.html`，源码保留在 Git。界面设置发布和恢复由设计室自动登记。
- 默认在每次应用更新完成并验证后直接提交本次改动和发布文件，推送到本项目的 `origin/main`。GitHub Pages 从该分支根目录发布。核对 [线上版本](https://hongyuzhou2023-max.github.io/the-stitcher/) 后报告结果。用户另有要求时按当次指示执行。
