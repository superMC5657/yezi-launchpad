import { inspectText, restrictions } from './license-evidence.mjs';

// 与 yezi-catalog/scripts/lib/license.mjs 同步名单、别名和特殊协议识别依据。广场还需处理多协议与自助恢复。
// OSI 官方目录 https://opensource.org/licenses 中有 SPDX ID 的 123 项。
// 使用本地快照，收录时不依赖外部协议服务。
export const OSI_LICENSES = [
  '0BSD', 'AAL', 'AFL-3.0', 'AGPL-3.0', 'Apache-1.1', 'Apache-2.0', 'APL-1.0', 'APSL-2.0',
  'Artistic-1.0', 'Artistic-1.0-Perl', 'Artistic-2.0', 'BlueOak-1.0.0', 'BSD-1-Clause', 'BSD-2-Clause',
  'BSD-2-Clause-Patent', 'BSD-3-Clause', 'BSD-3-Clause-LBNL', 'BSD-3-Clause-Open-MPI', 'BSL-1.0',
  'CAL-1.0', 'CATOSL-1.1', 'CDDL-1.0', 'CDDL-1.1', 'CECILL-2.1', 'CERN-OHL-P-2.0', 'CERN-OHL-S-2.0',
  'CERN-OHL-W-2.0', 'CNRI-Python', 'CNRI-Python-GPL-Compatible', 'CPAL-1.0', 'CPL-1.0', 'CUA-OPL-1.0',
  'curl', 'ECL-1.0', 'ECL-2.0', 'eCos-2.0', 'EFL-1.0', 'EFL-2.0', 'Entessa', 'EPL-1.0', 'EPL-2.0',
  'EUDatagrid', 'EUPL-1.1', 'EUPL-1.2', 'Fair', 'Frameworx-1.0', 'GPL-1.0', 'GPL-2.0', 'GPL-3.0',
  'HPND', 'ICU', 'Intel', 'IPA', 'IPL-1.0', 'ISC', 'Jam', 'LGPL-2.0', 'LGPL-2.1', 'LGPL-3.0',
  'LiLiQ-P-1.1', 'LiLiQ-R-1.1', 'LiLiQ-Rplus-1.1', 'LPL-1.0', 'LPL-1.02', 'LPPL-1.3c', 'MirOS', 'MIT',
  'MIT-0', 'MIT-CMU', 'Motosoto', 'MPL-1.0', 'MPL-1.1', 'MPL-2.0', 'MS-PL', 'MS-RL', 'MulanPSL-2.0',
  'Multics', 'NASA-1.3', 'Naumen', 'NCSA', 'NGPL', 'NIST-Software', 'NOKIA', 'NPOSL-3.0', 'NTP',
  'OCLC-2.0', 'OFL-1.1', 'OGTSL', 'OLDAP-2.8', 'OLFL-1.3', 'OSC-1.0', 'OSET-PL-2.1', 'OSL-1.0',
  'OSL-2.1', 'OSL-3.0', 'PHP-3.0', 'PHP-3.01', 'PostgreSQL', 'Python-2.0', 'Python-2.0.1', 'QPL-1.0',
  'RPL-1.1', 'RPL-1.5', 'RPSL-1.0', 'RSCPL', 'SimPL-2.0', 'SISSL', 'Sleepycat', 'SPL-1.0', 'UCL-1.0',
  'Unicode-3.0', 'Unicode-DFS-2016', 'Unlicense', 'UPL-1.0', 'VSL-1.0', 'W3C-20150513', 'Watcom-1.0',
  'WordNet', 'wxWindows', 'Xnet', 'Zlib', 'ZPL-2.0', 'ZPL-2.1',

  // SPDX 3.29.0 https://spdx.org/licenses/licenses.json 中额外标记 isOsiApproved 的非弃用标识。
  'AFL-1.1', 'AFL-1.2', 'AFL-2.0', 'AFL-2.1', 'AGPL-3.0-only', 'AGPL-3.0-or-later',
  'ALGLIB-Documentation', 'APSL-1.0', 'APSL-1.1', 'APSL-1.2', 'Artistic-1.0-cl8', 'BSD-ask-to-endorse',
  'CAL-1.0-Combined-Work-Exception', 'GPL-2.0-only', 'GPL-2.0-or-later', 'GPL-3.0-only',
  'GPL-3.0-or-later', 'LGPL-2.0-only', 'LGPL-2.0-or-later', 'LGPL-2.1-only', 'LGPL-2.1-or-later',
  'LGPL-3.0-only', 'LGPL-3.0-or-later', 'MIT-Modern-Variant', 'MPL-2.0-no-copyleft-exception',
  'OFL-1.1-no-RFN', 'OFL-1.1-RFN', 'OSL-2.0', 'W3C',

  // OSI 列出 GPL-1.0，同时支持其现行 SPDX 写法。
  'GPL-1.0-only', 'GPL-1.0-or-later',
].map((id) => id.toUpperCase());
const OSI_SET = new Set(OSI_LICENSES);

// OSI 目录没有为这三项列出 SPDX ID，仅接受上游协议元数据中的完整名称。
const OSI_NAMES = [
  'Jabber Open Source License',
  'Los Alamos National Labs BSD-3 Variant',
  'MITRE Collaborative Virtual Workspace License',
];

export function matchOsiName(name) {
  if (typeof name !== 'string') return undefined;
  return OSI_NAMES.find((title) => title.toLowerCase() === name.trim().toLowerCase());
}

/** 需维护者人工复核的 No-Claude 特殊协议规范标识（非 OSI 标准协议）。 */
export const NO_CLAUDE_LICENSES = [
  'MITNC-1.0',
  'APACHE-2.0-NO-CLAUDE',
  'GPL-3.0-NO-CLAUDE',
  'GPL-2.0-NO-CLAUDE',
  'AGPL-3.0-NO-CLAUDE',
  'BSD-NO-CLAUDE',
  'NO-CLAUDE',
];
const NO_CLAUDE_SET = new Set(NO_CLAUDE_LICENSES);

const PLACEHOLDER_LICENSES = new Set(['', 'NOASSERTION', 'OTHER', 'UNKNOWN']);

export function normalizeLicenseToken(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (s === 'LICENSEREF-MITNC-1.0' || s === 'MITNC') return 'MITNC-1.0';
  if (s === 'LICENSEREF-NO-CLAUDE') return 'NO-CLAUDE';
  if (s === 'LICENSEREF-APACHE-2.0-NC' || s === 'APACHE-2.0-NC') return 'APACHE-2.0-NO-CLAUDE';
  return s;
}

export function isPlaceholderLicense(spdx) {
  return PLACEHOLDER_LICENSES.has(normalizeLicenseToken(spdx));
}

export function isOsiLicense(spdx) {
  return typeof spdx === 'string' && OSI_SET.has(normalizeLicenseToken(spdx));
}

export function isNoClaudeLicense(spdx) {
  return typeof spdx === 'string' && NO_CLAUDE_SET.has(normalizeLicenseToken(spdx));
}

export function isLaunchpadAllowedLicense(spdx) {
  // CC0 与目录仓一致，作为额外许可，No-Claude 仍由投稿与恢复流程单独复核。
  return typeof spdx === 'string' && (
    isOsiLicense(spdx) || Boolean(matchOsiName(spdx)) ||
    normalizeLicenseToken(spdx) === 'CC0-1.0' || isNoClaudeLicense(spdx)
  );
}

function isProprietaryId(id) {
  return /^(?:LicenseRef-)?(?:Proprietary|Closed[- ]Source)(?:[- ](?:Software[- ])?License)?$/i.test(id);
}

// 旧 GPL 标识与对应的 -only 等价，-or-later 仅在核对基础版本时视为相同。
function comparable(id) {
  return normalizeLicenseToken(id).replace(/^((?:A|L)?GPL-\d\.\d)-ONLY$/, '$1');
}

function baseOf(id) {
  const base = comparable(id).replace(/-OR-LATER$/, '');
  if (base === 'NO-CLAUDE') return '';
  if (base === 'MITNC-1.0') return 'MIT';
  if (base.startsWith('BSD-')) return 'BSD';
  return base.replace(/-NO-CLAUDE$/, '');
}

function variantFor(base) {
  if (base === 'MIT') return 'MITNC-1.0';
  const variant = base + '-NO-CLAUDE';
  return NO_CLAUDE_SET.has(variant) ? variant : 'NO-CLAUDE';
}

const reject = (licenseError) => ({ license: '', licenseError });

// 明确的声明必须一致。标准正文可能由多个 SPDX 标识共用，标题只约束基础版本。
function compatible(id, file) {
  if (file.exact && !file.exact.includes(comparable(id))) return false;
  return file.hints.every((hint) => baseOf(id) === hint || comparable(id) === hint);
}

function reconcile(known, title, files) {
  const declared = files.map((file) => file.id).filter(Boolean);
  const ordinary = known.filter((id) => !isNoClaudeLicense(id));
  const explicit = declared.filter((id) => !isNoClaudeLicense(id));
  const upstream = new Set(ordinary.map(comparable));
  if (new Set(explicit.map(comparable)).size > 1 ||
      (upstream.size && explicit.some((id) => !upstream.has(comparable(id))))) {
    return reject('协议文件中的 SPDX 声明相互冲突或与托管源标识不一致');
  }

  const specials = [...known, title, ...declared].filter(isNoClaudeLicense).map(normalizeLicenseToken);
  const fallback = matchOsiName(known[0] || title);
  const candidates = explicit.length ? explicit : ordinary;
  const matching = candidates.filter((id) => files.every((file) => compatible(id, file)));
  if (candidates.length && !matching.length) return reject('协议正文与声明的基础授权或版本冲突');

  // 先汇总所有文件，再把单独的排除条款与主文件的授权配对。元数据本身不能补出缺失的基础正文。
  const excluded = files.some((file) => file.excluded);
  if (specials.length || excluded) {
    const bases = new Set([...specials, ...ordinary, ...explicit, ...files.flatMap((file) => file.hints)]
      .map(baseOf).filter(Boolean));
    const standards = files.filter((file) => file.exact);
    const base = [...bases][0] || baseOf(standards[0]?.exact[0]);
    if (bases.size > 1 || standards.some((file) => !file.exact.some((id) => baseOf(id) === base))) {
      return reject('No-Claude 协议与基础授权冲突');
    }
    const hasGrant = explicit.length > 0 || files.some((file) => file.grant);
    if (!specials.length && !hasGrant) return reject('仓库协议含排除条款，但无法确认基础授权');
    const specific = specials.find((id) => id !== 'NO-CLAUDE');
    return { license: specific || (hasGrant ? variantFor(base) : 'NO-CLAUDE') };
  }

  if (fallback && (files.some((file) => !compatible(fallback, file)) ||
      explicit.some((id) => comparable(fallback) !== comparable(id)))) {
    return reject('协议文件与托管源协议名称冲突');
  }
  const standalone = files.find((file) => file.id && file.standalone);
  const upstreamId = ordinary.find((id) => comparable(id) === comparable(matching[0]));
  return {
    license: fallback || upstreamId || standalone?.id || '',
    licenseUncertain: upstream.size !== 1 || files.some((file) => !file.verified),
  };
}

/** 先提取各文件的证据，统一处理硬性拒绝、协议一致性与特殊条款。 */
export function resolveUpstreamLicense(ids, name, description, text, primaryId) {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) return reject('仓库协议标识格式错误');
  const known = ids.map((id) => id.trim()).filter((id) => !isPlaceholderLicense(id));
  // GitHub 的仓库与 /license 可能来自不同时间，不能忽略主文件返回的特殊或冲突标识。
  if (!isPlaceholderLicense(primaryId)) {
    if (typeof primaryId !== 'string') return reject('仓库主协议标识格式错误');
    if (!isNoClaudeLicense(primaryId) && known.some((id) => !isNoClaudeLicense(id) && comparable(id) !== comparable(primaryId))) {
      return reject('仓库与主协议文件的标识冲突');
    }
    if (!known.some((id) => comparable(id) === comparable(primaryId))) known.push(primaryId.trim());
  }
  const title = typeof name === 'string' ? name.trim() : '';
  const summary = restrictions(typeof description === 'string' ? description : '');
  if (known.some(isProprietaryId) || isProprietaryId(title) || summary.closed) {
    return reject('仓库协议明确声明为闭源或专有软件');
  }
  const texts = Array.isArray(text) ? text : text == null ? [] : [text];
  if (texts.some((value) => typeof value !== 'string')) return reject('仓库协议文件格式错误');
  const files = texts.filter((value) => value.trim()).map(inspectText);
  const invalid = files.find((file) => file.error);
  if (invalid) return reject(invalid.error);
  if (files.some(({ id }) => id !== undefined && (!isLaunchpadAllowedLicense(id) || matchOsiName(id)))) {
    return reject('仓库协议包含不受支持的 SPDX 声明');
  }
  const custom = known.length === 1 && /^LicenseRef-(?:Custom|Other|Unknown)$/i.test(known[0]);
  if (!custom && (known.some((id) => !isLaunchpadAllowedLicense(id)) || (ids.length > 1 && known.length !== ids.length))) {
    return reject('仓库协议含未知或不受支持的标识');
  }
  const result = reconcile(custom ? [] : known, title, files);
  if (result.licenseError) return result;
  if (custom && !isNoClaudeLicense(result.license)) return reject('仓库协议含未知或不受支持的标识');
  return {
    license: result.license,
    licenseTextAvailable: files.length > 0,
    licenseUncertain: Boolean(result.licenseUncertain || summary.excluded || files.length !== texts.length ||
      /\b(?:no[- ]claude|mitnc)\b/i.test(title + ' ' + (description || ''))),
  };
}

export function detectNoClaudeLicense(text) {
  if (typeof text !== 'string') return '';
  const { license } = resolveUpstreamLicense([], '', '', text);
  return isNoClaudeLicense(license) ? license : '';
}

/** 审核决定独立于文案。只有明确的 allow 能触发自动恢复。 */
export function decideLicense(facts, previousLicense) {
  if (facts.licenseError || !isLaunchpadAllowedLicense(facts.license)) return { decision: 'reject', reasons: [] };
  const reasons = [];
  if (isNoClaudeLicense(facts.license)) reasons.push('special');
  else if (isNoClaudeLicense(previousLicense)) reasons.push('previous');
  if (facts.licenseTextAvailable !== true) reasons.push('missing');
  else if (facts.licenseUncertain !== false) reasons.push('uncertain');
  return { decision: reasons.length ? 'review' : 'allow', reasons };
}

export function licenseReviewNote(facts, previousLicense, { reasons } = decideLicense(facts, previousLicense)) {
  const messages = {
    special: '协议 ' + facts.license + ' 为 No-Claude 特殊协议，请维护者人工核对仓库 LICENSE 原文后再决定是否合并。',
    previous: '原协议 ' + previousLicense + ' 为 No-Claude 特殊协议，现检测为 ' + facts.license + '，请维护者人工核对协议变更。',
    missing: '仅取得协议元数据，未取得 LICENSE 正文，请维护者人工确认授权及有无 No-Claude 附加条款。',
    uncertain: '存在多项许可、未能确认的正文或疑似附加限制，请维护者人工核对全部协议文件。',
  };
  return reasons.map((reason) => messages[reason]).join(' ');
}
