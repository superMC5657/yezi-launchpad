import { createHash } from 'node:crypto';
import { forgeJson, restText } from './github.mjs';

/** 体检与每日刷新共用最新版本查询。GitLab 的 permalink/latest 会返回 302。 */
export async function loadForgeRepo(coord, { token, fetchImpl, checkLicense = false } = {}) {
  const { forge, forge_host, owner, repo: name } = coord;
  const gitlab = forge === 'gitlab';
  const api = forge === 'github' ? 'https://api.github.com' : `https://${forge_host}/api/v1`;
  const project = gitlab
    ? `https://${forge_host}/api/v4/projects/${encodeURIComponent(owner + '/' + name)}`
    : `${api}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const options = { fetchImpl, token: forge === 'github' ? token : undefined };
  const repo = await forgeJson(project + (gitlab && checkLicense ? '?license=true' : ''), options);
  if (!repo) return null;
  const releases = await forgeJson(project + (gitlab
    ? '/releases?order_by=released_at&sort=desc&per_page=1' : '/releases/latest'), options);
  if (gitlab && releases != null && !Array.isArray(releases)) throw new Error('GitLab Release 列表格式错误');
  const release = gitlab ? releases?.[0] : releases;
  return { forge, project, repo, release, options };
}

const LICENSE_LIMIT = 65536;
const LICENSE_PREFIX = /^(?:licen[cs]e|copying|mitnc|no[._ -]?claude)/i;
const SAFE_NAME = /^[a-z0-9_. -]{1,255}$/i;
const COMMON_NAME = /^(?:licen[cs]e|copying)(?:\.(?:md|txt|rst))?$/i;
const FALLBACK_NAMES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'COPYING', 'LICENCE', 'license', 'license.md', 'license.txt', 'copying', 'licence'];

function githubText(data) {
  if (data.truncated || (data.encoding && data.encoding !== 'base64') || typeof data.content !== 'string') {
    throw new Error('协议文件不完整或编码不受支持');
  }
  const encoded = data.content.replace(/\s/g, '');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > LICENSE_LIMIT || (data.size != null && data.size !== bytes.length) ||
      bytes.toString('base64') !== encoded) {
    throw new Error('协议文件超过大小限制或内容不完整');
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

// 仅使用经过校验的根目录文件名，不使用上游返回的 URL、路径或链接目标。
async function licenseEntries({ forge, project }, ref, options) {
  const files = new Map();
  let incomplete = false;
  for (let page = 1; page <= 5; page++) {
    const url = forge === 'gitlab'
      ? `${project}/repository/tree?ref=${ref}&per_page=100&page=${page}`
      : `${project}/contents`;
    const entries = await forgeJson(url, options);
    if (entries === null && page === 1) {
      return { files: FALLBACK_NAMES.map((name) => ({ name })), listed: false, incomplete: true };
    }
    if (!Array.isArray(entries)) throw new Error('仓库目录格式错误');
    for (const entry of entries) {
      const { name, type, mode } = entry;
      if (typeof name !== 'string') throw new Error('仓库目录文件名格式错误');
      if (!LICENSE_PREFIX.test(name)) continue;
      if (!SAFE_NAME.test(name) || (type && !['file', 'blob'].includes(type)) ||
          (mode && !['100644', '100755'].includes(String(mode)))) {
        incomplete = true;
        continue;
      }
      if (!COMMON_NAME.test(name)) incomplete = true;
      if (files.has(name)) throw new Error('协议目录出现重复文件，请重试');
      files.set(name, { name, sha: forge === 'gitlab' ? entry.id : entry.sha });
      if (files.size > 12) throw new Error('协议文件过多，无法完整核对');
    }
    if (forge !== 'gitlab' || entries.length < 100) {
      return { files: [...files.values()], listed: true, incomplete: incomplete || entries.length >= 1000 };
    }
  }
  return { files: [...files.values()], listed: true, incomplete: true };
}

function checkVersion(expected, actual) {
  if (expected && expected !== actual) throw new Error('协议文件版本发生变化，请重新体检');
}

export async function readLicenseFiles(context) {
  const { forge, project, repo } = context;
  const options = { ...context.options, signal: AbortSignal.timeout(15000) };
  const githubOptions = { ...options, maxBytes: 128 * 1024 };
  const ref = encodeURIComponent(repo.default_branch || 'HEAD');
  const texts = new Set();
  const primary = forge === 'github' ? await forgeJson(project + '/license', githubOptions) : null;
  const primaryName = primary?.path || primary?.name;
  if (primary) texts.add(githubText(primary));

  const directory = await licenseEntries(context, ref, options);
  const incomplete = directory.incomplete || Boolean(primary && !directory.files.some(({ name }) => name === primaryName));
  for (const { name, sha } of directory.files) {
    const file = encodeURIComponent(name);
    let text;
    if (forge === 'github') {
      if (name === primaryName && sha && primary.sha) {
        checkVersion(sha, primary.sha);
        continue;
      }
      const data = await forgeJson(`${project}/contents/${file}`, githubOptions);
      checkVersion(sha, data?.sha);
      text = data && githubText(data);
      if (name === primaryName && !texts.has(text)) throw new Error('协议文件内容发生变化，请重新体检');
    } else {
      const url = forge === 'gitlab'
        ? `${project}/repository/files/${file}/raw?ref=${ref}`
        : `${project}/raw/${file}`;
      text = await restText(url, { ...options, maxBytes: LICENSE_LIMIT });
      // tree/contents 返回的是 Git blob ID。用同一份目录校验内容，分支移动时拒绝混用。
      if (text != null && sha) {
        const digest = createHash(sha.length === 64 ? 'sha256' : 'sha1')
          .update('blob ' + Buffer.byteLength(text) + '\0').update(text).digest('hex');
        checkVersion(sha, digest);
      }
    }
    if (directory.listed && text == null) throw new Error('目录中的协议文件无法读取');
    if (text != null) texts.add(text);
  }
  return { texts: [...texts], incomplete, primaryId: primary?.license?.spdx_id };
}
