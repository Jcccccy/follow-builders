import test from 'node:test';
import assert from 'node:assert/strict';
import { bundledFeeds, fetchFeeds } from './feeds.js';

const archived = '2025-07-07T08:00:00.000Z';

test('preserves source times and known zeroes, drops malformed or off-topic posts', async (t) => {
  const tweet = {
    text: 'Building an AI app https://t.co/test',
    url: 'https://x.com/builder/status/123',
    likes: 0,
    replies: 24,
    retweets: null,
    createdAt: archived,
  };
  const tweets = [
    tweet,
    { ...tweet, text: 'My favorite movie' },
    { ...tweet, url: 'javascript:alert(1)' },
    { ...tweet, createdAt: 'invalid' },
    null,
  ];
  const episode = {
    name: 'Dev Pod',
    title: 'Working with models',
    publishedAt: archived,
    url: 'https://www.youtube.com/@devpod/videos',
    transcript: 'x'.repeat(60000),
  };
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.ok(options.signal);
    if (url.endsWith('feed-x.json'))
      return Response.json({ generatedAt: archived, x: [{ name: 'Dev', tweets }] });
    if (url.endsWith('feed-podcasts.json'))
      return Response.json({ generatedAt: archived, podcasts: [episode] });
    return new Response('', { status: 503 });
  });
  const [x, podcast, news] = await fetchFeeds();
  assert.equal(x.generatedAt, archived);
  assert.deepEqual(x.items, [
    {
      platform: 'x',
      kind: 'builder',
      author: 'Dev',
      url: tweet.url,
      publishedAt: archived,
      title: 'Building an AI app',
      body: 'Building an AI app',
      likes: 0,
      comments: 24,
    },
  ]);
  assert.equal(podcast.items[0].url, episode.url);
  assert.equal(podcast.items[0].publishedAt, archived);
  assert.ok(podcast.items[0].body.length < episode.transcript.length);
  assert.equal(news.generatedAt, null);
  assert.match(news.error, /503/);
});

test('news is recent, AI-related and at least 50 HN points, with a link to the discussion', async (t) => {
  const hit = {
    title: 'Tests for LLMs',
    points: 50,
    num_comments: 0,
    created_at: new Date().toISOString(),
    objectID: '123',
    url: 'https://example.com/story',
    author: 'submitter',
  };
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('feed-x.json')) throw new DOMException('timeout', 'TimeoutError');
    if (url.endsWith('feed-podcasts.json')) return Response.json({ broken: true });
    return Response.json({
      hits: [
        hit,
        { ...hit, title: 'Train timetable' },
        { ...hit, points: 49 },
        { ...hit, created_at: new Date(Date.now() - 73 * 3600000).toISOString() },
        { ...hit, url: null, objectID: '456' },
      ],
    });
  });
  const [x, podcast, news] = await fetchFeeds();
  assert.match(x.error, /超时/);
  assert.ok(podcast.error);
  assert.deepEqual(podcast.items, []);
  assert.equal(news.items.length, 2);
  assert.deepEqual(news.items[0], {
    platform: 'hn',
    kind: 'news',
    author: 'submitter',
    title: hit.title,
    body: '',
    publishedAt: hit.created_at,
    url: hit.url,
    discussionUrl: 'https://news.ycombinator.com/item?id=123',
    points: 50,
    comments: 0,
  });
  assert.equal(news.items[1].url, 'https://news.ycombinator.com/item?id=456');
});

test('bundled data keeps the original snapshot date, even if it is old', async () => {
  for (const feed of await bundledFeeds()) {
    assert.ifError(feed.error);
    assert.ok(Number.isFinite(Date.parse(feed.generatedAt)));
    for (const item of feed.items) {
      assert.ok(Number.isFinite(Date.parse(item.publishedAt)));
      assert.equal(item.platform, feed.platform);
    }
  }
});
