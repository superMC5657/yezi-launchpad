import { fakeForge as fakeFetch } from './test-fixtures.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findEntryByDiscussion, handleDiscussionLabel } from './discussion-label.mjs';
import { validateLaunchSource } from './build-launchpad.mjs';
import { formatJson } from './lib/shared.mjs';

const NOW = Date.parse('2027-01-15T00:00:00Z');

const entry = (extra = {}) => ({
  id: 'acme/hyper-term', name: 'HyperTerm', owner: 'acme', repo: 'hyper-term', forge: 'github', forge_host: 'github.com',
  icon: '', icon_bg: '', description: 'GPU terminal', maker_note: '重写了渲染管线。',
  maker: { login: 'acme', avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
  category: 'dev', category_name: '开发编程', license: 'MIT', latest_version: 'v0.4.2', platforms: ['windows'],
  launched_at: '2027-01-01T00:00:00Z',
  discussion_repo: 'superMC5657/yezi-launchpad', discussion_number: 3, discussion_url: 'https://github.com/superMC5657/yezi-launchpad/discussions/3',
  ...extra,
});

const run = (e, hasLabel, opts = {}) =>
  handleDiscussionLabel({ entry: e, hasLabel, actor: 'maint', authorized: true, nowMs: NOW, fetchImpl: fakeFetch(), ...opts });

test('维护者贴标签即下架，进行中的置顶暂停为剩余天数', async () => {
  const out = await run(entry({ pin: { pin_until: '2027-02-01T00:00:00Z', pin_tier: 'sponsor', pin_order: 1 } }), true);
  assert.equal(out.action, 'delist');
  assert.deepEqual(out.next.delisted, { at: '2027-01-15T00:00:00Z', by: 'maint' });
  assert.deepEqual(out.next.pin, { pin_tier: 'sponsor', pin_order: 1, pin_days: 17 });
  assert.ok(out.reply.includes('剩余 17 天'));
  assert.deepEqual(validateLaunchSource(out.next), []);
});

test('维护者摘标签：体检通过即恢复，失败则贴回标签', async () => {
  const down = entry({ delisted: { at: '2027-01-10T00:00:00Z', by: 'maint' }, pin: { pin_tier: 'sponsor', pin_order: 1, pin_days: 17 } });
  const up = await run(down, false);
  assert.equal(up.action, 'relist');
  assert.deepEqual(up.next.pin, down.pin, '暂停的置顶原样带回，发布时再计时');
  assert.ok(up.reply.includes('剩余 17 天'));
  assert.equal(up.next.delisted, undefined);
  assert.equal(up.next.launched_at, down.launched_at);

  const blocked = await run(down, false, { fetchImpl: fakeFetch({ archived: true }) });
  assert.equal(blocked.action, 'none');
  assert.equal(blocked.next, undefined);
  assert.equal(blocked.wantLabel, true);
  assert.ok(blocked.reply.includes('已归档'));
});

test('维护者摘标不能替代协议审核，贴回标签并保留暂停的置顶', async () => {
  const down = entry({ delisted: { at: '2027-01-10T00:00:00Z', by: 'maint' }, pin: { pin_tier: 'sponsor', pin_days: 4 } });
  for (const [prior, spdx_id, licenseText] of [
    ['MIT', 'MIT', 'SPDX-License-Identifier: MITNC-1.0'],
    ['MIT', 'MITNC-1.0', 'MIT License'],
    ['MITNC-1.0', 'MIT', 'MIT License'],
    ['MIT', 'MIT', null],
  ]) {
    const original = { ...down, license: prior };
    const snapshot = structuredClone(original);
    const out = await run(original, false, { fetchImpl: fakeFetch({ spdx_id, licenseText }) });
    assert.equal(out.action, 'none');
    assert.equal(out.next, undefined);
    assert.equal(out.wantLabel, true);
    assert.match(out.reply, /人工/);
    assert.match(out.reply, /Issue.*PR/);
    assert.deepEqual(original, snapshot);
  }
  const up = await run(down, false, { fetchImpl: fakeFetch({ spdx_id: 'PostgreSQL', licenseText: 'SPDX-License-Identifier: PostgreSQL' }) });
  assert.equal(up.next.license, 'PostgreSQL');
  assert.deepEqual(up.next.pin, down.pin);
});

test('标签与状态一致时不做任何事', async () => {
  assert.deepEqual(await run(entry(), false), { action: 'none' });
  assert.deepEqual(await run(entry({ delisted: { at: '2027-01-10T00:00:00Z', by: 'm' } }), true), { action: 'none' });
});

test('非维护者改标签被还原', async () => {
  const out = await run(entry(), true, { authorized: false, actor: 'rando' });
  assert.equal(out.action, 'none');
  assert.equal(out.next, undefined);
  assert.equal(out.wantLabel, false);
  assert.ok(out.reply.includes('@rando'));
});

test('按讨论帖编号找条目，只认本仓库的帖子', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lp-dl-'));
  try {
    fs.mkdirSync(path.join(dir, 'acme'));
    fs.writeFileSync(path.join(dir, 'acme', 'hyper-term.json'), formatJson(entry()));
    fs.writeFileSync(path.join(dir, 'acme', 'other.json'), formatJson(entry({ id: 'acme/other', repo: 'other', discussion_repo: 'acme/other', discussion_number: 9 })));
    assert.equal(findEntryByDiscussion(dir, 3, 'supermc5657/YeZi-Launchpad')?.data.id, 'acme/hyper-term');
    assert.equal(findEntryByDiscussion(dir, 9), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
