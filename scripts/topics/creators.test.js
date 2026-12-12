import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCount, parsePosts, parseShare } from './creators.js';

const xhs = 'https://www.xiaohongshu.com/explore/62aaa123?xsec_token=abc=';
const dy = 'https://v.douyin.com/aB23_/';

test('share text extracts only fields present in the message', () => {
  assert.deepEqual(parseShare('4.21 复制打开抖音，看看【阿辰的作品】AI 画图 ' + dy + ' 09/12'), {
    platform: 'douyin',
    author: '阿辰',
    title: 'AI 画图',
    url: dy,
  });
  assert.deepEqual(
    parseShare('24 小红 发布了一篇小红书笔记，快来看吧！ 🔥 c4h 🔥 http://xhslink.com/o/abc，复制本条信息'),
    {
      platform: 'xhs',
      author: '小红',
      url: 'http://xhslink.com/o/abc',
      title: '',
    },
  );
  assert.deepEqual(parseShare('新工具 - 小红 | 小红书 - 你的生活兴趣社区 ' + xhs), {
    platform: 'xhs',
    author: '小红',
    url: xhs,
    title: '新工具',
  });
  assert.deepEqual(parseShare(dy), { platform: 'douyin', author: '', url: dy, title: '' });
  assert.equal(parseShare('随手记').title, '随手记');
  assert.equal(parseShare('https://www.douyin.com/video/123456。').platform, 'douyin');
  assert.equal(parseShare('https://xhslink.com.phishing.example/abc').url, '');
});

test('counts are safe whole numbers and preserve unknowns', () => {
  for (const value of ['', '   ', undefined, null]) assert.equal(parseCount(value), undefined);
  for (const [input, expected] of [
    [0, 0],
    ['0', 0],
    ['1.2万', 12000],
    ['800', 800],
    ['3w', 30000],
    ['4.2k', 4200],
    ['１，０００', 1000],
    ['1.001K', 1001],
    ['0.5 亿', 50000000],
  ]) {
    assert.equal(parseCount(input), expected);
  }
  for (const value of [
    -1,
    -0.2,
    NaN,
    Infinity,
    '-2',
    '1.9',
    'w',
    '3.4ww',
    '0.0001k',
    '12,34',
    true,
    '123abc',
    '9e10',
    [],
    '9007199254740992',
  ])
    assert.throws(() => parseCount(value), /非负整数/);
});

test('CSV supports quoted commas, newlines, escaped quotes, BOM and CRLF', () => {
  const csv =
    '\uFEFF平台,博主,标题,链接,发布时间,点赞,收藏,评论,转发,播放,日常赞,备注\r\n' +
    '抖音,小杨,"试试, ""AI""",' +
    dy +
    ',2026-12-12 09:00,1.2万,0,,21,30w,"1,200","难度低\n值得拍"\r\n';
  assert.deepEqual(parsePosts(csv), [
    {
      kind: 'creator',
      platform: 'douyin',
      author: '小杨',
      title: '试试, "AI"',
      url: dy,
      publishedAt: '2026-12-12T01:00:00.000Z',
      likes: 12000,
      saves: 0,
      shares: 21,
      views: 300000,
      baseline: 1200,
      body: '难度低\n值得拍',
    },
  ]);
});

test('TSV uses selected author/platform, and never invents a publish time', () => {
  const tab = 'Author\tTitle\tUrl\tLikes\tpublished_at\n\tTest\t' + xhs + '\t\t';
  assert.deepEqual(parsePosts(tab, { author: '乐乐', platform: 'xhs' }), [
    {
      kind: 'creator',
      platform: 'xhs',
      title: 'Test',
      url: xhs,
      author: '乐乐',
      body: '',
      publishedAt: '',
    },
  ]);
});

test('JSON arrays and wrappers normalize to one shape, with explicit timezone honored', () => {
  const post = {
    title: 'Chat',
    author: 'A',
    likes: 0,
    comments: null,
    url: xhs,
    publishedAt: '2025-01-01T11:05:33.123Z',
  };
  assert.deepEqual(parsePosts(JSON.stringify([post])), parsePosts(JSON.stringify({ items: [post] })));
  const item = parsePosts(JSON.stringify([post]))[0];
  assert.equal(item.publishedAt, post.publishedAt);
  assert.equal(item.likes, 0);
  assert.equal(Object.hasOwn(item, 'comments'), false);
  post.publishedAt = '2024/2/29';
  assert.equal(parsePosts(JSON.stringify([post]))[0].publishedAt, '2024-02-28T16:00:00.000Z');
});

test('rejects an entire invalid batch and identifies the record', () => {
  const row = { title: '试一试', author: '王', url: xhs };
  const bad = [
    { platform: 'douyin' },
    { platform: 'yt' },
    { author: '' },
    { title: '' },
    { url: '' },
    { url: 'javascript:alert(1)' },
    { url: 'https://xhslink.com.evil.example/o/abc' },
    { url: 'https://example.org@xhslink.com/o/123' },
    { url: 'https://www.douyin.com/user/a' },
    { publishedAt: '2026-02-29' },
    { publishedAt: '2026-12-12 24:30' },
    { likes: -3 },
    { likes: true },
  ];
  for (const patch of bad) {
    assert.throws(() => parsePosts(JSON.stringify([row, { ...row, ...patch }])), /第 2 行/);
  }
  assert.throws(() => parsePosts('标题,链接,博主\n一,' + dy + ',小张\n二,假,小李'), /第 3 行/);
  assert.throws(() => parsePosts('标题,链接\n"一,' + xhs), /第 2 行/);
  assert.throws(() => parsePosts('标题,链接\n一,' + xhs + ',123'), /第 2 行/);
  assert.throws(() => parsePosts('标题,链接,url'), /重复/);
  assert.throws(() => parsePosts('{}'), /数组/);
  assert.throws(() => parsePosts('[]'), /未找到/);
  assert.equal(parsePosts(JSON.stringify(Array(500).fill(row))).length, 500);
  assert.throws(() => parsePosts(JSON.stringify(Array(501).fill(row))), /500/);
});
