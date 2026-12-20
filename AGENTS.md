# WavCalandar Agent 协作规范

## Git 仓库信息
- 远程仓库：`git@github.com:alili/WavCalandar.git`（https://github.com/alili/WavCalandar）
- 默认分支：`main`

## 迭代提交规范
- **每次迭代必须提交**：每完成一个独立的开发迭代（包括功能实现、Bug 修复、重构、配置或文档变更），在完成检查/验证后，均须执行 `git commit` 提交变更并 `git push` 推送到远端 `origin/main`。
- **提交粒度**：保持每次提交职责单一、内容完整，不要将多个无关迭代混在一次提交中。
- **提交信息**：使用清晰的提交说明（推荐 Conventional Commits 风格，如 `feat:`、`fix:`、`docs:`、`refactor:`、`chore:`）。
- **提交前检查**：执行 `git status` 与 `git diff` 确认变更范围，避免提交临时文件、构建产物或密钥等敏感信息。
