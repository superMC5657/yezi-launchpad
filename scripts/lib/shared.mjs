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

/** 仅用于展示申请人与条目的关系，不用于授权。 */
export function isMaker(entry, login) {
  const who = String(login || '').toLowerCase();
  if (!who || !entry) return false;
  return entry.submitted_by?.toLowerCase() === who || isRepoOwner(entry, login);
}

/** GitHub Issue 只能证明 GitHub 身份，不能证明其他托管源的同名账号。 */
export function isRepoOwner(entry, login) {
  const who = String(login || '').toLowerCase();
  return Boolean(who && entry?.forge === 'github' && entry.forge_host === 'github.com' &&
    entry.owner?.toLowerCase() === who && entry.maker?.login?.toLowerCase() === who);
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

export {
  OSI_LICENSES, NO_CLAUDE_LICENSES, normalizeLicenseToken, matchOsiName,
  isOsiLicense, isNoClaudeLicense, isLaunchpadAllowedLicense, detectNoClaudeLicense,
} from './license.mjs';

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
  const input = String(raw || '').trim();
  // URL 构造器会提前折叠点段和反斜线，不能让其改变目标仓库。
  if (/\\|\/(?:\.|%2e){1,2}(?=\/|$)/i.test(input.split(/[?#]/)[0])) return null;
  let url;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!SEGMENT.test(host) || host.startsWith('.')) return null;
  let forge = Object.keys(FORGE_HOSTS).find((f) => FORGE_HOSTS[f] === host);
  if (!forge) {
    if (host.includes('gitlab')) forge = 'gitlab';
    else if (host.includes('gitea') || host.includes('forgejo')) forge = 'gitea';
    else return null;
  }
  const pathname = forge === 'gitlab' ? url.pathname.split('/-/')[0] : url.pathname;
  const parts = pathname.slice(1).replace(/\/$/, '').split('/');
  if (forge !== 'gitlab') parts.length = Math.min(2, parts.length);
  const repo = parts.pop().replace(/\.git$/i, '');
  if (!parts.length || [...parts, repo].some((part) => !SEGMENT.test(part) || part.startsWith('.'))) return null;
  return { forge, forge_host: host, owner: parts.join('/'), repo };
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
