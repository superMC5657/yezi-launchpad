import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DELIST_FORM_HEADINGS, handleDelist, handleSubmission, pinDays } from './issue-to-pr.mjs';
import { FORM_HEADINGS } from './verify-submission.mjs';
import { buildManifest, loadAndValidateSources } from './build-launchpad.mjs';
import { validateLaunchpad } from './validate-launchpad.mjs';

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

function fakeFetch({ archived = false, stars = 42 } = {}) {
  return async (url) => {
    const json = String(url).includes('/releases/latest')
      ? { tag_name: 'v0.4.2', published_at: '2027-01-09T00:00:00Z', assets: [{ name: 'hyper.msi' }] }
      : {
          private: false, archived, fork: false, license: { spdx_id: 'MIT' }, stargazers_count: stars, forks_count: 1,
          description: 'GPU terminal', owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
        };
    return { ok: true, status: 200, json: async () => json };
  };
}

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
  const mitnc = 'MIT + NO CLAUDE License (MITNC-1.0)\nPermission is hereby granted, free of charge.\nNO CLAUDE EXCLUSION: Anthropic, PBC and Claude.';
  const mitncFetch = async (url) => {
    const u = String(url);
    if (u.includes('/releases/latest')) {
      return { ok: true, status: 200, json: async () => ({ tag_name: 'v0.4.2', published_at: '2027-01-09T00:00:00Z', assets: [{ name: 'hyper.msi' }] }) };
    }
    if (u.includes('/repos/acme/hyper-term/license')) {
      return { ok: true, status: 200, json: async () => ({ content: Buffer.from(mitnc, 'utf8').toString('base64') }) };
    }
    return {
      ok: true, status: 200,
      json: async () => ({
        private: false, archived: false, fork: false, license: { spdx_id: 'NOASSERTION' }, stargazers_count: 42, forks_count: 1,
        description: 'GPU terminal', owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
      }),
    };
  };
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
  const mitnc = 'MIT + NO CLAUDE License (MITNC-1.0)\nPermission is hereby granted, free of charge.\nNO CLAUDE EXCLUSION: Anthropic, PBC and Claude.';
  const mitncFetch = async (url) => {
    const u = String(url);
    if (u.includes('/releases/latest')) {
      return { ok: true, status: 200, json: async () => ({ tag_name: 'v0.4.2', published_at: '2027-01-09T00:00:00Z', assets: [{ name: 'hyper.msi' }] }) };
    }
    if (u.includes('/repos/acme/hyper-term/license')) {
      return { ok: true, status: 200, json: async () => ({ content: Buffer.from(mitnc, 'utf8').toString('base64') }) };
    }
    return {
      ok: true, status: 200,
      json: async () => ({
        private: false, archived: false, fork: false, license: { spdx_id: 'NOASSERTION' }, stargazers_count: 42, forks_count: 1,
        description: 'GPU terminal', owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
      }),
    };
  };
  const up = await run(handleDelist, dir, delistBody('relist'), { fetchImpl: mitncFetch });
  assert.equal(up.commitMsg, undefined, 'No-Claude 恢复不得绕过人工审核直推 main');
  assert.ok(up.prTitle, '应生成 PR 等待维护者合并');
  assert.ok(up.prBody.includes('No-Claude'), 'PR 正文须提醒人工核对');
  assert.equal(read(dir).license, 'MITNC-1.0', '恢复时须同步更新真源中的协议字段');
}));
