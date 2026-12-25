import { createHash } from 'node:crypto';

// 只折叠排版差异和格式明确的版权署名。保留所有授权条款，包括首尾的附加内容。
const template = /^copyright (?:\(c\) )?<year> <(?:owner|copyright holders?)>\.?$/i;
const attribution = /^(?:copyright(?: \(c\)| ©)?|©) \d{4}(?:-\d{4})? [\p{L}\d_.@-]+(?: [\p{L}\d_.@-]+){0,3}$/iu;
const restriction = /anthropic|claude|mitnc|\b(?:license|only|except|no|not|non|use|rights|excluded|prohibited|reserved)\b|闭源|专有|仅限/i;

export function canonicalLine(line) {
  const s = line.trim();
  if (template.test(s) || (attribution.test(s) && !restriction.test(s))) return 'copyright <holder>';
  return s.toLowerCase().replace(/\s+/g, ' ');
}

export function licenseFingerprint(canonical) {
  return canonical.length + ':' + createHash('sha256').update(canonical).digest('hex');
}
