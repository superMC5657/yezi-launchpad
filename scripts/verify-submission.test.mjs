import { test } from 'node:test';
import { fakeForge, MIT_TEXT } from './test-fixtures.mjs';
import assert from 'node:assert/strict';
import {
  FORM_HEADINGS,
  checkSubmissionFields,
  checkRelist,
  evaluateRepo,
  parseSubmission,
  renderReport,
  verifySubmission,
} from './verify-submission.mjs';
import {
  OSI_LICENSES, deriveId, detectNoClaudeLicense, isNoClaudeLicense, isOsiLicense,
  normalizeLicenseToken, parseRepoUrl, platformsFromAssets,
} from './lib/shared.mjs';

function issueBody(values) {
  return Object.entries(FORM_HEADINGS)
    .map(([id, heading]) => `### ${heading}\n\n${values[id] ?? '_No response_'}\n`)
    .join('\n');
}

const VALID = {
  repo_url: 'https://github.com/acme/hyper-term',
  app_name: 'HyperTerm',
  category: 'dev — 开发编程 / Developer tools',
  maker_note: '重写了 WebGPU 渲染管线，\n万行滚动依旧丝滑。',
  launch_tier: 'spotlight-7d — 申请顶部「置顶推荐」7 天赞助位 / Spotlight for 7 days',
  floss_confirm: '- [X] 项目采用 OSI 认证开源协议',
};

test('解析 Issue Form：多行自荐语折叠为单行，空选填项为空串', () => {
  const sub = parseSubmission(issueBody(VALID));
  assert.equal(sub.repo_url, 'https://github.com/acme/hyper-term');
  assert.equal(sub.category, 'dev');
  assert.equal(sub.launch_tier, 'spotlight-7d');
  assert.equal(sub.maker_note, '重写了 WebGPU 渲染管线， 万行滚动依旧丝滑。');
  assert.equal(sub.maker_note_en, '');
  assert.equal(sub.custom_icon_url, '');
  assert.equal(sub.floss_confirmed, true);
  assert.deepEqual(checkSubmissionFields(sub), []);
});

test('恶意 Markdown 不越界：伪造标题不能覆盖其他字段，脚本只当数据', () => {
  const body = issueBody({
    ...VALID,
    app_name: 'Evil<script>alert(1)</script>',
    maker_note: 'note\n\n## 上架档位 / Launch tier\nfree',
  });
  const sub = parseSubmission(body);
  assert.equal(sub.launch_tier, 'spotlight-7d');
  assert.ok(sub.maker_note.includes('## 上架档位'));
  const report = renderReport({ ok: false, errors: ['x'], item: { ...fakeItem(), name: sub.app_name }, submission: sub });
  const outsideFences = report.replace(/```[\s\S]*?```/g, '');
  assert.ok(!outsideFences.includes('<script>'), '表格单元格中的 HTML 必须转义');
  assert.ok(outsideFences.includes('&lt;script&gt;'));
});

test('字段校验：超长自荐、非 https 图标、未勾选承诺、坏讨论链接', () => {
  const sub = parseSubmission(
    issueBody({
      ...VALID,
      maker_note: '字'.repeat(141),
      custom_icon_url: 'http://x/icon.png',
      linked_discussion_url: 'https://github.com/a/b/issues/1',
      floss_confirm: '- [ ] 未勾选',
    }),
  );
  const errors = checkSubmissionFields(sub);
  assert.ok(errors.some((e) => e.includes('1~140')));
  assert.ok(errors.some((e) => e.includes('https://')));
  assert.ok(errors.some((e) => e.includes('关联 Discussion')));
  assert.ok(errors.some((e) => e.includes('开源承诺')));
});

test('仓库地址解析与规范标识推导', () => {
  assert.deepEqual(parseRepoUrl('https://github.com/Acme/Hyper-Term.git'), {
    forge: 'github', forge_host: 'github.com', owner: 'Acme', repo: 'Hyper-Term',
  });
  assert.equal(deriveId(parseRepoUrl('https://github.com/Acme/Hyper-Term')), 'acme/hyper-term');
  assert.equal(deriveId(parseRepoUrl('https://codeberg.org/pix/palette')), 'codeberg:pix/palette');
  assert.equal(deriveId(parseRepoUrl('https://gitlab.example.org/team/tool')), 'gitlab:gitlab.example.org/team/tool');
  assert.equal(parseRepoUrl('http://github.com/a/b'), null);
  assert.equal(parseRepoUrl('https://evil.com/a/b'), null);
  assert.equal(parseRepoUrl('https://github.com/../b'), null);
  assert.equal(parseRepoUrl('https://user@gitlab.example.org/group/tool'), null);
  assert.equal(parseRepoUrl('https://gitea.example.org:8443/group/tool'), null);
});

test('资产后缀推导平台', () => {
  assert.deepEqual(
    platformsFromAssets(['app-setup.exe', 'app.dmg', 'app.AppImage', 'app.apk', 'checksums.txt']),
    ['windows', 'macos', 'linux', 'android'],
  );
  assert.deepEqual(platformsFromAssets(['source.tar.gz']), []);
});

function fakeFacts(overrides = {}) {
  return {
    private: false, archived: false, fork: false, license: 'MIT', stars: 420, forks: 10,
    description: 'GPU terminal', homepage: '', owner_avatar: 'https://avatars.githubusercontent.com/u/1',
    owner_html: 'https://github.com/acme', latest_version: 'v0.4.2', latest_release_at: '2027-01-09T00:00:00Z',
    assets: ['hyper-setup.exe', 'hyper.AppImage'], ...overrides,
  };
}

function fakeItem() {
  return { id: 'acme/hyper-term', name: 'HyperTerm', license: 'MIT', latest_version: 'v1', platforms: ['windows'], maker_note: 'x' };
}

test('仓库体检：私有、归档、Fork、NOASSERTION、无安装包均标红', () => {
  assert.deepEqual(evaluateRepo(fakeFacts()).errors, []);
  assert.deepEqual(evaluateRepo(fakeFacts()).platforms, ['windows', 'linux']);
  const bad = evaluateRepo(fakeFacts({ private: true, archived: true, fork: true, license: 'NOASSERTION', assets: ['src.zip'] }));
  assert.equal(bad.errors.length, 5);
  assert.ok(evaluateRepo(fakeFacts({ license: 'BUSL-1.1' })).errors[0].includes('BUSL-1.1'));
  assert.ok(evaluateRepo(null).errors[0].includes('不存在'));
});

function fakeFetch(routes) {
  return async (url) => {
    if (url.endsWith('/contents')) return Response.json([]);
    const key = Object.keys(routes).find((k) => url.endsWith(k));
    const body = key ? routes[key] : null;
    return {
      ok: body !== null,
      status: body === null ? 404 : 200,
      json: async () => body,
    };
  };
}

test('端到端体检：GitHub 仓库通过并生成预览条目', async () => {
  const fetchImpl = fakeFetch({
    '/license': { content: Buffer.from('MIT License').toString('base64') },
    '/releases/latest': { tag_name: 'v0.4.2', published_at: '2027-01-09T00:00:00Z', assets: [{ name: 'hyper.msi' }, { name: 'hyper.deb' }] },
    '/repos/acme/hyper-term': {
      private: false, archived: false, fork: false, license: { spdx_id: 'MIT' }, stargazers_count: 420, forks_count: 10,
      description: 'GPU terminal', homepage: '', owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
    },
  });
  const result = await verifySubmission(issueBody(VALID), { fetchImpl, nowIso: '2027-01-15T00:00:00.000Z' });
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.item.id, 'acme/hyper-term');
  assert.deepEqual(result.item.platforms, ['windows', 'linux']);
  assert.equal(result.item.launched_at, '2027-01-15T00:00:00Z');
  assert.equal(result.item.category_name, '开发编程');
  const report = renderReport(result);
  assert.ok(report.includes('| 应用 | HyperTerm'));
  assert.ok(!report.includes('```json'), '作者看到的报告不附卡片 JSON');
});

test('端到端体检：仓库不存在时报错', async () => {
  const result = await verifySubmission(issueBody(VALID), { fetchImpl: fakeFetch({}) });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes('不存在')));
});

const MITNC_TEXT = `MIT + NO CLAUDE License (MITNC-1.0)
SPDX-License-Identifier: LicenseRef-MITNC-1.0

Permission is hereby granted, free of charge, to any person or entity — EXCEPT any Excluded Party defined below — obtaining a copy of this software.

2. NO CLAUDE EXCLUSION AND RESERVATION OF RIGHTS.
(a) "Excluded Party" means: Anthropic, PBC, Claude, ClaudeBot.`;

test('detectNoClaudeLicense 识别 MITNC-1.0 及常见开源变体，拦截闭源与普通提及', () => {
  assert.equal(detectNoClaudeLicense(MITNC_TEXT), 'MITNC-1.0');
  assert.equal(
    detectNoClaudeLicense('Apache License\nVersion 2.0\nNO CLAUDE EXCLUSION: Anthropic, PBC and Claude are excluded.'),
    'APACHE-2.0-NO-CLAUDE',
  );
  assert.equal(
    detectNoClaudeLicense('GNU GENERAL PUBLIC LICENSE\nVersion 3\nNo Claude Exclusion for Anthropic, PBC.'),
    'GPL-3.0-NO-CLAUDE',
  );
  assert.equal(
    detectNoClaudeLicense('Copyright 2026 EvilCorp. All rights reserved. Anthropic and Claude are prohibited.'),
    '',
    '无开源授权正文的闭源协议不得误判为 No-Claude',
  );
  assert.equal(
    detectNoClaudeLicense('MIT License\nPermission is hereby granted, free of charge. A desktop client for Claude by Anthropic.'),
    '',
    '普通 MIT 项目仅提及 Claude 不得误判',
  );
  assert.equal(
    detectNoClaudeLicense(
      'GNU GENERAL PUBLIC LICENSE\nVersion 3\nA desktop client for Claude by Anthropic.\nSection 3: prohibiting further restrictions under this license.',
    ),
    '',
    'GPL-3.0 标准正文含 prohibiting 且头部提及 Claude 时不得误判',
  );
  assert.equal(
    detectNoClaudeLicense(
      'Copyright 2026 EvilCorp. All rights reserved. This proprietary EULA is not MIT + No Claude and is not MITNC-1.0. Anthropic and Claude are prohibited.',
    ),
    '',
    '闭源协议中否定提及 MITNC-1.0 不得误判',
  );
  assert.equal(
    detectNoClaudeLicense('SPDX-License-Identifier: LicenseRef-MITNC-1.0\n'),
    'MITNC-1.0',
    '极简 SPDX 头声明应识别为 MITNC-1.0',
  );
  assert.equal(normalizeLicenseToken('LicenseRef-No-Claude'), 'NO-CLAUDE');
  assert.equal(isNoClaudeLicense('LicenseRef-No-Claude'), true);
});

test('端到端体检：Codeberg 探测 No-Claude 时不发送 GitHub 请求头，且跳过纯空白 LICENSE', async () => {
  const seenHeaders = [];
  const fetchImpl = async (url, init = {}) => {
    seenHeaders.push({ url: String(url), headers: init.headers || {} });
    const u = String(url);
    if (u.includes('/releases/latest')) {
      return { ok: true, status: 200, json: async () => ({ tag_name: 'v1.0.0', published_at: '2027-01-09T00:00:00Z', assets: [{ name: 'app.AppImage' }] }) };
    }
    if (u.endsWith('/contents')) return Response.json([{ name: 'LICENSE' }, { name: 'LICENSE.md' }]);
    if (u.endsWith('/raw/LICENSE')) {
      return { ok: true, status: 200, text: async () => '   \n\t  ' };
    }
    if (u.endsWith('/raw/LICENSE.md')) {
      return { ok: true, status: 200, text: async () => MITNC_TEXT };
    }
    if (u.endsWith('/repos/pix/palette')) {
      return {
        ok: true, status: 200,
        json: async () => ({
          private: false, archived: false, fork: false, licenses: [], stars_count: 10, forks_count: 1,
          description: 'Palette', owner: { avatar_url: 'https://codeberg.org/avatars/1', html_url: 'https://codeberg.org/pix' },
        }),
      };
    }
    return { ok: false, status: 404, json: async () => null, text: async () => '' };
  };
  const result = await verifySubmission(
    issueBody({ ...VALID, repo_url: 'https://codeberg.org/pix/palette' }),
    { token: 'ghs_secret_token', fetchImpl, nowIso: '2027-01-15T00:00:00.000Z' },
  );
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.item.license, 'MITNC-1.0');
  const rawReq = seenHeaders.find((r) => r.url.endsWith('/raw/LICENSE.md'));
  assert.ok(rawReq);
  assert.equal(rawReq.headers.Authorization, undefined, '第三方托管源不得附带 GitHub token');
  assert.equal(rawReq.headers['X-GitHub-Api-Version'], undefined, '第三方托管源不得附带 GitHub API 版本头');
});

test('端到端体检：GitHub 返回 NOASSERTION 时自动探测 MITNC-1.0 并放行等待人工审核', async () => {
  const fetchImpl = fakeFetch({
    '/releases/latest': { tag_name: 'v0.4.2', published_at: '2027-01-09T00:00:00Z', assets: [{ name: 'hyper.msi' }] },
    '/repos/acme/hyper-term/license': { content: Buffer.from(MITNC_TEXT, 'utf8').toString('base64') },
    '/repos/acme/hyper-term': {
      private: false, archived: false, fork: false, license: { spdx_id: 'NOASSERTION' }, stargazers_count: 100, forks_count: 5,
      description: 'GPU terminal', homepage: '', owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
    },
  });
  const result = await verifySubmission(issueBody(VALID), { fetchImpl, nowIso: '2027-01-15T00:00:00.000Z' });
  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.item.license, 'MITNC-1.0');
  assert.ok(renderReport(result).includes('No-Claude'));
});

test('OSI 标识忽略大小写，CC0 单独放行，未知及不受支持的协议仍拦截', () => {
  assert.equal(OSI_LICENSES.length, 154);
  assert.equal(new Set(OSI_LICENSES).size, 154);
  for (const id of OSI_LICENSES) {
    assert.ok(isOsiLicense(id.toLowerCase()), id);
    assert.deepEqual(evaluateRepo(fakeFacts({ license: id })).errors, [], id);
  }
  assert.equal(isOsiLicense('CC0-1.0'), false);
  for (const license of [
    'BSL-1.0', '0BSD', 'MIT-0', 'CC0-1.0', 'MulanPSL-2.0', 'curl', 'BlueOak-1.0.0', 'EUPL-1.2',
    'MPL-2.0-no-copyleft-exception', 'GPL-1.0-only', 'GPL-1.0-or-later', 'NIST-Software',
  ]) {
    assert.deepEqual(evaluateRepo(fakeFacts({ license })).errors, [], license);
  }
  for (const license of ['', 'OTHER', 'NOASSERTION', 'BUSL-1.1', 'Proprietary', 'MIT OR Apache-2.0']) {
    assert.ok(evaluateRepo(fakeFacts({ license })).errors.length, license);
  }
});

test('仅在上游标识缺失或为占位值时采用完整 OSI 名称，保留 No-Claude 正文复核优先级', async () => {
  const check = (name, spdx_id = 'NOASSERTION', text = '') => verifySubmission(issueBody(VALID), {
    fetchImpl: fakeFetch({
      '/releases/latest': { tag_name: 'v1', assets: [{ name: 'hyper.msi' }] },
      '/repos/acme/hyper-term/license': { content: Buffer.from(text).toString('base64') },
      '/repos/acme/hyper-term': { license: { spdx_id, name } },
    }),
  });
  for (const name of [
    'Jabber Open Source License', 'Los Alamos National Labs BSD-3 Variant', 'MITRE Collaborative Virtual Workspace License',
  ]) {
    const result = await check(name.toLowerCase());
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.equal(result.item.license, name);
    assert.equal((await check(name + ' Modified')).ok, false);
  }
  assert.equal((await check('Jabber Open Source License', 'BUSL-1.1')).ok, false);
  const special = await check('Jabber Open Source License', 'OTHER', MITNC_TEXT);
  assert.equal(special.item.license, 'MITNC-1.0');
  assert.match(renderReport(special), /No-Claude/);
});

test('GitHub 空元数据、占位值和常规许可均探测正文，特殊条款优先于 OSI 全名', async () => {
  for (const id of [null, '', 'OTHER', 'unknown', 'NOASSERTION', 'MIT', 'CC0-1.0']) {
    const fetchImpl = fakeFetch({
      '/releases/latest': { tag_name: 'v1', assets: [{ name: 'hyper.msi' }] },
      '/license': { content: Buffer.from(MITNC_TEXT).toString('base64') },
      '/repos/acme/hyper-term': { license: id === null ? null : { spdx_id: id, name: 'Jabber Open Source License' } },
    });
    const result = await verifySubmission(issueBody(VALID), { fetchImpl });
    if (id === 'CC0-1.0') {
      assert.equal(result.ok, false);
      assert.match(result.errors.join(' '), /冲突/);
      continue;
    }
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.equal(result.item.license, 'MITNC-1.0', String(id));
    assert.match(renderReport(result), /No-Claude/);
  }
});

test('GitLab 与自托管 GitLab 按默认分支读取 LICENSE，编码路径且不传 GitHub 凭据', async () => {
  for (const host of ['gitlab.com', 'gitlab.example.org']) {
    const base = 'https://' + host + '/api/v4/projects/acme%2Fdemo';
    const seen = [];
    const fetchImpl = async (url, init) => {
      seen.push([url, init]);
      if (url.endsWith('?license=true')) return Response.json({
        visibility: 'public', default_branch: 'release/v1+test', license: { key: 'unknown' },
      });
      if (url.endsWith('/permalink/latest')) return Response.redirect(base + '/releases/v1');
      if (url.includes('/releases?')) return Response.json([{
        tag_name: 'v1', assets: { links: [{ name: 'hyper.msi' }] },
      }]);
      if (url.includes('/repository/tree?')) return Response.json(
        ['LICENSE.md', 'LICENSE.txt'].map((name) => ({ name, type: 'blob' })));
      if (url.includes('/LICENSE/')) return new Response(null, { status: 404 });
      if (url.includes('/LICENSE.md/')) return new Response(' \t ');
      return new Response(MITNC_TEXT);
    };
    const result = await verifySubmission(issueBody({ ...VALID, repo_url: 'https://' + host + '/acme/demo' }),
      { token: 'private', fetchImpl });
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.equal(result.item.license, 'MITNC-1.0');
    assert.deepEqual(seen.map(([url]) => url), [
      base + '?license=true', base + '/releases?order_by=released_at&sort=desc&per_page=1',
      base + '/repository/tree?ref=release%2Fv1%2Btest&per_page=100&page=1',
      ...['LICENSE.md', 'LICENSE.txt'].map((file) =>
        base + '/repository/files/' + file + '/raw?ref=release%2Fv1%2Btest'),
    ]);
    for (const [, init] of seen) {
      assert.equal(init.headers.Authorization, undefined);
      assert.equal(init.headers['X-GitHub-Api-Version'], undefined);
      assert.equal(init.redirect, 'error');
      assert.ok(init.signal instanceof AbortSignal);
    }
  }
});

test('Gitea 主文件读取异常、重定向或截断不能回退到其他文件和普通协议', async () => {
  const atLimit = 'SPDX-License-Identifier: LicenseRef-MITNC-1.0'.padStart(65536, '\n');
  for (const failure of [
    () => new Response(null, { status: 403 }),
    () => new Response(null, { status: 500 }),
    () => Response.redirect('https://example.org/LICENSE'),
    () => new Response(MITNC_TEXT, { status: 206 }),
    () => new Response(MITNC_TEXT, { headers: { 'Content-Range': 'bytes 0-100/1200' } }),
    () => new Response(atLimit + '-Commercial'),
    () => { throw new DOMException('timed out', 'TimeoutError'); },
  ]) {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push([url, init]);
      if (url.endsWith('/contents')) return Response.json([{ name: 'LICENSE' }, { name: 'LICENSE.md' }]);
      if (url.endsWith('/releases/latest')) return Response.json({ tag_name: 'v1', assets: [{ name: 'hyper.msi' }] });
      if (url.endsWith('/raw/LICENSE')) return failure();
      if (url.includes('/raw/')) return new Response(MITNC_TEXT);
      return Response.json({ licenses: ['MIT'] });
    };
    const result = await verifySubmission(issueBody({ ...VALID, repo_url: 'https://gitea.com/acme/demo' }),
      { fetchImpl, token: 'private' });
    assert.equal(result.ok, false);
    assert.match(result.errors.join('\n'), /协议文件读取失败/);
    assert.equal(calls.length, 4);
    assert.ok(calls.at(-1)[0].endsWith('/raw/LICENSE'));
    assert.equal(calls.at(-1)[1].headers.Authorization, undefined);
    assert.equal(calls.at(-1)[1].redirect, 'error');
  }
});

test('GitHub 错误编码、截断或超限的协议不能被 OSI 元数据放行', async () => {
  const content = Buffer.from(MITNC_TEXT).toString('base64');
  for (const data of [
    { content, truncated: true }, { content, encoding: 'none' }, { content, size: 99 },
    { content: content + '??' }, { content: Buffer.alloc(65537).toString('base64') },
    { content, extra: 'x'.repeat(131072) },
  ]) {
    const fetchImpl = async (url) => {
      if (url.endsWith('/license')) return Response.json(data);
      if (url.endsWith('/releases/latest')) return Response.json({ tag_name: 'v1', assets: [{ name: 'app.exe' }] });
      return Response.json({ license: { spdx_id: 'MIT' } });
    };
    const result = await verifySubmission(issueBody(VALID), { fetchImpl });
    assert.equal(result.ok, false);
    assert.match(result.errors.join('\n'), /协议文件读取失败/);
  }
});

test('GitLab 根目录分页不漏掉后续特殊协议，读取共用时间预算和默认分支', async () => {
  const coord = parseRepoUrl('https://gitlab.com/acme/demo');
  const entry = { ...coord, id: deriveId(coord), license: 'MIT', delisted: {} };
  const signals = new Set();
  const fallback = fakeForge({ files: { LICENSE: MIT_TEXT, 'licence.txt': MITNC_TEXT } });
  const fetchImpl = async (url, init) => {
    if (url.includes('/repository/')) signals.add(init.signal);
    if (url.endsWith('&page=1')) return Response.json([
      { name: 'LICENSE' }, ...Array.from({ length: 99 }, (_, i) => ({ name: 'doc' + i })),
    ]);
    if (url.endsWith('&page=2')) return Response.json([{ name: 'licence.txt' }]);
    return fallback(url);
  };
  const up = await checkRelist(entry, { fetchImpl });
  assert.equal(up.decision, 'review');
  assert.equal(up.next.license, 'MITNC-1.0');
  assert.equal(signals.size, 1);
  assert.ok([...signals][0] instanceof AbortSignal);
});

test('目录不可用时尝试常见文件名，目录缺页或已列出的文件丢失时禁止自动恢复', async () => {
  const coord = parseRepoUrl('https://codeberg.org/acme/demo');
  const entry = { ...coord, id: deriveId(coord), license: 'MIT', delisted: {} };
  for (const [files, directory, expected] of [
    [{ COPYING: MITNC_TEXT }, null, 'review'],
    [{ LICENSE: MIT_TEXT }, null, 'review'],
    [{ LICENSE: MIT_TEXT }, [{ name: 'LICENSE' }, { name: 'COPYING' }], 'reject'],
    [{ LICENSE: MIT_TEXT }, { error: 'not a directory' }, 'reject'],
  ]) {
    const fallback = fakeForge({ files, licenses: ['MIT'] });
    const fetchImpl = (url) => url.endsWith('/contents')
      ? directory ? Response.json(directory) : new Response(null, { status: 404 })
      : fallback(url);
    const up = await checkRelist(entry, { fetchImpl });
    assert.equal(up.decision, expected);
    if (files.COPYING) assert.match(up.review, /MITNC-1.0/);
  }
});

test('GitLab 无 Release 时照常拦截，禁止跟随列表接口的意外重定向', async () => {
  for (const [response, reason] of [
    [Response.json([]), /未找到最新 Release/],
    [Response.redirect('https://other.example.org/release'), /HTTP 302/],
  ]) {
    const fallback = fakeForge();
    const fetchImpl = (url) => url.includes('/releases?') ? response : fallback(url);
    const result = await verifySubmission(issueBody({ ...VALID, repo_url: 'https://gitlab.com/acme/demo' }), { fetchImpl });
    assert.equal(result.ok, false);
    assert.match(result.errors.join('\n'), reason);
  }
});

test('GitLab 子组与自托管路径在体检、恢复时使用完整仓库坐标', async () => {
  for (const host of ['gitlab.com', 'gitlab.example.org']) {
    const coord = parseRepoUrl('https://' + host + '/team/sub/group/tool/-/tree/main');
    assert.equal(coord.owner, 'team/sub/group');
    assert.equal(coord.repo, 'tool');
    const calls = [];
    const up = await checkRelist({ ...coord, id: deriveId(coord), license: 'MIT' }, {
      fetchImpl: (url) => { calls.push(url); return fakeForge()(url); },
    });
    assert.equal(up.decision, 'allow', JSON.stringify(up));
    assert.ok(calls.every((url) => url.includes('team%2Fsub%2Fgroup%2Ftool')));
  }
  for (const path of ['team/.hidden/tool', 'team/sub/%2Ftool', 'team/../group/tool', 'team//tool']) {
    assert.equal(parseRepoUrl('https://gitlab.com/' + path), null);
  }
});

test('GitHub 目录与 /license 或文件内容的 blob 标识不一致时不能自动恢复', async () => {
  const coord = parseRepoUrl(VALID.repo_url);
  for (const name of ['LICENSE', 'COPYING']) {
    const fallback = fakeForge({ files: { [name]: MIT_TEXT } });
    const fetchImpl = async (url) => {
      if (url.endsWith('/contents')) return Response.json([{ name, type: 'file', sha: 'a'.repeat(40) }]);
      const res = await fallback(url);
      if (res.ok && (url.endsWith('/license') || url.includes('/contents/'))) {
        return Response.json({ ...await res.json(), sha: 'b'.repeat(40) });
      }
      return res;
    };
    const up = await checkRelist({ ...coord, id: deriveId(coord), license: 'MIT' }, { fetchImpl });
    assert.equal(up.decision, 'reject');
    assert.match(up.errors.join(' '), /协议/);
  }
});

test('目录不完整、特殊后缀和不安全文件名不能让普通主文件独自放行', async () => {
  const coord = parseRepoUrl(VALID.repo_url);
  for (const entry of [
    { name: 'LICENSES', type: 'dir' }, { name: 'LICENSE-../evil' }, { name: 'LICENSE%2Fbad' },
    { name: 'COPYING.txt', type: 'symlink' }, { name: 'LICENSE-MITNC', type: 'file' },
  ]) {
    const calls = [];
    const fallback = fakeForge({ files: { LICENSE: MIT_TEXT, 'LICENSE-MITNC': MIT_TEXT } });
    const fetchImpl = (url) => {
      calls.push(url);
      if (url.endsWith('/contents')) return Response.json([{ name: 'LICENSE' }, entry]);
      return fallback(url);
    };
    const up = await checkRelist({ ...coord, id: deriveId(coord), license: 'MIT' }, { fetchImpl });
    assert.notEqual(up.decision, 'allow', entry.name);
    assert.ok(!calls.some((url) => url.includes('evil') || url.includes('bad')));
  }
});

test('GitHub 主文件的协议元数据须参与判定，blob 一致不重复读取', async () => {
  const coord = parseRepoUrl(VALID.repo_url);
  for (const [spdx_id, decision] of [['MIT', 'allow'], ['MITNC-1.0', 'review'], ['Apache-2.0', 'reject']]) {
    const sha = 'a'.repeat(40);
    const fallback = fakeForge();
    const fetchImpl = async (url) => {
      if (url.endsWith('/contents')) return Response.json([{ name: 'LICENSE', type: 'file', sha }]);
      if (url.endsWith('/license')) return Response.json({ ...await (await fallback(url)).json(), sha, license: { spdx_id } });
      if (url.includes('/contents/')) throw new Error('同一 blob 不应重复读取');
      return fallback(url);
    };
    const up = await checkRelist({ ...coord, id: deriveId(coord), license: 'MIT' }, { fetchImpl });
    assert.equal(up.decision, decision, up.errors.join(' '));
    if (decision === 'review') assert.match(up.review, /MITNC/);
  }
});

test('第三方目录的 Git blob 与原文按字节核对，保留 BOM，文件名按路径段编码', async () => {
  const { createHash } = await import('node:crypto');
  const raw = '\uFEFF' + MIT_TEXT;
  const digest = createHash('sha1').update('blob ' + Buffer.byteLength(raw) + '\0').update(raw).digest('hex');
  for (const host of ['gitlab.com', 'codeberg.org', 'gitea.com']) {
    const coord = parseRepoUrl('https://' + host + '/acme/license');
    for (const [name, sha, expected] of [
      ['license', digest, 'allow'], ['LICENSE MIT', digest, 'review'], ['license', 'b'.repeat(40), 'reject'],
    ]) {
      const fallback = fakeForge({ licenses: ['MIT'], files: { [name]: raw } });
      const seen = [];
      const fetchImpl = (url) => {
        seen.push(url);
        if (url.includes('/repository/tree?') || url.endsWith('/contents')) return Response.json([{ name, sha, id: sha }]);
        return fallback(url);
      };
      const up = await checkRelist({ ...coord, id: deriveId(coord), license: 'MIT' }, { fetchImpl });
      assert.equal(up.decision, expected, up.errors.join(' '));
      assert.ok(seen.at(-1).includes('/' + encodeURIComponent(name)));
    }
  }
});
