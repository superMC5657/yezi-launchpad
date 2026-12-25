// 证据分为标准正文（可证明普通授权）、标题/授权片段（仅供排查冲突、推导特殊变体）
// 和限制条款。绝不以“没匹配到限制措辞”作为允许自动恢复的依据。
import { readFileSync } from 'node:fs';
import { canonicalLine, licenseFingerprint } from './license-fingerprint.mjs';

let index;
function standardIndex() {
  if (index) return index;
  const standards = new Map();
  const snapshot = JSON.parse(readFileSync(new URL('./license-texts.json', import.meta.url), 'utf8'));
  for (const [id, digest] of Object.entries(snapshot)) {
    if (!standards.has(digest)) standards.set(digest, []);
    standards.get(digest).push(id);
  }
  const lengths = new Set([...standards.keys()].map((key) => Number(key.split(':')[0])));
  index = { standards, lengths };
  return index;
}

// 以整行为边界剥离一份完整标准正文，余下部分必须单独检查。标准正文内部可能自带
// 多个 SPDX 示例或其他协议的全文。长度索引只用于减少计算，实际匹配须核对完整摘要。
function separateStandard(lines) {
  const { standards, lengths } = standardIndex();
  const normalized = lines.map(canonicalLine);
  const canonical = normalized.filter(Boolean).join(' ');
  const exact = standards.get(licenseFingerprint(canonical));
  if (exact) return { exact, rest: [] };
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!normalized[i]) continue;
    if (lengths.has(canonical.length - offset)) {
      const suffix = standards.get(licenseFingerprint(canonical.slice(offset)));
      if (suffix) return { exact: suffix, rest: lines.slice(0, i) };
    }
    offset += normalized[i].length;
    if (lengths.has(offset)) {
      const prefix = standards.get(licenseFingerprint(canonical.slice(0, offset)));
      if (prefix) return { exact: prefix, rest: lines.slice(i + 1) };
    }
    offset++;
  }
  return { rest: lines };
}

// 只识别标题紧邻的版本，避免把 GPL 第 13 节的 AGPL 引用算作第二份许可。
const titles = [
  [/^GNU (Affero |Lesser |Library )?General Public License\s+Version (\d)(?:\.(\d))?(?=[,\s]|$)/gim,
    ([, kind, major, minor]) => (kind ? kind[0].toUpperCase() : '') + 'GPL-' + major + '.' + (minor || 0)],
  [/^Apache License\s+Version (\d\.\d)(?=[,\s]|$)/gim, ([, v]) => 'APACHE-' + v],
  [/^Mozilla Public License\s+(?:Version |v\.? ?)(\d\.\d)\b/gim, ([, v]) => 'MPL-' + v],
  [/^BSD ([123])-Clause License$/gim, ([, count]) => 'BSD-' + count + '-CLAUSE'],
  [/^CC0 1\.0 Universal$/gim, () => 'CC0-1.0'],
  [/^MIT License$/gim, () => 'MIT'],
];
const mitncTitle = /^MIT[ \t]*\+[ \t]*NO[ -]CLAUDE License(?: \(MITNC-1\.0\))?$/im;

function bodyHints(sample) {
  const hints = new Set();
  for (const [pattern, identify] of titles) {
    for (const match of sample.matchAll(pattern)) hints.add(identify(match));
  }
  const prose = sample.replace(/\s+/g, ' ').toLowerCase();
  if (prose.includes('redistribution and use in source and binary forms, with or without modification, are permitted')) {
    hints.add('BSD');
  }
  const mit = prose.includes('permission is hereby granted, free of charge') &&
    (mitncTitle.test(sample) || /to deal in the (?:software|work) without restriction/.test(prose));
  if (mit) hints.add('MIT');
  return { hints: [...hints], grant: mit || [...hints].some((id) => id !== 'MIT') };
}

const party = /\b(?:anthropic|claude)\b/i;
const exclusionHeading = /^(?:\d+\.[ \t]*)?NO[ -]CLAUDE EXCLUSION(?: AND RESERVATION OF RIGHTS)?(?:[.:]| for Anthropic\b|[ \t]*$)/im;
const denial = /\b(?:prohibited|forbidden|excluded|(?:may|must|shall|does|is) not|no (?:licen[cs]e|rights?|permission))\b/i;
const scope = /\b(?:use|using|copy|modify|distribute|grant|granted|licen[cs]e|rights?|software|code)\b/i;
const negated = /\b(?:not (?:excluded|prohibited|forbidden)|no claude exclusion applies)\b/i;

// 限制按句归属，区分特定对象的排除和全局拒绝授权。允许自然换行。
const globalDenials = [
  /^(?:(?:this|the) (?:software|application|program|project|app|tool|code) is |this is |this )(?:proprietary|closed[- ]source|not for commercial use)\b/i,
  /^(?:proprietary|closed[- ]source)(?: software)?(?: license| EULA)?(?:$|:| and confidential)/i,
  /^(?:本(?:软件|应用|程序|项目)(?:为|是|属于)(?:闭源|专有软件)|(?:闭源|专有)软件许可协议|仅限(?:非商业|试用|内部))/,
  /^no (?:licen[cs]e|rights?|permission) (?:is|are) granted(?: to (?:anyone|anybody|the public))?$/i,
  /^(?:(?:use|redistribution|distribution|commercial use) (?:is |are )?(?:prohibited|forbidden|not (?:allowed|permitted))|(?:this|the) (?:software|code) (?:may|must|shall) not be redistributed)\b/i,
  /(?<!\bnot )\b(?:evaluation|trial|non[- ]?commercial|internal) (?:use |purposes? )?only\b/i,
  /\b(?:solely|only) for (?:internal|non[- ]?commercial|evaluation|trial)\b/i,
];

export function restrictions(text) {
  const sample = text.replace(/\bAnthropic,?[ \t]+P\.?B\.?C\b\.?/gi, 'Anthropic')
    .replace(/^all rights reserved\.[ \t]*/gim, '')
    .replace(/^(?:(?:copyright\b|©)[^\n]*|(?:MIT|Apache|GNU|BSD|Mozilla|PostgreSQL)\b[^\n]*license)\n/gim,
      (line) => line + '\n');
  let excluded = exclusionHeading.test(sample);
  for (const sentence of sample.split(/[.!?;。！；]|\n\s*\n|\n(?=this |the |no license |本|仅限)/i)) {
    const s = sentence.replace(/\s+/g, ' ').trim();
    if (party.test(s) && denial.test(s) && scope.test(s) && !negated.test(s)) excluded = true;
    if (globalDenials.some((rule) => rule.test(s))) return { closed: true };
  }
  return { excluded };
}

function unwrap(line) {
  const stripped = line.replace(/^(?:#{1,6}|\/\/+|\*)[ \t]+/, '');
  for (const [open, close] of [['<!--', '-->'], ['/*', '*/'], ['**', '**'], ['`', '`']]) {
    if (stripped.startsWith(open) && stripped.endsWith(close)) return stripped.slice(open.length, -close.length).trim();
  }
  return stripped;
}

function declarationLines(lines) {
  let fence;
  let example = false;
  const result = [];
  for (const line of lines) {
    const marker = line.match(/^(`{3,}|~{3,})/)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = undefined;
      example = false;
    } else if (!fence && line) {
      if (!example) result.push(line);
      example = /^(?:(?:example|sample)(?: only)?[ :]|示例[：:])/i.test(line);
    }
  }
  return result.join('\n');
}

// 注释中的特殊协议和闭源信号仍须处理。示例、围栏及隐藏的普通 SPDX 不作独立授权。
export function inspectText(text) {
  const raw = text.trim();
  if (raw.includes('\0') || /^<(?:!doctype\s+html|html\b)/i.test(raw)) {
    return { error: '协议文件不是可核对的纯文本' };
  }
  const lines = raw.split(/\r\n?|[\n\u0085\u2028\u2029]/).map((line) => line.trim());
  const { exact, rest } = separateStandard(lines);
  const unwrapped = rest.map(unwrap);
  // 示例区块中的标识不构成授权。保留所有原文供限制检查，附文仍会要求复核。
  const sample = declarationLines(unwrapped);
  const declarations = [...sample.matchAll(/^SPDX-License-Identifier[ \t]*:(.*)$/gim)];
  if (declarations.length > 1) return { error: '仓库协议包含多个 SPDX 声明' };
  const id = declarations[0]?.[1].trim();
  const body = sample.replace(/^SPDX-License-Identifier[ \t]*:.*$/gim, '').trim();
  const terms = restrictions(unwrapped.join('\n').replace(/^SPDX-License-Identifier[ \t]*:.*$/gim, ''));
  if (terms.closed) return { error: '仓库协议明确声明为闭源、专有软件、拒绝授权或限制用途' };

  const extra = rest.join('\n').trim();
  const standalone = declarations.length === 1 && extra === declarations[0][0];
  const { hints, grant } = bodyHints(body);
  return {
    ...terms, exact, hints, id, standalone, grant: Boolean(exact || grant),
    verified: standalone || Boolean(exact && !extra),
  };
}
