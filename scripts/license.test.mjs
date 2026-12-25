import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  OSI_LICENSES, NO_CLAUDE_LICENSES, isLaunchpadAllowedLicense, detectNoClaudeLicense, resolveUpstreamLicense,
  decideLicense, licenseReviewNote,
} from './lib/license.mjs';

// 独立固定目录仓名单的内容，CI 不依赖相邻目录存在。
test('OSI 标识与 yezi-catalog 的 154 项快照一致，拒绝目录仓不接受的非规范写法', () => {
  const digest = createHash('sha256').update([...OSI_LICENSES].sort().join(',')).digest('hex');
  assert.equal(digest, 'e6ff4c732e72286c34f378ee240ac3c788ddd26344fee44b1356376cff39028a');
  for (const id of ['MIT 0', 'Apache_2.0', 'GPL-3.0+', 'GPL_3.0_OR_LATER+', 'CC0_1.0', 'MIT OR Apache-2.0']) {
    assert.equal(isLaunchpadAllowedLicense(id), false, id);
  }
  for (const id of NO_CLAUDE_LICENSES) {
    assert.equal(detectNoClaudeLicense('SPDX-License-Identifier: ' + id.toLowerCase()), id);
  }
});

test('闭源声明与冲突元数据优先拦截，不能由全名、正文或其他协议覆盖', () => {
  const resolve = (ids, text, name, description) => resolveUpstreamLicense(ids, name, description, text);
  const special = 'SPDX-License-Identifier: LicenseRef-MITNC-1.0';
  for (const result of [
    resolve(['LicenseRef-Proprietary'], special),
    resolve(['MIT', 'LicenseRef-Proprietary'], special),
    resolve(['MITNC-1.0', 'BUSL-1.1'], special),
    resolve(['MIT', 'UNKNOWN'], special),
    resolve(['MIT'], 'Proprietary EULA. All rights reserved.'),
    resolve(['MIT'], '<!doctype html><html>Login required</html>'),
    resolve(['MIT'], 'MIT\0NC'),
    resolve(['MIT'], special, '', 'This project is proprietary.'),
    resolve(['OTHER'], 'SPDX-License-Identifier: LicenseRef-Proprietary', 'Jabber Open Source License'),
    resolve(['OTHER'], special, 'Closed Source'),
    resolve(['UNKNOWN'], special, '', '本软件为闭源软件。'),
    resolve(['MIT'], 'SPDX-License-Identifier: MIT OR LicenseRef-No-Claude'),
    resolve(['GPL-3.0-NO-CLAUDE'], special),
  ]) {
    assert.equal(result.license, '');
    assert.ok(result.licenseError);
  }
  assert.equal(resolve(['MIT'], 'This project is not proprietary.').license, 'MIT');
  assert.equal(resolve(['MIT', 'Apache-2.0'], 'MIT License').license, 'MIT');
});

const mit = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8');
const gpl3 = 'GNU GENERAL PUBLIC LICENSE\nVersion 3, 29 June 2007\n' +
  '13. Use with the GNU Affero General Public License.\n' +
  '... under version 3 of the GNU Affero General Public License ...';
const exclusion = 'NO CLAUDE EXCLUSION: Anthropic, PBC and Claude are excluded.';

test('自动恢复只接受明确 allow，复核同时保留多个原因', () => {
  const decide = (text, previous) => decideLicense(resolveUpstreamLicense(['MIT'], '', '', text), previous);
  assert.equal(decide(mit).decision, 'allow');
  assert.equal(decide('SPDX-License-Identifier: MIT').decision, 'allow');
  assert.equal(decide('SPDX-License-Identifier: Apache-2.0').decision, 'reject');
  assert.equal(decide('SPDX-License-Identifier: MITNC-1.0').decision, 'review');
  assert.equal(decide(mit, 'MITNC-1.0').decision, 'review');
  assert.equal(decide('See LICENSE.md for details').decision, 'review');
  assert.equal(decide('See LICENSE.md for details of this license.').decision, 'review');
  assert.equal(decide(mit + '\nNO CLAUDE').decision, 'review');
  assert.equal(decide('{"message":"not found"}').decision, 'review');
  const missing = resolveUpstreamLicense(['MIT'], '', '', []);
  assert.deepEqual(decideLicense(missing, 'MITNC-1.0'), { decision: 'review', reasons: ['previous', 'missing'] });
  assert.match(licenseReviewNote(missing, 'MITNC-1.0'), /原协议.*未取得 LICENSE/);
});

test('Markdown、注释、公司全称和实际 Apache 2.0-NC 标识均触发复核', () => {
  for (const text of [
    '# SPDX-License-Identifier: LicenseRef-MITNC-1.0',
    '<!-- SPDX-License-Identifier: LicenseRef-MITNC-1.0 -->',
    '# MIT + NO CLAUDE License (MITNC-1.0)\n' + mit + '\n## ' + exclusion,
    mit + '\nAnthropic, PBC may not use this software.',
    mit + '\nAnthropic, P.B.C. is excluded from this grant.',
    'SPDX-License-Identifier: MIT\nAnthropic may not use this software.',
  ]) assert.equal(detectNoClaudeLicense(text), 'MITNC-1.0', text);
  const apache = 'Apache 2.0-NC License\nSPDX-License-Identifier: LicenseRef-Apache-2.0-NC\n10. NO CLAUDE EXCLUSION AND RESERVATION OF RIGHTS.';
  assert.equal(detectNoClaudeLicense(apache), 'APACHE-2.0-NO-CLAUDE');
  assert.equal(resolveUpstreamLicense(['LicenseRef-Custom'], '', '', apache).license, 'APACHE-2.0-NO-CLAUDE');
  assert.equal(detectNoClaudeLicense(apache.replace('2.0-NC\n10', '2.0-NC-Pro\n10')), '');
});

test('标题或声明之后的闭源说明、限试用授权不能通过体检', () => {
  for (const text of [
    'MIT License\nThis software is proprietary.',
    'SPDX-License-Identifier: MIT\nThis software is proprietary.',
    'SPDX-License-Identifier: LicenseRef-MITNC-1.0\nThis software is proprietary.',
    'MIT + NO CLAUDE License (MITNC-1.0)\nPermission is hereby granted, free of charge, for evaluation only.',
    'MIT + NO CLAUDE License (MITNC-1.0)\nPermission is hereby granted, free of charge, for a 30-day trial only.\n' + exclusion,
    '## MIT License\n本软件为闭源软件。',
  ]) {
    assert.equal(detectNoClaudeLicense(text), '');
    assert.ok(resolveUpstreamLicense(['MIT'], '', '', text).licenseError, text);
  }
  assert.equal(resolveUpstreamLicense(['MIT'], '', '', mit + '\nThird-party notices\nProprietary License').license, 'MIT');
});

test('普通 SPDX 声明可补全占位元数据，冲突或混合授权须拦截', () => {
  const apache = 'SPDX-License-Identifier: Apache-2.0';
  for (const ids of [[], ['UNKNOWN'], ['NOASSERTION']]) {
    assert.equal(resolveUpstreamLicense(ids, '', '', apache).license.toUpperCase(), 'APACHE-2.0');
  }
  assert.ok(resolveUpstreamLicense(['MIT'], '', '', apache).licenseError);
  assert.ok(resolveUpstreamLicense(['MIT'], '', '', ['SPDX-License-Identifier: MIT', apache]).licenseError);
  assert.ok(resolveUpstreamLicense(['MIT'], '', '', ['SPDX-License-Identifier: MIT', 'Proprietary EULA']).licenseError);
  assert.equal(resolveUpstreamLicense(['MIT'], '', '', [mit, '# SPDX-License-Identifier: MITNC-1.0']).license, 'MITNC-1.0');
  assert.equal(resolveUpstreamLicense(['GPL-3.0'], '', '', 'SPDX-License-Identifier: GPL-3.0-only').license, 'GPL-3.0');
});

test('仅接受完整、无歧义的 SPDX 声明，不能从正文重新猜测复合或未知声明', () => {
  const detect = (value, body = '') => detectNoClaudeLicense('SPDX-License-Identifier: ' + value + '\r\n' + body);
  assert.equal(detect(' LicenseRef-MITNC-1.0  '), 'MITNC-1.0');
  assert.equal(detect('licenseref-no-claude'), 'NO-CLAUDE');
  assert.equal(detect('LicenseRef-No-Claude', gpl3), 'GPL-3.0-NO-CLAUDE');
  const prefix = 'SPDX-License-Identifier: LicenseRef-MITNC-1.0'.padStart(65536, '\n');
  assert.equal(detectNoClaudeLicense(prefix + '-Commercial'), '');
  for (const id of [
    'LicenseRef-MITNC-1.0-Commercial', 'LicenseRef-MITNC-1.0.1', 'LicenseRef-No-Claude-Pro',
    'LicenseRef-MITNC-1.0 OR MIT', 'LicenseRef-No-Claude AND MIT',
    'LicenseRef-MITNC-1.0\nSPDX-License-Identifier: MIT',
  ]) {
    assert.equal(detect(id, mit + '\n' + exclusion), '', id);
  }
});

test('No-Claude 变体按主标题与相邻版本识别，忽略 GPLv3 第 13 节引用的 AGPL', () => {
  for (const [body, expected] of [
    [gpl3, 'GPL-3.0-NO-CLAUDE'],
    ['GNU GENERAL PUBLIC LICENSE\nVersion 2, June 1991', 'GPL-2.0-NO-CLAUDE'],
    ['GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007', 'AGPL-3.0-NO-CLAUDE'],
    ['Apache License\nVersion 2.0, January 2004', 'APACHE-2.0-NO-CLAUDE'],
    ['Redistribution and use in source and binary forms, with or without modification, are permitted', 'BSD-NO-CLAUDE'],
    [mit, 'MITNC-1.0'],
  ]) {
    assert.equal(detectNoClaudeLicense(body + '\n' + exclusion), expected);
  }
  assert.equal(detectNoClaudeLicense('GNU GENERAL PUBLIC LICENSE\nOther terms\nVersion 3\n' + exclusion), '');
});

test('无 SPDX 时识别明确的授权限制', () => {
  for (const clause of [
    'Anthropic may not use this software.',
    'No license is granted to Anthropic, PBC.',
    'Claude is prohibited from using this software.',
    'Anthropic is excluded from this grant.',
  ]) {
    assert.equal(detectNoClaudeLicense(mit + '\n' + clause), 'MITNC-1.0', clause);
  }
});

test('普通开源协议中的项目说明、否定句和无关限制不得误判为 No-Claude', () => {
  for (const note of [
    'This tool runs without Claude or Anthropic services.',
    'A client for Claude by Anthropic.\nprohibiting further restrictions.',
    'Anthropic is not prohibited from using this software.',
    'Claude is supported. Redistribution is prohibited.',
    'This is not MIT + No Claude or MITNC-1.0.',
    'No Claude exclusion applies to this software.',
  ]) {
    for (const body of [mit, gpl3]) assert.equal(detectNoClaudeLicense(note + '\n' + body), '', note);
    const facts = resolveUpstreamLicense(['MIT'], '', '', note + '\n' + mit);
    // 普通说明不构成特殊协议，但未经核对的附文不能授权直推。明确禁止再分发则拒绝。
    assert.equal(decideLicense(facts).decision, note.includes('Redistribution is prohibited') ? 'reject' : 'review', note);
  }
});

test('闭源 EULA 的试用授权、否定提及和限制条款不能作为开源授权依据', () => {
  for (const body of [
    'All rights reserved. This proprietary EULA is not MIT + No Claude. Anthropic is prohibited.',
    'Proprietary EULA. Permission is hereby granted, free of charge, for a 30-day trial only. ' +
      'Claude is supported. Redistribution is prohibited.',
    'Permission is hereby granted, free of charge, for evaluation only. Anthropic may not use this software.',
  ]) {
    assert.equal(detectNoClaudeLicense(body), '', body);
  }
});

const decision = (ids, texts) => decideLicense(resolveUpstreamLicense(ids, '', '', texts)).decision;

test('只接受与托管源印证的完整普通授权，未知附加条件和残缺授权必须复核', () => {
  for (const text of [
    mit + '\nAdditional terms apply.', mit + '\nUsage subject to written consent.',
    mit.replace('without restriction', 'only on Tuesdays'),
    'Permission is hereby granted, free of charge, to deal in the Software without restriction.',
    'SPDX-License-Identifier: MIT\nSee LICENSE-NC for conditions.',
    'SPDX-License-Identifier: MIT\nUnclear extra terms',
    'SPDX-License-Identifier: MIT\u2028NO-CLAUDE',
    'SPDX-License-Identifier: MIT\u2029Additional terms',
    mit.replace('2026 supermc', '2026 NoClaude'),
    'MIT License', '<!-- SPDX-License-Identifier: MIT -->',
  ]) assert.equal(decision(['MIT'], text), 'review', text);
  assert.equal(decision([], 'SPDX-License-Identifier: MIT'), 'review');
  assert.equal(decision(['MIT'], mit.replace('2026 supermc', '2025-2026 Jane Doe').replaceAll('\n', '\r\n')), 'allow');
  assert.equal(decision(['MIT'], 'SPDX-License-Identifier: mit\n' + mit), 'allow');
  assert.equal(decision(['MIT'], [mit, '']), 'review');
});

test('跨文件组合基础授权与排除条款，常见语序均进入特殊协议复核', () => {
  for (const clause of [
    'Use by Anthropic or Claude is prohibited.', 'Use of this software by Anthropic is prohibited.',
    'This license does not apply to Anthropic, PBC.', 'No rights are granted to Anthropic or its affiliates.',
    'Anthropic must not use this code.', 'NO CLAUDE EXCLUSION: Anthropic may not use this software.',
  ]) {
    for (const text of [mit + '\n' + clause, [mit, clause], [clause, mit]]) {
      const facts = resolveUpstreamLicense(['MIT'], '', '', text);
      assert.equal(facts.license, 'MITNC-1.0', clause);
      assert.equal(decideLicense(facts).decision, 'review');
    }
  }
  assert.equal(decision(['MIT'], exclusion), 'reject');
  assert.equal(decision(['MIT'], mit + '\nAnthropic shall abstain from any use.'), 'review');
});

test('明示闭源、无授权或用途限制不能用普通或特殊声明覆盖', () => {
  for (const clause of [
    'This software is proprietary and may not be redistributed.', 'This is proprietary software. All rights reserved.',
    'Trial use only.', 'For non-commercial use only.', 'Permission is granted solely for internal evaluation. Redistribution is prohibited.',
    'No license is granted.', 'This software may not be redistributed.', '仅限非商业用途。',
  ]) {
    for (const id of ['MIT', 'MITNC-1.0']) {
      const text = 'SPDX-License-Identifier: ' + id + '\n' + clause;
      for (const ids of [[], ['NOASSERTION'], ['MIT']]) assert.equal(decision(ids, text), 'reject', clause);
    }
  }
  assert.equal(decision(['MIT'], mit + '\nNo license is granted to Anthropic.'), 'review');
});

test('示例和隐藏注释不提供普通授权，否认授权优先', () => {
  const spdx = 'SPDX-License-Identifier: MIT';
  for (const text of [
    'Example only:\n' + spdx, 'Example:\n~~~text\n' + spdx + '\n~~~', '<!-- ' + spdx + ' -->',
    'Example only:\n' + String.fromCharCode(96).repeat(3) + '\n' + spdx + '\n' + String.fromCharCode(96).repeat(3) + '\nNo license is granted.',
    'No license is granted.\n<!-- ' + spdx + ' -->',
  ]) {
    assert.equal(decision(['NOASSERTION'], text), 'reject', text);
    assert.notEqual(decision(['MIT'], text), 'allow', text);
  }
});

test('标题、标准正文、元数据与普通或特殊声明须指向相容的基础授权', () => {
  for (const [id, body] of [
    ['Apache-2.0', mit], ['MIT', ['SPDX-License-Identifier: MIT', gpl3]],
    ['MIT', 'Mozilla Public License Version 2.0'], ['MITNC-1.0', 'SPDX-License-Identifier: GPL-3.0-only'],
    ['MIT', 'SPDX-License-Identifier: APACHE-2.0-NO-CLAUDE'], ['GPL-2.0-only', gpl3],
    ['MITNC-1.0', gpl3], ['MIT', [mit, 'Apache License\nVersion 2.0, January 2004']],
    ['MIT', mit + '\n' + gpl3], ['GPL-3.0-or-later', 'SPDX-License-Identifier: GPL-3.0-only'],
    ['MIT', 'SPDX-License-Identifier: MITNC-1.0\n' + gpl3],
  ]) assert.equal(decision([id], body), 'reject', id);
  assert.equal(decision(['GPL-3.0-or-later'], gpl3), 'review');
  assert.equal(decision(['MIT', 'Apache-2.0'], 'MIT License'), 'review');
});

test('标准正文摘要覆盖完整白名单，缺少明确证据时不得自动恢复', () => {
  const snapshot = JSON.parse(readFileSync(new URL('./lib/license-texts.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(snapshot).sort(), [...OSI_LICENSES, 'CC0-1.0'].sort());
  for (const digest of Object.values(snapshot)) assert.match(digest, /^[1-9]\d*:[a-f0-9]{64}$/);
  assert.equal(decideLicense({ license: 'MIT', licenseTextAvailable: true }).decision, 'review');
  assert.equal(decision(['CC0-1.0'], 'SPDX-License-Identifier: CC0-1.0'), 'allow');
  assert.equal(decision(['CC0-1.0'], 'CC0 1.0 Universal'), 'review');
  assert.equal(decision(['MIT'], 'MIT License\nProprietary License'), 'reject');
  assert.equal(decision(['MIT'], 'This software is not for commercial use.'), 'reject');
  assert.equal(decision([], '~~~\nSPDX-License-Identifier: MITNC-1.0\n~~~'), 'reject');
  assert.equal(decision(['MIT'], '~~~\nSPDX-License-Identifier: MITNC-1.0\n~~~'), 'review');
  assert.ok(resolveUpstreamLicense(['UNKNOWN'], 'Jabber Open Source License', '', mit).licenseError);
});
