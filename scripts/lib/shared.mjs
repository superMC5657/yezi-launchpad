/**
 * yezi-launchpad 共享常量与纯函数：规范标识、OSI 协议名单、分类、平台推导、
 * Issue Form 解析与时间工具。与 YeZi 客户端同口径（ADR-0010 / ADR-0018 / ADR-0029）。
 */

export const LAUNCHPAD_REPO = 'superMC5657/yezi-launchpad';
export const MANIFEST_VERSION = 1;
export const SPOTLIGHT_MAX_SLOTS = 4;
export const MAKER_NOTE_MAX = 140;
export const PLATFORMS = ['windows', 'macos', 'linux', 'android', 'ios'];
export const PIN_TIERS = ['sponsor', 'featured'];

const INVITE_PATTERNS = {
  qq_group_url: /^https:\/\/qm\.qq\.com\/q\/[A-Za-z0-9_-]+\/?$/,
  discord_invite_url: /^https:\/\/(?:discord\.gg\/|discord\.com\/invite\/)[A-Za-z0-9_-]+\/?$/,
};
export const INVITE_KEYS = Object.keys(INVITE_PATTERNS);

export function isManifestInvite(key, value) {
  return typeof value === 'string' && value.length <= 512 && INVITE_PATTERNS[key].test(value);
}

export function normalizeInvite(key, value) {
  if (typeof value !== 'string' || /[^ -~]/.test(value)) return null;
  const raw = value.trim();
  const url = raw.replace(/^https:\/\/[a-z.]+\//i, (prefix) => prefix.toLowerCase());
  return isManifestInvite(key, url) ? url.replace(/\/$/, '') : null;
}

export function isDelisted(entry) {
  return Boolean(entry && entry.delisted && typeof entry.delisted === 'object' && !Array.isArray(entry.delisted));
}

/** 登录名是否为条目作者（首次投稿人 `submitted_by` 或仓库所有者 `maker.login`，大小写不敏感）。 */
export function isMaker(entry, login) {
  const who = String(login || '').toLowerCase();
  if (!who || !entry) return false;
  return [entry.submitted_by, entry.maker?.login].some((v) => typeof v === 'string' && v.toLowerCase() === who);
}

/** 登录名是否为仓库所有者 `maker.login`（大小写不敏感）；只有所有者能自助下架 / 恢复，代投稿人不算。 */
export function isRepoOwner(entry, login) {
  const who = String(login || '').toLowerCase();
  return Boolean(who && typeof entry?.maker?.login === 'string' && entry.maker.login.toLowerCase() === who);
}

/** 托管源 → 默认主机。 */
export const FORGE_HOSTS = {
  github: 'github.com',
  codeberg: 'codeberg.org',
  gitea: 'gitea.com',
  gitlab: 'gitlab.com',
};

/** YeZi 标准 10 类（与 yezi-catalog 同源）。 */
export const CATEGORIES = [
  { key: 'system', name: '系统实用' },
  { key: 'network', name: '网络工具' },
  { key: 'media', name: '影音播放' },
  { key: 'security', name: '安全加密' },
  { key: 'dev', name: '开发编程' },
  { key: 'graphics', name: '图形创作' },
  { key: 'office', name: '办公协同' },
  { key: 'reading', name: '阅读学习' },
  { key: 'ops', name: '运维部署' },
  { key: 'games', name: '休闲游戏' },
];
export const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);

/** YeZi `[license_gate]` 41 项标准开源协议 SPDX 白名单（大写归一，与客户端 config/yezi.toml 同序同值）。 */
export const OSI_LICENSES = [
  'MIT', 'ISC', 'APACHE-2.0', 'APACHE-1.1',
  'GPL-2.0', 'GPL-2.0-ONLY', 'GPL-2.0-OR-LATER', 'GPL-3.0', 'GPL-3.0-ONLY', 'GPL-3.0-OR-LATER',
  'LGPL-2.0', 'LGPL-2.0-ONLY', 'LGPL-2.0-OR-LATER', 'LGPL-2.1', 'LGPL-2.1-ONLY', 'LGPL-2.1-OR-LATER',
  'LGPL-3.0', 'LGPL-3.0-ONLY', 'LGPL-3.0-OR-LATER',
  'AGPL-3.0', 'AGPL-3.0-ONLY', 'AGPL-3.0-OR-LATER',
  'BSD-2-CLAUSE', 'BSD-3-CLAUSE', 'MPL-2.0', 'MPL-1.1', 'MPL-1.0', 'MS-PL', 'MS-RL',
  'UNLICENSE', 'ZLIB', 'ARTISTIC-2.0', 'EPL-1.0', 'EPL-2.0', 'CDDL-1.0', 'OSL-3.0', 'AFL-3.0',
  'BSL-1.0', '0BSD', 'MIT-0', 'CC0-1.0',
];
const OSI_SET = new Set(OSI_LICENSES);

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

/** 协议名归一（与 YeZi 客户端 `normalize_license_token` 同口径）。 */
export function normalizeLicenseToken(raw) {
  let s = String(raw ?? '').trim().toUpperCase().replace(/[ _]/g, '-');
  if (s.endsWith('+')) {
    s = s.slice(0, -1);
    if (!s.endsWith('-OR-LATER')) s += '-OR-LATER';
  }
  if (s === 'LICENSEREF-MITNC-1.0' || s === 'MITNC') return 'MITNC-1.0';
  if (s === 'LICENSEREF-NO-CLAUDE') return 'NO-CLAUDE';
  return s;
}

export function isOsiLicense(spdx) {
  return typeof spdx === 'string' && OSI_SET.has(normalizeLicenseToken(spdx));
}

export function isNoClaudeLicense(spdx) {
  return typeof spdx === 'string' && NO_CLAUDE_SET.has(normalizeLicenseToken(spdx));
}

export function isLaunchpadAllowedLicense(spdx) {
  return isOsiLicense(spdx) || isNoClaudeLicense(spdx);
}

function detectNoClaudeBaseGrant(sample) {
  if (/gnu\s+affero\s+general\s+public\s+license/i.test(sample) && /version\s+3/i.test(sample)) {
    return 'AGPL-3.0-NO-CLAUDE';
  }
  if (/gnu\s+general\s+public\s+license/i.test(sample) && /version\s+3/i.test(sample)) {
    return 'GPL-3.0-NO-CLAUDE';
  }
  if (/gnu\s+general\s+public\s+license/i.test(sample) && /version\s+2/i.test(sample)) {
    return 'GPL-2.0-NO-CLAUDE';
  }
  if (/apache\s+license/i.test(sample) && /version\s+2\.0/i.test(sample)) {
    return 'APACHE-2.0-NO-CLAUDE';
  }
  if (/redistribution\s+and\s+use\s+in\s+source\s+and\s+binary\s+forms/i.test(sample)) {
    return 'BSD-NO-CLAUDE';
  }
  if (/permission\s+is\s+hereby\s+granted,\s*free\s+of\s+charge/i.test(sample)) {
    return 'MITNC-1.0';
  }
  return '';
}

/**
 * 从仓库原始 LICENSE 文本中识别 No-Claude 特殊协议（如 MITNC-1.0 及常见开源协议变体）。
 * 除明确的 `SPDX-License-Identifier` 声明行外，须同时具备可识别的开源授权正文与明确的 Anthropic/Claude 排除条款，
 * 避免闭源 EULA 或正文中自带 `prohibit` 的普通 GPL 项目被误判。
 */
export function detectNoClaudeLicense(text) {
  if (typeof text !== 'string' || !text.trim()) return '';
  const sample = text.slice(0, 65536);
  const grant = detectNoClaudeBaseGrant(sample);

  // 1. 明确的 SPDX 头声明（独立行，避免被闭源正文里的否定句误触发）
  if (/^\s*spdx-license-identifier:\s*licenseref-mitnc-1\.0\b/im.test(sample)) {
    return 'MITNC-1.0';
  }
  if (/^\s*spdx-license-identifier:\s*licenseref-no-claude\b/im.test(sample)) {
    return grant || 'NO-CLAUDE';
  }

  // 2. 无 SPDX 头时，必须同时具备可识别的开源授权正文与明确的 Anthropic/Claude 排除条款
  if (!grant) return '';
  const hasAnthropic = /\banthropic\b/i.test(sample);
  const hasClaude = /\bclaude(?:bot|-web|-user|-searchbot|\s+code)?\b/i.test(sample);
  if (!hasAnthropic && !hasClaude) return '';

  const hasExplicitTag =
    /(?<!\bnot\s+)\bmit\s*\+\s*no[\s-]+claude\b/i.test(sample) ||
    /(?<!\bnot\s+)(?:licenseref-)?\bmitnc-1\.0\b/i.test(sample);
  const hasExclusion =
    hasExplicitTag ||
    /\bno[\s-]+claude\s+exclusion\b/i.test(sample) ||
    (hasAnthropic && /\bexcluded\s+part(?:y|ies)\b/i.test(sample)) ||
    (hasAnthropic && /(?<!\bnot\s+)\b(?:no[\s-]+claude|without[\s-]+claude)\b/i.test(sample)) ||
    /(?:no\s+license|not\s+granted|excluded|except|without|prohibited?\s+from)[\s\S]{0,120}\b(?:anthropic|claude)\b/i.test(sample) ||
    /\b(?:anthropic|claude)\b[\s\S]{0,120}(?:is\s+excluded|are\s+excluded|excluded\s+part(?:y|ies)|no\s+license|not\s+granted|not\s+permitted|prohibited)/i.test(sample);
  if (!hasExclusion) return '';

  return grant;
}

/** `(forge, forge_host, owner, repo)` → 规范标识（小写）。 */
export function deriveId({ forge, forge_host, owner, repo }) {
  const f = String(forge || 'github').toLowerCase();
  const host = String(forge_host || FORGE_HOSTS[f] || '').toLowerCase();
  const coord = `${owner}/${repo}`.toLowerCase();
  if (f === 'github' && host === 'github.com') return coord;
  if (host === FORGE_HOSTS[f]) return `${f}:${coord}`;
  return `${f}:${host}/${coord}`;
}

const SEGMENT = /^[A-Za-z0-9_.-]+$/;

/** 解析 https 仓库地址 → `{ forge, forge_host, owner, repo }`；不识别返回 `null`。 */
export function parseRepoUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  const parts = url.pathname.replace(/\.git$/i, '').split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const [owner, repo] = parts;
  if (!SEGMENT.test(owner) || !SEGMENT.test(repo) || owner.startsWith('.') || repo.startsWith('.')) return null;
  let forge = Object.keys(FORGE_HOSTS).find((f) => FORGE_HOSTS[f] === host);
  if (!forge) {
    if (host.includes('gitlab')) forge = 'gitlab';
    else if (host.includes('gitea') || host.includes('forgejo')) forge = 'gitea';
    else return null;
  }
  return { forge, forge_host: host, owner, repo };
}

/** 发布资产文件名 → 平台集合（与客户端/目录仓同口径的后缀规则）。 */
export function platformsFromAssets(assetNames) {
  const names = (assetNames || []).map((n) => String(n).toLowerCase());
  const out = new Set();
  for (const n of names) {
    if (/\.(exe|msi|msix|appx)$/.test(n) || /(win64|win32|windows)/.test(n)) out.add('windows');
    if (/\.(dmg|pkg)$/.test(n) || /\.app\.(zip|tar\.gz)$/.test(n) || /(darwin|macos|osx)/.test(n)) out.add('macos');
    if (/\.(appimage|deb|rpm|flatpak|snap)$/.test(n) || /linux/.test(n)) out.add('linux');
    if (/\.(apk|aab)$/.test(n)) out.add('android');
    if (/\.ipa$/.test(n)) out.add('ios');
  }
  return PLATFORMS.filter((p) => out.has(p));
}

export function foldLine(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

/** 按 Unicode 码点计数（中文与 emoji 各算 1）。 */
export function charCount(text) {
  return [...String(text ?? '')].length;
}

export function isIsoUtc(value) {
  return typeof value === 'string' && /T/.test(value) && Number.isFinite(Date.parse(value));
}

export function isoNow(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function addDaysIso(nowMs, days) {
  return isoNow(nowMs + days * 86_400_000);
}

const NO_RESPONSE = new Set(['_no response_', 'none', 'n/a', '']);

/**
 * 解析 GitHub Issue Form 渲染出的 `### <Heading>` 段落。
 * `headings` 为按表单顺序排列的 `{ fieldId: 'Heading text' }`：每个标题只在上一个标题之后查找，
 * 自由文本里伪造的标题无法覆盖它之前的字段。空选填项（`_No response_`）返回空串。
 */
export function parseIssueForm(body, headings) {
  const text = `\n${String(body ?? '').replace(/\r\n/g, '\n')}`;
  const found = [];
  let cursor = 0;
  for (const [id, heading] of Object.entries(headings)) {
    const marker = `\n### ${heading}\n`;
    const at = text.indexOf(marker, cursor);
    if (at === -1) continue;
    found.push({ id, start: at, contentStart: at + marker.length });
    cursor = at + marker.length;
  }
  const out = Object.fromEntries(Object.keys(headings).map((id) => [id, '']));
  found.forEach((f, i) => {
    const end = found[i + 1]?.start ?? text.length;
    const raw = text.slice(f.contentStart, end).trim();
    out[f.id] = NO_RESPONSE.has(raw.toLowerCase()) ? '' : raw;
  });
  return out;
}

/** 下拉选项取首个空格/破折号前的值键（如 `spotlight-7d — 申请…` → `spotlight-7d`）。 */
export function optionKey(value) {
  return String(value ?? '').trim().split(/\s+[—-]\s+|\s/)[0].toLowerCase();
}

/** 稳定排序：`launched_at DESC, id ASC`。 */
export function sortItems(items) {
  return [...items].sort(
    (a, b) => Date.parse(b.launched_at) - Date.parse(a.launched_at) || a.id.localeCompare(b.id),
  );
}

export const PIN_DAYS_MAX = 365;

/** 置顶已开始计时（有 `pin_until`）且未到期。 */
export function isActivePin(pin, nowMs) {
  return Boolean(pin && isIsoUtc(pin.pin_until) && Date.parse(pin.pin_until) > nowMs);
}

/**
 * 待生效置顶：只有 `pin_days`、还没有 `pin_until`。新赞助在合并发布时才开始计时；
 * 下架时进行中的置顶也转成这种形态（暂停），恢复上架后继续。
 */
export function isPendingPin(pin) {
  return Boolean(pin && pin.pin_until === undefined && Number.isInteger(pin.pin_days) && pin.pin_days > 0);
}

/** 下架时暂停置顶：剩余时间向上取整为天数；没有置顶或已到期返回 `undefined`。 */
export function pausePin(pin, nowMs) {
  if (isPendingPin(pin)) return pin;
  if (!isActivePin(pin, nowMs)) return undefined;
  const { pin_until: until, ...rest } = pin;
  return { ...rest, pin_days: Math.ceil((Date.parse(until) - nowMs) / 86_400_000) };
}

/** 移除已过期置顶并按原顺序重排 `pin_order = 1..k`（条目本体保留在 items）。 */
export function dropExpiredPins(pinned, nowMs) {
  return pinned
    .filter((p) => Date.parse(p.pin_until) > nowMs)
    .sort((a, b) => a.pin_order - b.pin_order || a.id.localeCompare(b.id))
    .map((p, i) => ({ ...p, pin_order: i + 1 }));
}

const LINKED_DISCUSSION = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/discussions\/(\d+)\/?$/;

export function parseLinkedDiscussion(url) {
  const m = LINKED_DISCUSSION.exec(String(url || '').trim());
  return m ? { repo: `${m[1]}/${m[2]}`, number: Number(m[3]) } : null;
}

export function formatJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}
