/**
 * discussions.mjs
 *
 * 社区 Discussions：复用作者关联帖（投稿期可校验并绑定），或在 Launches 分类新建讨论帖（合入 main 后由 publish.yml 调用）。
 */

import { LAUNCHPAD_REPO, isRepoOwner, parseLinkedDiscussion } from './shared.mjs';
import { graphql } from './github.mjs';

const CATEGORY_QUERY = `
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    id
    discussionCategories(first: 20) { nodes { id name slug } }
  }
}`;

const CREATE_DISCUSSION = `
mutation($repositoryId: ID!, $categoryId: ID!, $title: String!, $body: String!) {
  createDiscussion(input: { repositoryId: $repositoryId, categoryId: $categoryId, title: $title, body: $body }) {
    discussion { id number url }
  }
}`;

const DISCUSSION_LOOKUP = `
query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { discussion(number: $number) { id number url } }
}`;

export function discussionTitle(item) {
  return `${item.name} (${item.owner}/${item.repo}) — ${item.maker_note}`.slice(0, 250);
}

export function discussionBody(item) {
  // 只提醒投稿人。源仓库可能属于其他人、组织或其他托管平台。
  const submitter = item.submitted_by;
  const mention = typeof submitter === 'string' && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(submitter);
  const repository = `https://${item.forge_host}/${item.owner}/${item.repo}`;
  return [
    `仓库所有者 / Owner: [${item.owner}](https://${item.forge_host}/${item.owner})`,
    ...(mention ? [
      '',
      `投稿人 / Submitted by: @${submitter}`,
      '',
      '项目已上架！如需接收后续反馈，请确认已订阅本帖。若页面显示 Subscribe，点击即可订阅。',
    ] : []),
    '',
    `**${item.name}** · ${item.description}`,
    '',
    `> ${item.maker_note}`,
    '',
    `- 支持平台 / Platforms: ${item.platforms.join(', ')}`,
    `- 协议 / License: ${item.license}`,
    `- 源仓库 / Repository: ${repository}`,
    `- 在 YeZi 中打开 / Open in YeZi: \`yezi://launchpad/${item.id}\``,
    '',
    '欢迎 +1 顶帖并留下你的使用反馈！ / Upvote and share your feedback!',
    ...(item.forge === 'github' && !isRepoOwner(item, submitter) ? [
      '',
      `如需报告 Bug，请先查看[源仓库 Issues](${repository}/issues) 是否开放。`,
    ] : []),
  ].join('\n');
}

/** 复用或创建 Discussion：作者关联帖 → 存量绑定 → 在 Launches 分类新建。 */
export async function resolveDiscussion({ item, submission, existing, token, fetchImpl }) {
  const linked = parseLinkedDiscussion(submission?.linked_discussion_url);
  if (linked) {
    const [owner, name] = linked.repo.split('/');
    const data = await graphql(DISCUSSION_LOOKUP, { owner, name, number: linked.number }, { token, fetchImpl });
    const d = data?.repository?.discussion;
    if (d) return { discussion_repo: linked.repo, discussion_number: d.number, discussion_node_id: d.id, discussion_url: d.url };
  }
  if (existing?.discussion_number) {
    return {
      discussion_repo: existing.discussion_repo,
      discussion_number: existing.discussion_number,
      discussion_node_id: existing.discussion_node_id,
      discussion_url: existing.discussion_url,
    };
  }
  const [owner, name] = LAUNCHPAD_REPO.split('/');
  const repoData = await graphql(CATEGORY_QUERY, { owner, name }, { token, fetchImpl });
  const category = repoData?.repository?.discussionCategories?.nodes?.find(
    (c) => c.slug === 'launches' || c.name.toLowerCase() === 'launches',
  );
  if (!category) throw new Error('未找到 Launches 讨论分类，请先运行 scripts/bootstrap-repo.sh 并在 Settings 中创建');
  const created = await graphql(
    CREATE_DISCUSSION,
    { repositoryId: repoData.repository.id, categoryId: category.id, title: discussionTitle(item), body: discussionBody(item) },
    { token, fetchImpl },
  );
  const d = created.createDiscussion.discussion;
  return { discussion_repo: LAUNCHPAD_REPO, discussion_number: d.number, discussion_node_id: d.id, discussion_url: d.url };
}
