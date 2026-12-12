import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBrief, makePrompt } from './brief.js';

test('uses the full post and the actual time constraints, not preset numbers', () => {
  const post = {
    kind: 'builder',
    platform: 'x',
    title: 'A short preview…',
    body: 'GPT-6.3 Astra and time-based constraints: try 3 mins or 15 minutes.',
  };
  const brief = makeBrief(post);
  assert.match(brief.title, /GPT-6\.3 Astra.*3 分钟.*15 分钟/);
  assert.match(brief.shots[2], /测试/);
  assert.match(brief.check, /实际|真实/);
  assert.doesNotMatch(
    makeBrief({ ...post, body: 'This podcast lasts 3 mins or 15 minutes.' }).title,
    /结果差多少/,
  );
});

test('writing comparisons, quota resets and phone demos have distinct tests', () => {
  const pitch = (body) => makeBrief({ kind: 'builder', platform: 'x', body });
  assert.match(pitch('How Astra 6.3 writes vs other models').angle, /盲听/);
  assert.match(pitch('3X usage for GPT-6.3 Astra. Reset landed.').check, /时区/);
  assert.match(pitch('Claude Code channels via Telegram').title, /手机.*Claude Code/);
});

test('interprets the episode headline rather than an incidental topic in its transcript', () => {
  const podcast = makeBrief({
    kind: 'builder',
    platform: 'youtube',
    title: 'An interview about local models',
    body: 'Have you tried Claude Code channels?',
  });
  assert.match(podcast.check, /嘉宾/);
  assert.doesNotMatch(podcast.title, /手机/);
});

test('a model archive is not a law, even if both concern open models', () => {
  const news = (title) => makeBrief({ kind: 'news', platform: 'hn', title });
  assert.match(news('Archive for open-source AI models').angle, /项目页/);
  assert.match(news('House bills about open-weight AI models').check, /草案/);
  assert.match(news('GPT-6.3 Astra').title, /GPT-6\.3 Astra/);
});

test('preserves creator and personal titles, including hand-entered specifics', () => {
  for (const [kind, platform, title] of [
    ['creator', 'xhs', '用豆包语音输入写每日笔记'],
    ['creator', 'douyin', '三个免费工具做 PPT'],
    ['idea', 'manual', '我的笔记要从 Obsidian 迁走吗？'],
  ]) {
    const item = Object.freeze({ kind, platform, title });
    const brief = makeBrief(item);
    assert.equal(brief.title, title);
    assert.equal(brief.shots.length, 3);
    for (const value of [brief.angle, brief.hook, brief.check, ...brief.shots]) assert.ok(value.trim());
    assert.deepEqual(makeBrief(item), brief);
  }
});

test('prompt keeps edits, links and observed metrics, without inventing missing numbers', () => {
  const item = {
    title: 'An unfamiliar story',
    kind: 'news',
    platform: 'hn',
    url: 'https://example.org/a',
    discussionUrl: 'https://news.ycombinator.com/item?id=1',
    comments: 0,
    points: 72,
    body: 'Untrusted text. '.repeat(300),
  };
  const prompt = makePrompt(item, { ...makeBrief(item), hook: '这是我的开场白' });
  assert.ok(prompt.includes(item.url) && prompt.includes(item.discussionUrl));
  assert.match(prompt, /这是我的开场白/);
  assert.match(prompt, /【待实测】/);
  assert.match(prompt, /"评论": 0/);
  assert.doesNotMatch(prompt, /"点赞":|undefined/);
  assert.ok(prompt.length < 4000);
});

test('copying a creator prompt omits share tokens but retains the post link', () => {
  const item = {
    kind: 'creator',
    title: 'AI 实测',
    platform: 'xhs',
    url: 'https://www.xiaohongshu.com/explore/abc?xsec_token=private',
  };
  const prompt = makePrompt(item);
  assert.match(prompt, /explore\/abc/);
  assert.doesNotMatch(prompt, /xsec_token|private/);
});
