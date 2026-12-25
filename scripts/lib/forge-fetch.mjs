import dns from 'node:dns';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

const publicApis = new Set(['api.github.com', 'gitlab.com', 'codeberg.org', 'gitea.com']);
const reserved = new BlockList();
for (const [network, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 3],
]) reserved.addSubnet(network, bits);
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
reserved.addSubnet('2001::', 23, 'ipv6');
reserved.addSubnet('2001:db8::', 32, 'ipv6');
reserved.addSubnet('2002::', 16, 'ipv6');

export function isPublicAddress(address) {
  if (isIP(address) === 4) return !reserved.check(address);
  return isIP(address) === 6 && globalV6.check(address, 'ipv6') && !reserved.check(address, 'ipv6');
}

// 在建立连接时校验实际使用的地址，避免检查后再解析一次自托管域名。
function publicLookup(host, options, callback) {
  dns.lookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || !addresses.every(({ address }) => isPublicAddress(address))) {
      return callback(new Error('自托管源必须使用公网地址'));
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
}

/** 体检请求不跟随重定向。只有 GitHub API 可以携带凭据。 */
export async function forgeGet(url, headers, { fetchImpl = fetch, timeoutMs = 10000, signal = AbortSignal.timeout(timeoutMs) } = {}) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.port || target.username || target.password ||
      isIP(target.hostname.replace(/^\[|\]$/g, '')) ||
      (headers.Authorization && target.hostname !== 'api.github.com')) {
    throw new Error('不安全的托管源地址');
  }
  signal.throwIfAborted();
  if (publicApis.has(target.hostname) || fetchImpl !== fetch) {
    return fetchImpl(url, { method: 'GET', headers, signal, redirect: 'error' });
  }
  return new Promise((resolve, reject) => {
    https.get(target, { headers, signal, lookup: publicLookup, agent: false }, (res) => {
      try {
        if (res.statusCode !== 200) {
          res.destroy();
          resolve(new Response(null, { status: res.statusCode }));
        } else {
          resolve(new Response(res, { headers: res.headers }));
        }
      } catch (error) {
        res.destroy();
        reject(error);
      }
    }).on('error', reject);
  });
}

/** 严格按字节计数。到达上限后仍需确认 EOF，绝不把截断的声明当成完整协议。 */
export async function boundedText(res, maxBytes, { preserveBOM = false } = {}) {
  const chunks = [];
  let total = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      total += chunk.byteLength;
      if (total > maxBytes) throw new Error('托管源响应超过大小限制');
      chunks.push(chunk);
    }
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: preserveBOM }).decode(Buffer.concat(chunks, total));
  }
  const text = await res.text();
  if (Buffer.byteLength(text) > maxBytes) throw new Error('托管源响应超过大小限制');
  return text;
}
