import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPosts,
  comparison,
  createData,
  day,
  filterRows,
  keyOf,
  median,
  mergeFeeds,
  pickHighlights,
  profileUrl,
  rank,
  readData,
  safeUrl,
} from './model.js';

const now = Date.parse('2026-12-12T16:00:00.000Z');
const ago = (hours) => new Date(now - hours * 3600000).toISOString();
const post = (n, patch = {}) => ({
  kind: 'creator',
  platform: 'xhs',
  author: 'A',
  title: '实测 ' + n,
  body: '',
  url: 'https://www.xiaohongshu.com/explore/' + n,
  publishedAt: ago(n),
  likes: n * 10,
  ...patch,
});
const brief = { title: '我的标题', hook: '开场', angle: '实测', shots: ['1', '2', '3'], check: '核验' };

test('the day turns at midnight in Beijing regardless of the host timezone', () => {
  assert.equal(day(ago(0)), '2026-12-13');
  assert.equal(day(new Date(now - 1).toISOString()), '2026-12-12');
  assert.equal(day('2026-01-01T00:00:00+08:00'), '2026-01-01');
  assert.equal(day('2026-12-31T08:00:00-08:00'), '2027-01-01');
  for (const value of [undefined, null, '', 'bad date']) assert.equal(day(value), '');
});

test('profile links are platform specific and stored without tracking parameters', () => {
  assert.equal(
    profileUrl('xhs', 'https://www.xiaohongshu.com/user/profile/a?share=1#more'),
    'https://www.xiaohongshu.com/user/profile/a',
  );
  assert.equal(profileUrl('douyin', ''), '');
  for (const url of [
    'https://www.douyin.com/user/abc',
    'https://www.xiaohongshu.com.evil.example/id',
    'https://xiaohongshu.com/',
    'https://evil.example@xiaohongshu.com/user/123',
  ]) {
    assert.throws(() => profileUrl('xhs', url));
  }
  for (const url of ['', 'javascript:alert(1)', 'data:text/html,abc', 'https://user:pwd@example.com']) {
    assert.equal(safeUrl(url), '');
  }
});

test('a saved backup round trips including edits, queue stages and unobserved metrics', () => {
  const data = createData();
  const item = post(1, { likes: 0, publishedAt: '' });
  addPosts(data, [item], ago(0));
  data.queue[keyOf(item)] = { item, stage: 'filming', brief };
  const restored = readData(JSON.stringify(data));
  assert.deepEqual(restored, data);
  const [row] = rank(restored, [], now);
  assert.equal(row.stage, 'filming');
  assert.deepEqual(row.brief, brief);
  assert.equal(row.cmp, null);
  assert.ok(Number.isFinite(row.score));
});

test('invalid backups are rejected before use', () => {
  const item = post(1);
  const id = keyOf(item);
  const queue = (entry, k = id) => ({ [k]: { item, stage: 'saved', ...entry } });
  const bad = [
    { version: 2 },
    { posts: {} },
    { profiles: null },
    { queue: [] },
    { profiles: [{ platform: 'xhs', author: '  ' }] },
    { profiles: [{ platform: 'xhs', author: 'A', url: 'https://www.douyin.com/user/123' }] },
    { queue: queue({}, 'different-id') },
    { queue: queue({ stage: 'constructor' }) },
    { queue: queue({ item: null }) },
    { queue: queue({ brief: { ...brief, shots: ['1', '2'] } }) },
    { queue: queue({ brief: { ...brief, angle: 2 } }) },
  ];
  for (const patch of [
    { platform: '__proto__' },
    { url: 'javascript:alert(1)' },
    { likes: -1 },
    { views: 1.5 },
    { comments: '7' },
    { author: {} },
    { title: 1 },
    { kind: 'bad' },
    { publishedAt: 'n/a' },
    { publishedAt: 2026 },
    { suggestion: {} },
    { kind: 'idea', url: '' },
  ])
    bad.push({ posts: [{ ...item, ...patch }] });
  for (const patch of bad) {
    assert.throws(() => readData(JSON.stringify({ ...createData(), ...patch })), JSON.stringify(patch));
  }
  assert.throws(() => readData('not JSON'));
});

test('re-import updates counters and the saved source, preserving date, body, notes and stage', () => {
  const data = createData();
  const item = post(1, { body: '原始备注', views: 1200 });
  addPosts(data, [item], ago(1));
  const id = keyOf(item);
  data.queue[id] = { item, stage: 'saved', brief };
  addPosts(
    data,
    [
      post(1, {
        url: 'https://www.xiaohongshu.com/discovery/item/1?xsec_token=xyz',
        publishedAt: '',
        likes: 100,
        author: 'a',
      }),
    ],
    ago(0),
  );
  assert.equal(data.posts.length, 1);
  assert.equal(data.profiles.length, 1);
  const updated = data.posts[0];
  assert.equal(updated.recordedAt, ago(0));
  assert.equal(updated.publishedAt, ago(1));
  assert.equal(updated.body, item.body);
  assert.equal(updated.likes, 100);
  assert.equal(updated.views, 1200);
  assert.deepEqual(data.queue[id], { item: updated, stage: 'saved', brief });
});

test('post identity is scoped to the platform and podcast episodes can share a channel URL', () => {
  const dy = post(1, { platform: 'douyin', url: 'https://www.douyin.com/video/1' });
  const modal = { ...dy, url: 'https://www.douyin.com/user/abc?modal_id=1' };
  assert.equal(keyOf(dy), keyOf(modal));
  const data = createData();
  addPosts(data, [dy, post(1), modal]);
  assert.equal(data.posts.length, 2);
  assert.equal(data.profiles.length, 2);

  const episode = post(1, {
    kind: 'builder',
    platform: 'youtube',
    url: 'https://www.youtube.com/@dev/videos',
  });
  const news = post(2, { kind: 'news', platform: 'hn', url: 'https://example.org/story?id=1' });
  const sources = [
    { items: [episode, { ...episode, title: '另一集' }] },
    {
      items: [
        news,
        { ...news, url: news.url + '&utm_source=mail#top' },
        { ...news, url: 'https://example.org/story?id=2' },
      ],
    },
  ];
  assert.equal(rank(createData(), sources, now).length, 4);
});

test('the reference median uses only earlier known likes by the same creator on that platform', () => {
  const target = post(1, { likes: 120 });
  const history = [post(6), post(5), post(4), post(3), post(2)];
  const noise = [
    target,
    post(7, { author: 'B', likes: 9000 }),
    post(8, { platform: 'douyin' }),
    post(9, { report: true }),
    post(10, { publishedAt: '' }),
    post(11, { likes: null }),
    post(12, { publishedAt: ago(0) }),
    post(13, { publishedAt: ago(1) }),
  ];
  assert.equal(comparison(target, [...history.slice(1), ...noise]), null);
  const result = comparison(target, [...history, ...noise]);
  assert.equal(result.base, 40);
  assert.equal(result.ratio, 3);
  assert.equal(comparison({ ...target, likes: 0 }, history).ratio, 0);
  assert.equal(comparison({ ...target, publishedAt: '' }, history), null);
  assert.equal(comparison({ ...target, publishedAt: '', baseline: 12 }, history).ratio, 10);
  assert.equal(comparison({ ...target, likes: undefined, baseline: 12 }, history), null);
  assert.equal(comparison({ ...target, baseline: 0 }, history), null);
  assert.equal(
    comparison(
      target,
      history.map((x) => ({ ...x, likes: 0 })),
    ),
    null,
  );
});

test('an even-size median uses the latest ten prior posts, independent of input order', () => {
  assert.equal(median([]), null);
  assert.equal(median([6, 0, 20, 2]), 4);
  const history = Array.from({ length: 12 }, (_, i) => post(13 - i));
  assert.equal(comparison(post(1), history).base, 65);
});

test('old, future, undated and published entries remain accessible but never enter highlights', () => {
  const data = createData();
  const posts = [
    post(72, { likes: 50000, baseline: 1 }),
    post(300),
    post(3, { publishedAt: '' }),
    post(4, { publishedAt: ago(-1) }),
    post(1),
    post(71),
  ];
  addPosts(data, posts, ago(0));
  data.queue[keyOf(post(1))] = { item: post(1), stage: 'published' };
  const rows = rank(data, [], now);
  assert.equal(rows.length, posts.length);
  assert.deepEqual(
    pickHighlights(rows, now).map((r) => r.id),
    [keyOf(post(71))],
  );
});

test('highlights skip repeated people or headlines and stop at three', () => {
  const row = (author, title) => ({ item: post(1, { author }), brief: { title } });
  const rows = [
    row('A', '一'),
    row('A', '二'),
    row('B', '一'),
    row('C', '三'),
    row('D', '四'),
    row('E', '五'),
  ];
  assert.deepEqual(pickHighlights(rows, now), [rows[0], rows[3], rows[4]]);
});

test('one failed or stale source retains its own cache while other feeds refresh', () => {
  const old = [
    { platform: 'x', generatedAt: ago(2), items: [{ title: '旧推文' }] },
    { platform: 'hn', generatedAt: ago(2), items: [{ title: '旧新闻' }] },
    { platform: 'youtube', generatedAt: ago(2), items: [{ title: '播客' }] },
  ];
  const fresh = { platform: 'hn', generatedAt: ago(0), items: [{ title: '新新闻' }] };
  const failure = { platform: 'x', generatedAt: null, items: [], error: '网络异常' };
  const result = mergeFeeds(old, [failure, fresh, { platform: 'youtube', generatedAt: ago(3), items: [] }]);
  assert.deepEqual(result[0], { ...old[0], error: failure.error });
  assert.deepEqual(result[1], fresh);
  assert.deepEqual(result[2].items, old[2].items);
  assert.equal(result[2].generatedAt, ago(2));
  assert.ok(result[2].error);
  assert.deepEqual(mergeFeeds([], [failure]), [failure]);
  assert.deepEqual(mergeFeeds(result, [old[0]])[0], old[0]);
});

test('today and twice-median filters compose, excluding unknowns and future posts', () => {
  const rows = [
    { item: post(0), cmp: { ratio: 2 } },
    { item: post(1), cmp: { ratio: 4 } },
    { item: post(2, { publishedAt: '' }) },
    { item: post(-1) },
    { item: post(0), cmp: { ratio: 1.99 } },
  ];
  assert.deepEqual(filterRows(rows, { todayOnly: true }, now), [rows[0], rows[4]]);
  assert.deepEqual(filterRows(rows, { hitsOnly: true }, now), rows.slice(0, 2));
  assert.deepEqual(filterRows(rows, { todayOnly: true, hitsOnly: true }, now), [rows[0]]);
});
