import { fakeForge as fakeFetch, MIT_TEXT } from './test-fixtures.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DELIST_FORM_HEADINGS, handleDelist, handleSubmission, pinDays } from './issue-to-pr.mjs';
import { FORM_HEADINGS } from './verify-submission.mjs';
import { buildManifest, loadAndValidateSources } from './build-launchpad.mjs';
import { validateLaunchpad } from './validate-launchpad.mjs';
import { handleDiscussionLabel } from './discussion-label.mjs';
import { parseRepoUrl, deriveId } from './lib/shared.mjs';

const NOW = Date.parse('2027-01-15T00:00:00Z');
const FILE = ['acme', 'hyper-term.json'];

function form(headings, values) {
  return Object.entries(headings)
    .map(([id, heading]) => `### ${heading}\n\n${values[id] ?? '_No response_'}\n`)
    .join('\n');
}

const submitBody = (overrides = {}) =>
  form(FORM_HEADINGS, {
    repo_url: 'https://github.com/acme/hyper-term',
    app_name: 'HyperTerm',
    category: 'dev — 开发编程 / Developer tools',
    maker_note: '重写了渲染管线。',
    launch_tier: 'free — 免费加入「最新上架」新品池 / Free listing in Recent Launches',
    floss_confirm: '- [X] 项目采用 OSI 认证开源协议',
    ...overrides,
  });

const delistBody = (action, note = '') =>
  form(DELIST_FORM_HEADINGS, {
    repo_url: 'https://github.com/acme/hyper-term',
    action: action === 'delist' ? 'delist — 下架 / Delist' : 'relist — 恢复上架 / Relist',
    note: note || '_No response_',
  });

const MITNC = 'MIT + NO CLAUDE License (MITNC-1.0)\nPermission is hereby granted, free of charge.\nNO CLAUDE EXCLUSION: Anthropic, PBC and Claude.';

function withDir(fn) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-i2p-'));
    try {
      await fn(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

const read = (dir) => JSON.parse(fs.readFileSync(path.join(dir, ...FILE), 'utf8'));
const run = (handler, dir, body, extra = {}) =>
  handler({ body, issueNumber: 7, author: 'acme', launchesDir: dir, write: true, fetchImpl: fakeFetch(), nowMs: NOW, ...extra });

test('pinDays 只识别 spotlight-Nd', () => {
  assert.equal(pinDays('spotlight-14d'), 14);
  assert.equal(pinDays('free'), 0);
});

test('新投稿写入真源并生成带 Closes 的 PR，不合并', withDir(async (dir) => {
  const out = await run(handleSubmission, dir, submitBody());
  assert.equal(out.action, 'add');
  assert.equal(out.prTitle, 'launch: add HyperTerm (acme/hyper-term)');
  assert.ok(out.prBody.includes('Closes #7'));
  assert.ok(out.reply.includes('等待维护者合并'));
  const src = read(dir);
  assert.equal(src.submitted_by, 'acme');
  assert.equal(src.launched_at, '2027-01-15T00:00:00Z');
}));

test('协议扩容后缺失或闭源仍不建 PR，新增协议投稿建 PR，作者自助恢复规则不变', withDir(async (dir) => {
  const submit = (license, licenseText) => run(handleSubmission, dir, submitBody(), { fetchImpl: fakeFetch({ license, licenseText }) });
  for (const license of [null, { spdx_id: 'NOASSERTION' }, { spdx_id: 'LicenseRef-Proprietary' }]) {
    const blocked = await submit(license);
    assert.equal(blocked.prTitle, undefined);
    assert.match(blocked.reply, /协议/);
    assert.equal(fs.existsSync(path.join(dir, ...FILE)), false);
  }
  const added = await submit({ spdx_id: 'MulanPSL-2.0' }, 'SPDX-License-Identifier: MulanPSL-2.0');
  assert.equal(added.action, 'add');
  assert.ok(added.prTitle);
  assert.equal(added.commitMsg, undefined);
  assert.equal(read(dir).license, 'MulanPSL-2.0');
  assert.deepEqual(loadAndValidateSources(dir, { nowMs: NOW }).errors, []);
  await run(handleDelist, dir, delistBody('delist'));
  const restored = await run(handleDelist, dir, delistBody('relist'), {
    fetchImpl: fakeFetch({ license: { spdx_id: 'PostgreSQL' }, licenseText: 'SPDX-License-Identifier: PostgreSQL' }),
  });
  assert.equal(restored.prTitle, undefined);
  assert.ok(restored.commitMsg);
  assert.equal(read(dir).license, 'PostgreSQL');
}));

test('邀请链接按平台校验，更新走 PR，留空保留原值', withDir(async (dir) => {
  const added = await run(handleSubmission, dir, submitBody({
    discord_invite_url: 'HTTPS://DISCORD.COM/invite/Ab-1/',
    qq_group_url: 'https://qm.qq.com/q/Test_2/',
  }));
  assert.equal(added.action, 'add');
  const src = read(dir);
  assert.equal(src.discord_invite_url, 'https://discord.com/invite/Ab-1');
  assert.equal(src.qq_group_url, 'https://qm.qq.com/q/Test_2');
  assert.ok(added.reply.includes(src.qq_group_url));
  for (const invalid of [
    { discord_invite_url: 'https://discord.gg/code?bad' },
    { qq_group_url: 'https://discord.gg/code' },
    { qq_group_url: 'https://qm.qq.com/q/' + 'A'.repeat(500) },
  ]) {
    const out = await run(handleSubmission, dir, submitBody(invalid));
    assert.equal(out.prTitle, undefined);
    assert.ok(out.reply.includes('邀请链接'));
    assert.deepEqual(read(dir), src);
  }
  const discord = 'https://discord.gg/New';
  const update = await run(handleSubmission, dir, submitBody({ discord_invite_url: discord }));
  assert.equal(update.action, 'update');
  assert.ok(update.prBody.includes(discord));
  assert.deepEqual(read(dir), { ...src, discord_invite_url: discord });
}));

test('体检失败只回复，不写真源、不生成 PR', withDir(async (dir) => {
  const out = await run(handleSubmission, dir, submitBody(), { fetchImpl: fakeFetch({ archived: true }) });
  assert.equal(out.prTitle, undefined);
  assert.ok(out.reply.includes('归档'));
  assert.equal(fs.existsSync(path.join(dir, ...FILE)), false);
}));

test('重复投稿：无变化不建 PR；星数变化不算变化；改自荐语为 update 并保留讨论帖与上架时间', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody());
  const invites = { discord_invite_url: 'https://discord.gg/Test-2', qq_group_url: 'https://qm.qq.com/q/Test_1' };
  const bound = {
    ...read(dir), discussion_repo: 'o/r', discussion_number: 3, discussion_url: 'https://github.com/o/r/discussions/3',
    pin: { pin_tier: 'sponsor', pin_order: 1, pin_until: '2027-02-01T00:00:00Z' },
    ...invites,
  };
  fs.writeFileSync(path.join(dir, ...FILE), JSON.stringify(bound));

  const same = await run(handleSubmission, dir, submitBody(), { fetchImpl: fakeFetch({ stars: 999 }), nowMs: NOW + 86_400_000 });
  assert.equal(same.prTitle, undefined);
  assert.ok(same.reply.includes('没有变化'));
  assert.equal(fs.readFileSync(path.join(dir, ...FILE), 'utf8'), JSON.stringify(bound));

  const upd = await run(handleSubmission, dir, submitBody({ maker_note: '新自荐。' }), { author: 'mallory', nowMs: NOW + 86_400_000 });
  assert.equal(upd.action, 'update');
  assert.ok(upd.prBody.includes('不是原投稿人'), '非作者的更新在 PR 里提示维护者');
  const src = read(dir);
  assert.equal(src.maker_note, '新自荐。');
  assert.equal(src.discussion_number, 3);
  for (const [key, url] of Object.entries(invites)) assert.equal(src[key], url);
  assert.equal(src.launched_at, '2027-01-15T00:00:00Z');
  assert.equal(src.submitted_by, 'acme');
}));

test('置顶档只记天数（合并发布时才计时）并提示核对赞助；坑位满时只回复', withDir(async (dir) => {
  const out = await run(handleSubmission, dir, submitBody({ launch_tier: 'spotlight-7d — x' }));
  assert.deepEqual(read(dir).pin, { pin_days: 7, pin_tier: 'sponsor', pin_order: 1 });
  assert.ok(out.prBody.includes('从合并发布时开始计时'));
  assert.ok(out.prBody.includes('赞助凭证'));

  for (let i = 1; i <= 4; i++) {
    fs.writeFileSync(path.join(dir, 'acme', `app${i}.json`), JSON.stringify({ ...read(dir), id: `acme/app${i}`, repo: `app${i}`, pin: { pin_until: '2027-02-01T00:00:00Z', pin_tier: 'sponsor', pin_order: i } }));
  }
  fs.rmSync(path.join(dir, ...FILE));
  const full = await run(handleSubmission, dir, submitBody({ launch_tier: 'spotlight-7d — x' }));
  assert.equal(full.prTitle, undefined);
  assert.ok(full.reply.includes('坑位已满'));
}));

test('非所有者申请下架 / 恢复走 PR，等维护者合并', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody({ launch_tier: 'spotlight-7d — x' }));
  const down = await run(handleDelist, dir, delistBody('delist'), { author: 'mallory' });
  assert.equal(down.prTitle, 'launch: delist HyperTerm (acme/hyper-term)');
  assert.equal(down.commitMsg, undefined);
  assert.ok(down.prBody.includes('Closes #7') && down.prBody.includes('暂停') && down.prBody.includes('不是原投稿人'));
  assert.deepEqual(read(dir).delisted, { at: '2027-01-15T00:00:00Z', by: 'mallory' });
}));

test('维护者下架的条目，所有者不能自助恢复', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody());
  await run(handleDelist, dir, delistBody('delist'), { author: 'maint' });
  const up = await run(handleDelist, dir, delistBody('relist'));
  assert.equal(up.commitMsg, undefined);
  assert.ok(up.prBody.includes('不能自助恢复'));
}));

test('所有者自助下架 → 直接生效、置顶暂停；自助恢复须体检通过，沿用原数据与置顶', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody({ launch_tier: 'spotlight-7d — x' }));
  const before = read(dir);

  const down = await run(handleDelist, dir, delistBody('delist', '暂停维护'));
  assert.equal(down.prTitle, undefined);
  assert.equal(down.commitMsg, 'launch: delist HyperTerm (acme/hyper-term) by author @acme (#7)');
  assert.ok(down.reply.includes('已下架') && down.reply.includes('置顶已暂停'));
  const delisted = read(dir);
  assert.deepEqual(delisted.delisted, { at: '2027-01-15T00:00:00Z', by: 'acme', by_owner: true, note: '暂停维护' });
  assert.deepEqual(delisted.pin, { pin_days: 7, pin_tier: 'sponsor', pin_order: 1 });
  const { entries, errors } = loadAndValidateSources(dir, { nowMs: NOW });
  assert.deepEqual(errors, []);
  const manifest = buildManifest({ entries, nowMs: NOW, allowPlaceholderDiscussion: true });
  assert.deepEqual(manifest.items, []);
  assert.deepEqual(validateLaunchpad(manifest), []);

  assert.ok((await run(handleDelist, dir, delistBody('delist'))).reply.includes('已是下架状态'));

  const blocked = await run(handleDelist, dir, delistBody('relist'), { fetchImpl: fakeFetch({ archived: true }) });
  assert.equal(blocked.prTitle, undefined);
  assert.equal(blocked.commitMsg, undefined);
  assert.ok(read(dir).delisted, '体检失败不改真源');

  const up = await run(handleDelist, dir, delistBody('relist'));
  assert.equal(up.action, 'relist');
  assert.equal(up.commitMsg, 'launch: relist HyperTerm (acme/hyper-term) by author @acme (#7)');
  assert.deepEqual(read(dir).pin, { pin_days: 7, pin_tier: 'sponsor', pin_order: 1 });
  assert.ok(up.reply.includes('已恢复上架'));
  const relisted = read(dir);
  assert.equal(relisted.delisted, undefined);
  assert.equal(relisted.launched_at, before.launched_at);
}));

test('已下架条目再投稿即重新上架', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody());
  await run(handleDelist, dir, delistBody('delist'));
  const out = await run(handleSubmission, dir, submitBody({ maker_note: '回来了。' }));
  assert.equal(out.action, 'relist');
  assert.equal(read(dir).delisted, undefined);
  assert.equal(read(dir).maker_note, '回来了。');
}));

test('下架申请：条目不存在、仓库地址无效只回复', withDir(async (dir) => {
  assert.ok((await run(handleDelist, dir, delistBody('delist'))).reply.includes('没有这个作品'));
  const bad = form(DELIST_FORM_HEADINGS, { repo_url: 'http://nope', action: 'delist — x' });
  assert.ok((await run(handleDelist, dir, bad)).reply.includes('无法识别'));
}));

test('组织仓库：公开成员可自助下架，非成员走 PR', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody());
  const orgFetch = (member) => async (url) =>
    String(url).includes('/public_members/') ? { ok: member, status: member ? 204 : 404, json: async () => null } : fakeFetch()(url);
  const pr = await run(handleDelist, dir, delistBody('delist'), { author: 'bob', fetchImpl: orgFetch(false) });
  assert.ok(pr.prTitle && !pr.commitMsg);
  fs.writeFileSync(path.join(dir, ...FILE), JSON.stringify({ ...read(dir), delisted: undefined }));
  const direct = await run(handleDelist, dir, delistBody('delist'), { author: 'bob', fetchImpl: orgFetch(true) });
  assert.equal(direct.commitMsg, 'launch: delist HyperTerm (acme/hyper-term) by author @bob (#7)');
  assert.equal(read(dir).delisted.by_owner, true);
  const up = await run(handleDelist, dir, delistBody('relist'), { author: 'bob', fetchImpl: orgFetch(true) });
  assert.ok(up.commitMsg, '作者自己下架的可以自助恢复');
}));

test('No-Claude（MITNC-1.0）投稿通过体检生成 PR，并在 PR 正文提醒维护者人工核对', withDir(async (dir) => {
  const mitncFetch = fakeFetch({ license: { spdx_id: 'NOASSERTION' }, licenseText: MITNC });
  const out = await run(handleSubmission, dir, submitBody(), { fetchImpl: mitncFetch });
  assert.equal(out.action, 'add');
  assert.equal(read(dir).license, 'MITNC-1.0');
  assert.ok(out.prBody.includes('No-Claude'), 'PR 正文应提醒维护者人工核对');
  assert.ok(out.prBody.includes('合并前请核对'));
  assert.ok(out.reply.includes('No-Claude'));
}));

test('作者自助下架后将协议改为 No-Claude 再申请恢复：不得直推 main，须走 PR 核对并更新 license', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody());
  assert.equal(read(dir).license, 'MIT');
  await run(handleDelist, dir, delistBody('delist'));
  const mitncFetch = fakeFetch({ license: { spdx_id: 'NOASSERTION' }, licenseText: MITNC });
  const up = await run(handleDelist, dir, delistBody('relist'), { fetchImpl: mitncFetch });
  assert.equal(up.commitMsg, undefined, 'No-Claude 恢复不得绕过人工审核直推 main');
  assert.ok(up.prTitle, '应生成 PR 等待维护者合并');
  assert.ok(up.prBody.includes('No-Claude'), 'PR 正文须提醒人工核对');
  assert.equal(read(dir).license, 'MITNC-1.0', '恢复时须同步更新真源中的协议字段');
}));

test('上游只识别 MIT 时，更新、置顶和带资料恢复仍检查附加限制', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody());
  const opts = { fetchImpl: fakeFetch({ licenseText: 'SPDX-License-Identifier: MIT\n' + MITNC }) };
  const update = await run(handleSubmission, dir, submitBody({ launch_tier: 'spotlight-7d' }), opts);
  assert.equal(update.action, 'update');
  assert.match(update.prBody, /No-Claude/);
  assert.match(update.prBody, /赞助凭证/);
  assert.equal(read(dir).pin.pin_days, 7);
  const down = await run(handleDelist, dir, delistBody('delist'));
  assert.ok(down.commitMsg, '特殊协议作者仍可自助下架');
  const restored = await run(handleSubmission, dir, submitBody({ maker_note: '重新上架' }), opts);
  assert.equal(restored.action, 'relist');
  assert.match(restored.prBody, /No-Claude/);
  assert.equal(restored.commitMsg, undefined);
  assert.equal(read(dir).pin.pin_days, 7);
  assert.equal(read(dir).pin.pin_until, undefined);
}));

test('作者与组织公开成员恢复时，同样检查普通标识下的附加条款和未取得的正文', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody({ launch_tier: 'spotlight-7d' }));
  await run(handleDelist, dir, delistBody('delist'));
  const before = read(dir);
  for (const author of ['acme', 'bob']) {
    for (const licenseText of [MITNC, null]) {
      const fetchImpl = async (url) => url.includes('/public_members/')
        ? new Response(null, { status: 204 }) : fakeFetch({ licenseText })(url);
      const up = await run(handleDelist, dir, delistBody('relist'), { author, fetchImpl, write: false });
      assert.equal(up.commitMsg, undefined);
      assert.match(up.prBody, licenseText ? /MITNC-1.0/ : /未取得 LICENSE/);
      assert.match(up.reply, /人工/);
    }
  }
  assert.deepEqual(read(dir), before);
}));

test('原协议为 No-Claude 时，移除限制也须复核，自助和带资料恢复均提示变化', withDir(async (dir) => {
  await run(handleSubmission, dir, submitBody(), { fetchImpl: fakeFetch({ licenseText: MITNC }) });
  await run(handleDelist, dir, delistBody('delist'));
  for (const [handler, body] of [[handleSubmission, submitBody()], [handleDelist, delistBody('relist')]]) {
    const out = await run(handler, dir, body, { write: false });
    assert.equal(out.action, 'relist');
    assert.equal(out.commitMsg, undefined);
    assert.match(out.prBody, /原协议.*MITNC-1.0.*No-Claude.*MIT/);
    assert.match(out.reply, /人工核对协议变更/);
  }
  assert.ok(read(dir).delisted);
}));

test('Gitea 与 Codeberg 多协议顺序不影响审核，未知混合授权不得建 PR', withDir(async (dir) => {
  for (const host of ['gitea.com', 'codeberg.org']) {
    const repo_url = 'https://' + host + '/acme/hyper-term';
    const body = (action) => form(DELIST_FORM_HEADINGS, { repo_url, action });
    const opts = (licenses) => ({ fetchImpl: fakeFetch({ licenses }) });
    await run(handleSubmission, dir, submitBody({ repo_url, launch_tier: 'spotlight-7d' }), opts(['MIT']));
    await run(handleDelist, dir, body('delist'));
    for (const licenses of [['MIT', 'LicenseRef-MITNC-1.0'], ['MITNC-1.0', 'MIT']]) {
      const up = await run(handleDelist, dir, body('relist'), { ...opts(licenses), write: false });
      assert.equal(up.commitMsg, undefined);
      assert.match(up.prBody, /MITNC-1.0/);
    }
    const blocked = await run(handleDelist, dir, body('relist'), opts(['MIT', 'Proprietary']));
    assert.equal(blocked.commitMsg, undefined);
    assert.equal(blocked.prTitle, undefined);
    assert.match(blocked.reply, /闭源/);
    const ok = await run(handleDelist, dir, body('relist'), opts(['MIT']));
    assert.equal(ok.commitMsg, undefined);
    assert.match(ok.prBody, /核对申请人身份/);
  }
}));

test('闭源试用、歧义声明、读文件失败均停在 Issue，不改真源', withDir(async (dir) => {
  const bad = [
    'Proprietary EULA. Permission is hereby granted, free of charge, for a 30-day trial only. Claude is supported. Redistribution is prohibited.',
    'SPDX-License-Identifier: LicenseRef-MITNC-1.0-Commercial',
    'SPDX-License-Identifier: LicenseRef-No-Claude OR LicenseRef-Proprietary',
    'SPDX-License-Identifier: LicenseRef-No-Claude\nSPDX-License-Identifier: MIT',
  ];
  for (const licenseText of bad) {
    const out = await run(handleSubmission, dir, submitBody(), {
      fetchImpl: fakeFetch({ license: { spdx_id: 'NOASSERTION' }, licenseText }),
    });
    assert.equal(out.prTitle, undefined);
    assert.equal(out.commitMsg, undefined);
    assert.match(out.reply, /协议/);
    assert.equal(fs.existsSync(path.join(dir, ...FILE)), false);
  }
  await run(handleSubmission, dir, submitBody());
  await run(handleDelist, dir, delistBody('delist'));
  const before = read(dir);
  const fetchImpl = (url) => url.endsWith('/license') ? new Response(null, { status: 403 }) : fakeFetch()(url);
  const out = await run(handleDelist, dir, delistBody('relist'), { fetchImpl });
  assert.equal(out.commitMsg, undefined);
  assert.equal(out.prTitle, undefined);
  assert.match(out.reply, /协议文件读取失败/);
  assert.deepEqual(read(dir), before);
}));

for (const host of ['github.com', 'gitlab.com', 'codeberg.org', 'gitea.com']) {
  test(host + ' 多文件投稿和恢复检查全部声明，GitHub 身份仅在本平台有效', withDir(async (dir) => {
    const repo_url = 'https://' + host + '/acme/hyper-term';
    const coord = parseRepoUrl(repo_url);
    const delist = (action) => form(DELIST_FORM_HEADINGS, { repo_url, action });
    const options = (files) => ({ fetchImpl: fakeFetch({ files, licenses: ['MIT'] }) });
    const good = options({ 'CoPyInG.Md': MIT_TEXT });
    const special = options({ LICENSE: MIT_TEXT, 'LICENSE.md': '# SPDX-License-Identifier: LicenseRef-MITNC-1.0' });
    const added = await run(handleSubmission, dir, submitBody({ repo_url, launch_tier: 'spotlight-7d' }), good);
    assert.equal(added.action, 'add', added.reply);
    assert.doesNotMatch(added.prBody, /No-Claude/);
    const update = await run(handleSubmission, dir, submitBody({ repo_url }), { ...special, write: false });
    assert.equal(update.action, 'update');
    assert.match(update.prBody, /MITNC-1.0/);
    const delisted = await run(handleDelist, dir, delist('delist'), good);
    assert.equal(Boolean(delisted.commitMsg), coord.forge === 'github');
    const down = () => loadAndValidateSources(dir, { nowMs: NOW }).entries[0].data;
    const before = down();
    assert.equal(before.id, deriveId(coord));
    assert.equal(Boolean(before.delisted.by_owner), coord.forge === 'github');
    assert.equal(before.pin.pin_days, 7);
    for (const [opts, expected] of [
      [special, 'review'],
      [options({ LICENSE: MIT_TEXT, 'LICENSE-NO-CLAUDE': 'No rights are granted to Anthropic.' }), 'review'],
      [options({ LICENSE: MIT_TEXT, 'LICENSE-MITNC': MITNC }), 'review'],
      [options({ LICENSE: MIT_TEXT, 'LICENSE.no-claude.md': MITNC }), 'review'],
      [options({ license: MIT_TEXT + '\nUse by Anthropic or Claude is prohibited.' }), 'review'],
      [options({ LICENSE: MIT_TEXT + '\nUse is subject to supplemental terms.' }), 'review'],
      [options({ LICENSE: MIT_TEXT, 'COPYING.LESSER': 'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007' }), 'reject'],
      [options({ LICENSE: MIT_TEXT, 'LICENCE-Extra.txt': 'Trial use only.' }), 'reject'],
      [options({ LICENSE: 'See LICENSE.md for the terms.', 'LICENSE.md': MITNC }), 'review'],
      [options({ LICENSE: MIT_TEXT + '\nAnthropic, PBC may not use this software.' }), 'review'],
      [options({ LICENSE: 'Please sign in to read this file.' }), 'review'],
      [options({ LICENSE: MIT_TEXT, 'LICENCE.txt': 'SPDX-License-Identifier: Apache-2.0' }), 'reject'],
      [options({ LICENSE: MIT_TEXT, COPYING: 'SPDX-License-Identifier: MIT\nThis software is proprietary.' }), 'reject'],
    ]) {
      const up = await run(handleDelist, dir, delist('relist'), { ...opts, write: false });
      assert.equal(up.commitMsg, undefined);
      if (expected === 'review') assert.match(up.prBody, /人工核对/);
      else {
        assert.equal(up.prTitle, undefined);
        assert.match(up.reply, /协议/);
      }
      const label = await handleDiscussionLabel({ entry: before, actor: 'maint', authorized: true, hasLabel: false, ...opts });
      assert.equal(label.action, 'none');
      assert.equal(label.next, undefined);
      assert.equal(label.wantLabel, true);
    }
    assert.deepEqual(down(), before);
    const restored = await run(handleDelist, dir, delist('relist'), good);
    assert.equal(Boolean(restored.commitMsg), coord.forge === 'github', restored.reply);
    if (coord.forge !== 'github') assert.match(restored.prBody, /核对申请人身份/);
    const label = await handleDiscussionLabel({ entry: before, actor: 'maint', authorized: true, hasLabel: false, ...good });
    assert.equal(label.action, 'relist');
    assert.deepEqual(down().pin, before.pin);
    assert.equal(down().delisted, undefined);
  }));
}

test('GitLab 子组从投稿到恢复沿用同一真源，自托管同名 ID 不得覆盖', withDir(async (dir) => {
  const repo_url = 'https://gitlab.com/gitlab.example.org/team/sub/tool';
  const other = 'https://gitlab.example.org/team/sub/tool';
  const added = await run(handleSubmission, dir, submitBody({ repo_url }));
  assert.equal(added.action, 'add', added.reply);
  const id = deriveId(parseRepoUrl(repo_url));
  const schema = JSON.parse(fs.readFileSync(new URL('../schema/launchpad.schema.json', import.meta.url), 'utf8'));
  const idPattern = schema.$defs.item.properties.id.pattern;
  assert.match(id, new RegExp(idPattern));
  assert.equal(deriveId(parseRepoUrl(other)), id);
  const readEntry = () => JSON.parse(fs.readFileSync(path.join(dir, 'gitlab/gitlab.example.org/team/sub/tool.json')));
  const before = readEntry();
  const delist = (url, action) => form(DELIST_FORM_HEADINGS, { repo_url: url, action });
  for (const blocked of [
    await run(handleSubmission, dir, submitBody({ repo_url: other })),
    await run(handleDelist, dir, delist(other, 'delist')),
  ]) {
    assert.equal(blocked.prTitle, undefined);
    assert.equal(blocked.commitMsg, undefined);
    assert.match(blocked.reply, /绑定其他仓库/);
  }
  assert.deepEqual(readEntry(), before);
  await run(handleDelist, dir, delist(repo_url, 'delist'));
  const up = await run(handleDelist, dir, delist(repo_url, 'relist'), {
    fetchImpl: fakeFetch({ files: { LICENSE: MIT_TEXT, 'NO-CLAUDE.md': 'Anthropic must not use this code.' } }),
  });
  assert.match(up.prBody, /MITNC-1.0/);
  assert.equal(up.commitMsg, undefined);
  assert.equal(readEntry().license, 'MITNC-1.0');
  assert.deepEqual(loadAndValidateSources(dir).errors, []);
}));

test('旧记录里的同名用户、代投稿人和 by_owner 均不能证明第三方托管源身份', withDir(async (dir) => {
  const repo_url = 'https://codeberg.org/acme/hyper-term';
  const opts = { fetchImpl: fakeFetch({ licenses: ['MIT'] }) };
  await run(handleSubmission, dir, submitBody({ repo_url }), opts);
  const file = path.join(dir, 'codeberg/acme/hyper-term.json');
  const entry = JSON.parse(fs.readFileSync(file));
  entry.delisted = { at: '2027-01-16T00:00:00Z', by: 'acme', by_owner: true };
  fs.writeFileSync(file, JSON.stringify(entry));
  const up = await run(handleDelist, dir, form(DELIST_FORM_HEADINGS, { repo_url, action: 'relist' }), opts);
  assert.equal(up.commitMsg, undefined);
  assert.match(up.prBody, /核对申请人身份/);
}));
