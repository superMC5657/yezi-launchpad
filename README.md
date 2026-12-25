# yezi-launchpad

YeZi「开源广场（Launchpad）」的数据仓：采用与 `yezi-catalog` 一致的**「单应用真源拆分 + Issue 自动建 PR + 维护者手动合并 + 合入后自动编译」**架构。客户端从 `raw.githubusercontent.com` 拉取编译后的 `launchpad.json`（失败时可经加速镜像重试一次），不依赖任何自建服务，也不做任何行为埋点。

清单与 `yezi-catalog` 的 `catalog.json` 相互独立：广场里的作品不会自动进入精选目录，客户端也不会把它们写进目录表。

## 准入门槛

社区自助投稿（免费上架与开源置顶）需满足以下条件：

- 公开仓库，托管在 GitHub、Codeberg、Gitea 或 GitLab，非归档、非 Fork；
- 协议须命中与 `yezi-catalog` 同步的[开源协议白名单](./scripts/lib/license.mjs)，覆盖 154 个协议标识和 3 个无 SPDX 标识的 OSI 协议全名，另支持 `CC0-1.0`。识别到 No-Claude 特殊协议（如 `MITNC-1.0`）时，机器人会生成 PR 交由维护者核对。协议缺失、闭源或声明有歧义时，机器人在 Issue 中回复并暂停上架。
- 最新 Release 至少带一个可安装的构建资产。

体检会核对托管源的协议标识及根目录下的 `LICENSE`、`LICENCE`、`COPYING` 和 `LICENSE-NO-CLAUDE` 等附加文件，文件名不区分大小写。机器人会合并检查各文件，基础授权与排除条款可以分开存放。正文与声明明确冲突、闭源、禁止再分发或仅供试用的项目会停在 Issue 阶段。

自动恢复要求托管源明确标识一种普通协议，且所有授权文件均能与该许可的标准正文或独立 SPDX 声明核对一致。标准正文比对允许大小写、排版和常见版权署名差异。缺少上游标识时，独立的受支持 SPDX 声明可以补全协议并进入 PR 审核。示例和隐藏注释不能单独证明普通授权。非标准附文、未能核实的目录或多协议需要人工复核。

顶部置顶推荐（Spotlight）最多 4 个坑位，支持开源新品赞助，也接受经维护者人工审核的开发者向商业赞助与广告（由维护者单独对接，明确标注状态标签，不写入精选目录、不参与推荐权重，客户端零埋点）。开源项目置顶到期后自动撤回「最新上架」流。

## 目录

| 路径 | 作用 |
| --- | --- |
| `launches/<...>.json` | 单应用真源（GitHub 为 `launches/<owner>/<repo>.json`，多条 PR 互不冲突） |
| `launchpad.json` | 编译后的客户端消费清单，只由 `publish.yml` 生成，请勿手改 |
| `state/stars-history.json` | 星数快照，只在星数变化时写入，用于计算 `stars_7d_delta` |
| `schema/launchpad.schema.json` | JSON Schema（Draft 2020-12） |
| `scripts/issue-to-pr.mjs` | 解析上架 / 下架 Issue，体检仓库，改写 `launches/`，生成 PR 标题、正文与 Issue 回复 |
| `scripts/verify-submission.mjs` | 投稿表单解析与仓库体检（公开、非归档、非 Fork、受支持协议、Release 安装包） |
| `scripts/build-launchpad.mjs` | 校验 `launches/`、为新条目创建 Discussion、编译 `launchpad.json` |
| `scripts/validate-launchpad.mjs` | 产物结构与跨字段不变量校验 |
| `scripts/discussion-label.mjs` | 讨论帖 `launchpad-delist` 标签 ↔ 条目 `delisted` 双向同步 |
| `scripts/refresh-pulse-and-pins.mjs` | 每日刷新星数与讨论热度，并清理到期置顶 |
| `scripts/lib/` | `license.mjs`（协议判定）、`shared.mjs`（分类 / 平台 / 表单解析）、`forge-repo.mjs`（仓库、Release 与协议文件）、`forge-fetch.mjs` 和 `github.mjs`（请求）、`discussions.mjs`（讨论帖） |
| `scripts/bootstrap-repo.sh` | 创建两个模板标签，打印需手动开启的仓库设置 |

## 流程：Issue → PR → 维护者手动 merge

作者的上架、更新都走这条路，机器人从不合并 PR（作者自助下架 / 恢复、维护者讨论帖标签见下文「上下架」）：

```
作者提 Issue ──► issue-to-pr.yml ──► PR（launchpad/issue-<N>，正文 Closes #N）
                    │                       │
                    └ 体检失败等：只在 Issue 回复     ├ 维护者 merge ──► publish.yml 绑定讨论帖、编译 launchpad.json
                                                └ 维护者关闭 PR ──► 驳回
```

| 工作流 | 触发 | 做什么 |
| --- | --- | --- |
| `issue-to-pr.yml` | 带模板标签的 Issue 打开 / 编辑 / 重开 | 跑 `issue-to-pr.mjs`，推送分支、建或更新 PR，在 Issue 下维护一条回复 |
| `publish.yml` | `launches/**` 推到 `main`；每日 UTC 00:15；手动 | 绑定讨论帖 → 置顶开始计时 / 撤下到期置顶 → 编译 `launchpad.json`（每日刷新热度、重新启用定时防止 60 天停用）→ 推回 `main` → 对齐讨论帖下架标签 |
| `discussion-label.yml` | 讨论帖贴上 / 摘掉 `launchpad-delist` | 维护者贴标下架，摘标后体检。需要协议复核时保留下架状态，非维护者的改动被还原 |
| `validate.yml` | 所有 PR 与 `main` 推送 | 只读权限下 `npm run validate && npm test` |

## 讨论帖与通知

首次投稿可以关联已有的 GitHub Discussion。未关联时，发布工作流使用内置的 `github.token` 以 `github-actions[bot]` 身份创建讨论帖。推送代码仍可使用 `LAUNCHPAD_BOT_TOKEN`。

新帖会提及首次投稿 Issue 的提交人（`submitted_by`）。仓库所有者只显示为链接。直接提交 PR 时若没有记录投稿人，机器人会跳过提醒。已有讨论帖保留原发帖人和订阅关系。

希望接收后续反馈，请在讨论页点击 **Subscribe**。如果按钮显示 **Unsubscribe**，说明你已订阅。通知还取决于个人 GitHub 设置。

## 推广项目的社区入口

在叶子投稿向导或 GitHub 投稿 Issue 中可选填以下公开邀请链接。链接经校验后进入 PR，由维护者审核合并，在广场项目讨论页（Dashboard）显示。重复投稿时，留空保留对应的原链接，填写新链接可申请替换。

- `qq_group_url`：`https://qm.qq.com/q/<code>`
- `discord_invite_url`：`https://discord.gg/<code>` 或 `https://discord.com/invite/<code>`

邀请码仅允许英文字母、数字、下划线和短横线，区分大小写。链接最多 512 字节，可带一个末尾斜杠，不加参数、片段、账号或端口。编译时去掉首尾普通空格和末尾斜杠，协议和域名转为小写。

例如已上架的 JbGit，直接编辑 `launches/supermc5657/jbgit.json`，无需重新上架或修改原讨论帖。填哪个就显示哪个，撤下入口时删除对应字段，不要填空串。合入 `main` 后由 `publish.yml` 生成 `launchpad.json`，无需手改产物。使用支持该功能的客户端刷新**广场列表**，再点进项目即可看到变化。日常热度刷新保留已配置的链接。

## 上下架

| Issue 模板 | 用途 |
| --- | --- |
| 「提交或更新作品」（`launchpad-submission`） | 填资料：新作品上架；已上架的再提交即更新资料；已下架的提交后带新资料恢复 |
| 「下架或恢复作品」（`launchpad-delist`） | GitHub 仓库所有者或所属组织公开成员可直接下架。恢复时重新体检并同步协议，仅作者自行下架且无需协议复核时可自助恢复。其他托管源的 Issue 申请由维护者审核 PR |

**维护者直接操作**时，在作品讨论帖贴 `launchpad-delist` 即下架。摘标后体检通过且无需协议复核才会直接恢复。

**需要协议复核的恢复申请**必须走 PR。原协议或当前协议为 No-Claude，或机器人无法核实全部授权条款时，摘标会被还原。请提交恢复 Issue，由维护者核对协议后合并。审核期间条目保持下架、置顶暂停。详见 [docs/delisting.md](docs/delisting.md)。

## 初始化

```bash
GH_REPO=superMC5657/yezi-launchpad scripts/bootstrap-repo.sh
```

脚本创建 `launchpad-submission` / `launchpad-delist` 两个标签并列出网页上的剩余步骤：开启 Discussions、新建 `Launches` 分类、为 Actions 开启读写权限并允许其创建 PR。可选配置 `LAUNCHPAD_BOT_TOKEN`（PAT）：默认 token 建的 PR 不会触发 `validate.yml`，且 `main` 受保护时 `publish.yml` 需要它来推送。

## 本地开发

需要 Node.js 20 或更高版本，无第三方依赖。

```bash
npm run build
npm run validate
npm test

# 本地预演一份 Issue 正文（不传 --pr-title 就不写 launches/）
node scripts/issue-to-pr.mjs --body-file issue.md --kind submit --author alice --reply reply.md
```

协议白名单与 `yezi-catalog` 同步。标准正文摘要来自 [SPDX license-list-data v3.29.0](https://github.com/spdx/license-list-data/tree/v3.29.0/text)，体检和单元测试均离线比对。维护者可在本地检出该版本后运行 `node scripts/generate-license-snapshot.mjs ../license-list-data --check`，验证全部正文、附加限制与冲突处理。更新快照时去掉 `--check`。

## 安全

- Issue 正文只经环境变量/REST API 作为数据读取，工作流的 `run:` 中不直接插值任何 Issue 内容；
- 机器人从不合并 PR，特殊协议由维护者核对原文并手动合并；
- 体检请求不跟随重定向，GitHub 凭据只发给 GitHub API。每个协议文件限 64 KiB，目录和协议正文共用 15 秒的读取时间。超时、内容截断或权限错误会暂停体检，请修复后重试；
- `validate.yml` 以只读权限运行，不接触任何 secret；
- GraphQL 一律通过 `variables` 传参；
- 赞助凭证字段只接受订单号或交易尾号，Issue 回复与 PR 正文都不会回显它。
