import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readProfile } from './extract.mjs';
import { parsePosts } from '../../scripts/topics/creators.js';

// Small DOM doubles model the visible profile cards, not a live platform.
function element(innerText, fields = {}, visible = true) {
  return {
    innerText,
    getClientRects: () => (visible ? [{}] : []),
    checkVisibility: () => visible,
    querySelectorAll: (selectors) =>
      Object.entries(fields)
        .filter(([selector]) => selectors.split(', ').includes(selector))
        .flatMap(([, value]) => (typeof value === 'string' ? [element(value)] : value)),
  };
}

function link(href, card, visible = true) {
  return { ...element('', {}, visible), href, closest: () => card };
}

function capture(url, fields) {
  globalThis.location = new URL(url);
  globalThis.document = element('', fields);
  try {
    return readProfile();
  } finally {
    delete globalThis.location;
    delete globalThis.document;
  }
}

test('manifest grants only user-activated scripting', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.json', import.meta.url)));
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
  for (const key of ['host_permissions', 'background', 'content_scripts'])
    assert.equal(key in manifest, false);
});

test('XHS only exports public note IDs, ignores hidden cards, duplicates and foreign profiles', () => {
  const card = element('', {
    '.title': '示例作品',
    '.like-wrapper .count': '1.2万',
    '.date': '2026年11月8日',
  });
  const { author, items } = capture('https://www.xiaohongshu.com/user/profile/example', {
    '.user-info .user-name': '示例博主',
    'section.note-item a[href]': [
      link('/user/profile/example/abc?xsec_token=redacted#fragment', card),
      link('/explore/abc', card),
      link('/explore/xyz', card, false),
      link('/user/profile/other/123', card),
      link('https://example.com/explore/123', card),
      link('/explore/no', element('', { '.title': 'hidden' }, false)),
    ],
  });
  assert.equal(author, '示例博主');
  assert.deepEqual(items, [
    {
      platform: 'xhs',
      url: 'https://www.xiaohongshu.com/explore/abc',
      title: '示例作品',
      likes: 12000,
      publishedAt: '2026-11-08',
    },
  ]);
  const [parsed] = parsePosts(JSON.stringify([{ author, ...items[0] }]));
  assert.equal(parsed.publishedAt, '2026-11-07T16:00:00.000Z');
});

test('Douyin keeps true zeroes, omits uncertain dates and like counts, and drops link parameters', () => {
  const { items } = capture('https://www.douyin.com/user/demo', {
    '[data-e2e="user-post-list"] a[href]': [
      link(
        '/video/123?share_id=redacted',
        element('', {
          '[data-e2e="video-desc"]': '新作品',
          '[data-e2e="video-like-count"]': '0',
          time: '昨天',
        }),
      ),
      link(
        '/user/demo?modal_id=456&other=redacted',
        element('置顶\n01:24\n第二条作品\n5万', {
          '[data-e2e="video-like-count"]': '赞',
          time: '2026-02-30',
        }),
      ),
      link('/user/demo', element('博主主页')),
    ],
  });
  assert.deepEqual(items, [
    { platform: 'douyin', url: 'https://www.douyin.com/video/123', title: '新作品', likes: 0 },
    { platform: 'douyin', url: 'https://www.douyin.com/video/456', title: '第二条作品' },
  ]);
  assert.equal(parsePosts(JSON.stringify(items), { author: '演示' }).length, 2);
});

test('unsupported pages and unavailable cards produce no claims', () => {
  assert.equal(capture('https://www.douyin.com.example.com/user/demo', {}), null);
  assert.equal(capture('https://www.xiaohongshu.com/explore/aa', {}), null);
  assert.deepEqual(capture('https://www.douyin.com/user/demo', {}), { author: '', items: [] });
});
