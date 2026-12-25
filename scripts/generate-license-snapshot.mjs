// 用 https://github.com/spdx/license-list-data 的 v3.29.0 本地检出目录离线生成。
// node scripts/generate-license-snapshot.mjs ../license-list-data [--check]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { OSI_LICENSES, decideLicense, resolveUpstreamLicense } from './lib/license.mjs';
import { canonicalLine, licenseFingerprint } from './lib/license-fingerprint.mjs';

const [root, flag] = process.argv.slice(2);
if (!root || (flag && flag !== '--check')) throw new Error('请传入 SPDX 仓库路径，可选 --check 只校验不写入');
const dir = path.resolve(root, 'text');
const target = new URL('./lib/license-texts.json', import.meta.url);
const files = new Map(fs.readdirSync(dir).map((name) => [name.toUpperCase(), name]));
const snapshot = {};
for (const id of [...OSI_LICENSES, 'CC0-1.0'].sort()) {
  const name = files.get(id + '.TXT') || files.get('DEPRECATED_' + id + '.TXT');
  if (!name) throw new Error('缺少 SPDX 标准正文 ' + id);
  const text = fs.readFileSync(path.join(dir, name), 'utf8');
  snapshot[id] = licenseFingerprint(text.split(/\r\n?|\n/).map(canonicalLine).filter(Boolean).join(' '));
  if (flag === '--check') {
    const clause = 'Use by Anthropic or Claude is prohibited.';
    for (const [body, expected] of [
      [text, 'allow'], ['SPDX-License-Identifier: ' + id + '\n' + text, 'allow'],
      [text + '\n' + clause, 'review'], [[text, clause], 'review'],
      [text + '\nAdditional terms apply.', 'review'], [text + '\nThis software is proprietary.', 'reject'],
    ]) {
      const result = resolveUpstreamLicense([id], '', '', body);
      assert.equal(decideLicense(result).decision, expected, id + ' ' + JSON.stringify(result));
    }
  }
}
if (flag === '--check') {
  assert.deepEqual(JSON.parse(fs.readFileSync(target, 'utf8')), snapshot);
  console.log('已核对 ' + Object.keys(snapshot).length + ' 项标准正文及各自的六种判定结果');
} else {
  fs.writeFileSync(target, JSON.stringify(snapshot, null, 2) + '\n');
}
