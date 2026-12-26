<div align="center">

# YeZi 开源广场 · Launchpad

[![加入 Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/d3HhGnkECt)
[![访问 LINUX DO 社区](https://img.shields.io/badge/LINUX-DO-FFB003?labelColor=1C1C1E)](https://linux.do/)

**[逛逛广场](https://yezi-webx.pages.dev/launchpad) · [免费发布应用](https://yezi-webx.pages.dev/submit) · [管理已上架的作品](https://yezi-webx.pages.dev/docs/launchpad-manage)**

</div>

开源广场是独立开发者在 YeZi 展示新应用、收集试用反馈的地方。这个仓库接收投稿，也保存广场上每款应用的介绍。

**想找应用？** 在[网页版](https://yezi-webx.pages.dev/launchpad)搜应用名或作者，或在 YeZi 桌面端打开「广场」，翻翻「最新上架」。看好卡片上的平台和版本，点「获取」试用，点对话气泡和作者交流。

**想发布自己的应用？** 准备好公开仓库和安装包，在桌面端「广场」右上角点「提交作品」，或直接[从网页投稿](https://yezi-webx.pages.dev/submit)。选 `free`，在 GitHub 确认提交，审核通过后就能免费上架。

广场上架不会自动进入官方目录。想申请官方收录，请前往 [YeZi Catalog](https://github.com/superMC5657/yezi-catalog)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/launch-menu-cn-dark.webp">
  <img src="./docs/images/launch-menu-cn-white.webp" alt="YeZi 广场的最新上架列表。右上角「提交作品」菜单中可选应用内预检或 GitHub 空白表单">
</picture>

<sub>桌面截图来自 YeZi 0.4.0 工作区，已发布版本的界面可能略有不同。</sub>

## 1. 准备仓库和安装包

- **仓库**要公开、未归档，且不是 Fork。支持 GitHub、Codeberg、Gitea 和 GitLab。复制仓库首页的 HTTPS 地址，GitLab 项目要保留完整的子组路径。
- **许可**写在仓库根目录的 `LICENSE` 等文件里。广场支持[名单内的 OSI 许可](./scripts/lib/license.mjs)（如 MIT、Apache-2.0）和 `CC0-1.0`。No-Claude 变体（如 `MITNC-1.0`）由维护者核对原文。缺少许可或条款互相冲突时，先修正再投稿。
- **最新 Release** 至少附一个用户能安装或直接运行的文件，比如 `.exe`、`.dmg`、`.AppImage` 或 `.apk`。只有源码压缩包无法通过检查。

## 2. 在桌面端或网页投稿

准备好应用名（最多 60 字）和一句话介绍（最多 140 字）。写清楚它能帮谁做什么，比如「在终端里看代码差异、切换 Git 分支，全程用键盘就能操作」。

### 用 YeZi 桌面端先检查

1. 打开「广场」→「提交作品」→「应用内预检投稿（推荐）」。
2. 填入仓库地址、名称和自荐语，选好功能分类，上架档位选 `free`。
3. 点「运行上架预检」，看右侧的许可、版本、平台和卡片预览。确认无误后，点「前往 GitHub 提交投稿」。

下图用 JbGit 演示更新资料，所以会提示「已在广场上架」。遇到其他提示可查看[预检指南](https://yezi-webx.pages.dev/docs/launchpad-submit-preflight)。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/preflight-cn-dark.webp">
  <img src="./docs/images/preflight-cn-white.webp" alt="JbGit 的预检清单显示 Apache-2.0 和三个支持平台，下方是卡片预览，右下角可前往 GitHub 提交投稿">
</picture>

### 直接用浏览器投稿

打开[网页投稿表单](https://yezi-webx.pages.dev/submit)，填仓库地址、应用名称和一句话介绍，点「继续到 GitHub」。分类和档位在下一页选。也可以直接填 [GitHub 完整表单](https://github.com/superMC5657/yezi-launchpad/issues/new?template=submit-launchpad.yml)。

<details>
<summary>查看网页投稿示例</summary>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/submit-cn-dark.webp">
  <img src="./docs/images/submit-cn-white.webp" alt="官网「投稿到开源广场」表单，填好三项后点「继续到 GitHub」">
</picture>

</details>

## 3. 在 GitHub 确认提交，查看审核进度

1. 登录 GitHub，在「提交或更新作品」表单里核对分类和档位。免费上架选 `free`，赞助凭证留空。
2. 按需补充图标、主页、英文自荐语和社群邀请。首次投稿可以关联自己仓库里的 GitHub Discussion，留空就由广场在发布时创建讨论帖。
3. 勾选「开源承诺」，创建 Issue。**Issue 公开可见，请勿填写密钥或私人联系方式。**

**看到带编号的 Issue 页面，才算投稿成功。** 保存这个链接，机器人会在同一条回复里更新检查结果。

| 看到的结果 | 接下来怎么做 |
| --- | --- |
| 需要修改 | 按提示修正问题，然后编辑原 Issue 正文并保存。即使只改了仓库，也要这样触发重新检查。 |
| 已生成 PR，等待维护者合并 | 机器人已经替你提交了修改申请（PR）。等维护者审核即可，无需重复投稿。 |
| PR 已合并 | 投稿 Issue 会自动关闭。等[发布工作流](https://github.com/superMC5657/yezi-launchpad/actions/workflows/publish.yml)成功后，刷新广场，按应用名搜索。 |

以使用 No-Claude 许可的 DSH Pocket 为例，可以依次看[机器人的检查结果](https://github.com/superMC5657/yezi-launchpad/issues/16#issuecomment-8070741780)、[维护者合并的 PR](https://github.com/superMC5657/yezi-launchpad/pull/17) 和[上线后的讨论帖](https://github.com/superMC5657/yezi-launchpad/discussions/18)。

## 4. 上线后，和试用者交流

点作品卡片下的对话气泡，打开上架帖。试用时遇到问题，留言写上系统、应用版本和出错的步骤，方便作者复现。

作者可以登录 GitHub 在桌面端参与讨论，也可以点「在 GitHub 打开」，在原帖回复。想收到后续留言提醒，点 **Subscribe**。显示 **Unsubscribe** 就表示已经订阅。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/discussion-cn-dark.webp">
  <img src="./docs/images/discussion-cn-white.webp" alt="JbGit 的上架帖和社区讨论区，顶部可在 GitHub 打开原帖，底部可登录后参与讨论">
</picture>

## 更新资料、下架或恢复

| 想做什么 | 从哪里操作 |
| --- | --- |
| 只发布了新版本 | 在原仓库发布新 Release 即可。广场每天刷新版本号，无需重新投稿。 |
| 改介绍、分类或图标 | 在[网页版广场](https://yezi-webx.pages.dev/launchpad)打开作品详情，点「更新投稿」。用原仓库重新提交，保留首次上架时间和讨论帖。 |
| 换 Discord 或 QQ 群邀请 | 重新投稿时填新的公开邀请链接，留空会保留旧链接。 |
| 暂停展示 | 打开[下架或恢复作品](https://github.com/superMC5657/yezi-launchpad/issues/new?template=delist-launchpad.yml)，填原仓库地址，选「下架」。资料和讨论帖保留，置顶暂停。 |
| 恢复展示 | 在同一表单选「恢复上架」，仓库会重新接受检查。想同时修改资料，也可以用原仓库重新投稿。 |

GitHub 仓库所有者或所属组织的公开成员可以直接下架。自行下架的作品通过检查且无需复核许可时，也能自助恢复。其他申请由维护者审核 PR，包括其他平台托管的作品、由维护者下架的作品，以及恢复时新旧许可涉及 No-Claude 或条款无法完全核实的情况。详见[上下架规则](./docs/delisting.md)。

<details>
<summary>可选的置顶推荐</summary>

广场最多同时展示 4 个置顶作品。开源项目可申请 7、14 或 30 天赞助位，和免费投稿接受相同检查。公开表单只填交易号后 6 位。合并发布后开始计时，下架时暂停，恢复后有空位再继续。置顶不影响官方目录收录。商业赞助请另行联系维护者。

</details>

## 维护者如何发布

<details>
<summary>审核投稿、合并 PR 与检查发布结果</summary>

1. 带投稿或上下架标签的 Issue 新建、编辑或重开时，[Issue to PR](./.github/workflows/issue-to-pr.yml) 检查仓库，更新回复。需要审核时，机器人在 `launchpad/issue-<编号>` 分支创建或更新 PR。
2. 核对 PR 中的申请人、仓库、安装包和社群邀请。按提示检查许可原文及附加条款、下架记录或赞助凭证。确认后手动合并到 `main`，驳回则关闭 PR。机器人不会自动合并。
3. `launches/**` 的改动进入 `main` 后，[Publish](./.github/workflows/publish.yml) 为新作品绑定或创建讨论帖，处理置顶，生成并校验 [launchpad.json](./launchpad.json)。有变化时推回 `main`，随后同步本仓库讨论帖的下架标签。检查 [Publish 运行记录](https://github.com/superMC5657/yezi-launchpad/actions/workflows/publish.yml) 和广场展示。
4. Publish 每天北京时间 08:15 定时运行，也支持手动触发。这两种方式还会刷新最新版本、星数和讨论热度，更新[星数历史](./state/stars-history.json)。日常刷新不会自动下架作品。

作者自助上下架由机器人直接提交并触发 Publish。维护者还可以在本仓库的讨论帖上添加 `launchpad-delist` 下架，移除标签时会重新检查。需要复核时保持下架，请走恢复申请。[Discussion Label](./.github/workflows/discussion-label.yml) 会自行编译并校验这些改动。

</details>

<details>
<summary>直接提 PR、本地检查与仓库初始化</summary>

直接提 PR 请按[贡献指南](./CONTRIBUTING.md)修改 [launches/](./launches/) 中对应的作品文件。请勿手改生成的 `launchpad.json` 或星数历史。使用 Node.js 20 或更高版本，无需安装第三方依赖。提交前运行与 [Validate](./.github/workflows/validate.yml) 相同的检查。

```sh
npm run validate
npm test
```

需要在本地重新生成清单时运行 `npm run build`。初始化新仓库请参阅 [bootstrap-repo.sh](./scripts/bootstrap-repo.sh)，启用 Discussions、创建 `Launches` 分类，并允许 Actions 写入和创建 PR。默认令牌创建的 PR 不会触发 Validate，可配置 `LAUNCHPAD_BOT_TOKEN`。创建讨论帖仍使用内置令牌，以 `github-actions[bot]` 身份发帖。

</details>
