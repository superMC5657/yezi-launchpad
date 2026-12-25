import { readFileSync } from 'node:fs';

export const MIT_TEXT = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8');

export function fakeForge({
  archived = false, stars = 42, spdx_id = 'MIT', license = { spdx_id }, licenses,
  licenseText = MIT_TEXT, files = licenseText === null ? {} : { LICENSE: licenseText },
} = {}) {
  return async (url) => {
    const missing = () => new Response(null, { status: 404 });
    const { pathname, hostname } = new URL(url);
    const github = hostname === 'api.github.com';
    const gitlab = pathname.startsWith('/api/v4/');
    const route = pathname.replace(/^\/(?:api\/v4\/projects\/[^/]+|(?:api\/v1\/)?repos\/[^/]+\/[^/]+)/, '');
    if (route === '/contents' || route === '/repository/tree') {
      return Response.json(Object.keys(files).map((name) => ({ name, type: gitlab ? 'blob' : 'file' })));
    }
    if (github && (route === '/license' || route.startsWith('/contents/'))) {
      const path = route === '/license' ? 'LICENSE' : decodeURIComponent(route.split('/').at(-1));
      if (!Object.hasOwn(files, path)) return missing();
      const bytes = Buffer.from(files[path]);
      return Response.json({ path, size: bytes.length, content: bytes.toString('base64'), encoding: 'base64' });
    }
    if (route.startsWith('/raw/') || route.startsWith('/repository/files/')) {
      const name = decodeURIComponent(route.split('/').at(gitlab ? -2 : -1));
      return Object.hasOwn(files, name) ? new Response(files[name]) : missing();
    }
    if (url.endsWith('/releases/permalink/latest')) return Response.redirect('https://gitlab.com/api/v4/projects/1/releases/v1');
    if (route.startsWith('/releases')) {
      const assets = [{ name: 'hyper.msi' }];
      const release = { tag_name: 'v0.4.2', published_at: '2027-01-09T00:00:00Z', assets: gitlab ? { links: assets } : assets };
      return Response.json(gitlab ? [release] : release);
    }
    return Response.json({
      private: false, visibility: 'public', archived, fork: false, license: gitlab ? { key: license?.spdx_id } : license,
      licenses, stargazers_count: stars, forks_count: 1, description: 'GPU terminal',
      owner: { avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
    });
  };
}

export function makeItem(overrides = {}) {
  return {
    id: 'acme/hyper-term',
    name: 'HyperTerm',
    owner: 'acme',
    repo: 'hyper-term',
    forge: 'github',
    forge_host: 'github.com',
    icon: '',
    icon_bg: '',
    description: 'GPU terminal',
    maker_note: '重写了 WebGPU 渲染管线。',
    maker: { login: 'acme', avatar_url: 'https://avatars.githubusercontent.com/u/1', html_url: 'https://github.com/acme' },
    category: 'dev',
    category_name: '开发编程',
    license: 'MIT',
    latest_version: 'v0.4.2',
    platforms: ['windows', 'linux'],
    stars: 420,
    stars_7d_delta: 35,
    forks: 10,
    launched_at: '2027-01-10T00:00:00Z',
    discussion_repo: 'superMC5657/yezi-launchpad',
    discussion_number: 1,
    discussion_url: 'https://github.com/superMC5657/yezi-launchpad/discussions/1',
    discussion_comments_count: 3,
    discussion_upvotes: 9,
    ...overrides,
  };
}
