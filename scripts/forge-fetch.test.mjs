import { test } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import https from 'node:https';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
import { forgeGet, isPublicAddress } from './lib/forge-fetch.mjs';
import { restText } from './lib/github.mjs';

const url = 'https://codeberg.org/api/v1/repos/acme/demo/raw/LICENSE';
const selfHosted = 'https://gitlab.example.org/api/v4/projects/1/repository/files/LICENSE/raw';

test('自托管走原生 HTTPS，实际连接的 DNS 答案含内网地址时中止', async (t) => {
  let lookups = 0;
  t.mock.method(dns, 'lookup', (host, options, callback) => {
    assert.equal(host, 'gitlab.example.org');
    assert.equal(options.all, true);
    lookups++;
    process.nextTick(callback, null, [{ address: '1.1.1.1', family: 4 }, { address: '::1', family: 6 }]);
  });
  await assert.rejects(restText(selfHosted), /公网地址/);
  assert.equal(lookups, 1);
});

test('自托管 HTTPS 对已校验的 DNS 地址读取流，拒绝跳转和超限正文', async (t) => {
  const addresses = [{ address: '1.1.1.1', family: 4 }];
  t.mock.method(dns, 'lookup', (_, options, callback) => {
    assert.equal(options.all, true);
    callback(null, addresses);
  });
  let status = 200;
  const request = t.mock.method(https, 'get', (target, options, respond) => {
    assert.equal(options.agent, false);
    assert.equal(options.headers.Authorization, undefined);
    assert.ok(options.signal instanceof AbortSignal);
    for (const all of [false, true]) {
      options.lookup(target.hostname, { all }, (error, result, family) => {
        assert.ifError(error);
        if (all) assert.deepEqual(result, addresses);
        else assert.deepEqual({ address: result, family }, addresses[0]);
      });
    }
    const stream = Readable.from([Buffer.from('MIT '), Buffer.from('License')]);
    stream.statusCode = status;
    stream.headers = status === 302 ? { location: 'https://other.example.org' } : {};
    process.nextTick(respond, stream);
    return new EventEmitter();
  });
  assert.equal(await restText(selfHosted), 'MIT License');
  await assert.rejects(restText(selfHosted, { maxBytes: 5 }), /大小限制/);
  status = 302;
  await assert.rejects(restText(selfHosted), /HTTP 302/);
  assert.equal(request.mock.callCount(), 3);
});

test('自托管请求拒绝非公网地址、非 HTTPS、带凭据或端口的来源', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1',
    '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', 'invalid']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  assert.equal(isPublicAddress('1.1.1.1'), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
  const options = { fetchImpl: () => assert.fail('不应发起请求') };
  for (const source of ['http://gitlab.example.org', 'https://user@gitea.org', 'https://gitlab.org:8443',
    'https://127.0.0.1', 'https://[::1]']) {
    await assert.rejects(restText(source, options), /不安全/);
  }
  await assert.rejects(forgeGet(url, { Authorization: 'test' }, options), /不安全/);
});

test('按流字节限制，允许恰好到达上限，不能接受被截断的 UTF-8 或 SPDX 声明', async () => {
  const atLimit = 'SPDX-License-Identifier: LicenseRef-MITNC-1.0'.padStart(65536, '\n');
  const stream = (...chunks) => new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(Buffer.from(chunk));
      controller.close();
    },
  }));
  assert.equal(await restText(url, { fetchImpl: () => stream(atLimit) }), atLimit);
  await assert.rejects(restText(url, { fetchImpl: () => stream(atLimit, '-Commercial') }), /大小限制/);
  await assert.rejects(restText(url, { maxBytes: 5, fetchImpl: () => stream('协议') }), /大小限制/);
  await assert.rejects(restText(url, { fetchImpl: () => stream([0xe4, 0xb8]) }), TypeError);
});

test('请求信号触发超时时读取失败，只有 404 可以切换候选文件', async () => {
  const fetchImpl = (_, { signal }) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(new Response('too late')), 1000);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
  });
  await assert.rejects(restText(url, { timeoutMs: 5, fetchImpl }), { name: 'TimeoutError' });
  assert.equal(await restText(url, { fetchImpl: () => new Response(null, { status: 404 }) }), null);
});
