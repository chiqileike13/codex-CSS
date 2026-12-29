# CSS 项目规则

- 在 `D:\codex\CSS` 内创建和修改本项目的代码、文档和技能。Git 远程仓库是 [chiqileike13/codex-CSS](https://github.com/chiqileike13/codex-CSS.git)，自动同步分支为 `main`。
- 用 VS Code 打开本项目文件夹。后台任务约每 10 秒检查一次，自动提交和推送已保存的新增、修改及删除。关闭项目窗口时暂停。遇到推送错误时，任务约每 30 秒重试。
- 仓库公开。将凭据、真实环境变量和其他私密数据存放在项目目录之外。提交示例配置时使用占位值。
- 自动同步任务会遵守 `.gitignore`。将需要版本管理的项目文件放在未被忽略的路径。
- 如果 GitHub 拒绝推送，在 VS Code 的任务终端查看错误。先解决登录或分支冲突，保留本地和远程提交。

## 市场分析 HTML 与采集数据交接

- “商品信息采集SKILLS优化”与 CSS 市场网页共用 TK-Market 的 reports.json，按报告编号定位三站和总览。开始时运行 node market-handoff.cjs ensure，读取 manifest.json、schema.json、DATA_GUIDE.md、CHANGELOG.md。识别 poolVersion、revision 和 SHA-256，不能只看 URL、文件日期或编辑器 schemaVersion。
- 线上链接交接先在 TK 根目录运行 node market-online.cjs，核对线上包和独立云草稿。出现线上差异、编辑冲突或版本回退时先核对，不得直接覆盖。按站点和字符串商品 ID 增量合并，保留审核、强竞品、存储键、证据与缺测值。私有目录只放交付数据，临时测试放 Git 忽略目录。
- 采集端只改同名完整 JSON，网页端只改模板。完成后运行 node market-handoff.cjs ensure 和 check。一次只改一侧，双向冲突停止，原件与基线保存在私有 .handoff 目录。同步和采集授权、公开发布授权分开判断。不从交接动作推断恢复暂停的采集。落地网页请用 build/v17/PowerTools-HTML/build.cjs 构建，再核对 dist 的三组 HTML、JSON 和总览。明确需要更新发布源时，从 CSS 根目录执行 node market-handoff.cjs apply build/v17/PowerTools-HTML/dist。

## 续作核验
三站市场看板纯核对先执行 node market-handoff.cjs check，读取摘要；需要交接时仍遵循 ensure、线上核对及冲突规则。仅需已有采集计划时读对应私有目录 summary.json 与 exceptions.json，不跨项目启动采集。Blender 实景续作先从上一版工程与交付目录核查，使用 ~/.codex/skills/local-workflow-optimizer/scripts/precheck.py 的 zip 或 media 进行完整性检查，通过后复用基线，避免重跑未变化的重建阶段。

## 巴西保护壳与梯具自动交接

报告 1 和 3 沿用 catalog.json 编号及 TK-Market/source/ 同名 HTML、JSON。按报告编号、BR 和字符串商品 ID 区分。先运行 node market-handoff.cjs ensure --categories，核对该目录的 manifest.json、schema.json、DATA_GUIDE.md、CHANGELOG.md。线上链接在 TK 运行 node market-online.cjs --categories，校验云草稿和密文。V19 视图沿用 V3.19.0 数据及近 7 天、28 天、累计销量，不能按电动工具月销处理。保留原云端独立草稿、存储键、审核、渠道、财务和证据。采集只更新同名完整 JSON。CSS 使用 node build/case-ladder/build.cjs，授权更新发布源后才运行 node market-handoff.cjs apply build/case-ladder/dist --categories。执行 ensure 及 check 验证，双向冲突停止。同步、公开发布与恢复采集分别判断授权。
