// Read the same public feeds as prepare-digest.js, without touching digest history.

const upstream = 'https://raw.githubusercontent.com/zarazhangrui/follow-builders/main/';
const files = { x: 'feed-x.json', youtube: 'feed-podcasts.json' };
const newsWindow = 72 * 3600 * 1000;
const ai =
  /\b(?:ai|genai|agi|llms?|gpt\w*|chatgpt|openai|anthropic|claude\w*|codex|cursor|copilot|deepmind|gemini\w*|grok|deepseek|qwen\w*|mistral|llama\w*|kimi|astra|openclaw|midjourney|generative|agentic|coding agents?|artificial intelligence|machine learning|deep learning|neural|transformers?|diffusion models?|language models?|vibe coding)\b|大模型|人工智能|智能体/i;
const builderTerms =
  /\b(?:prompts?|models?|agents?|tokens?|inference|reasoning|ml|mcp|fine-tun\w*|composer|vercel|replit|hugging face|project genie)\b/i;

function clean(value) {
  return typeof value === 'string' ? value.replaceAll('&amp;', '&').trim() : '';
}

function iso(value) {
  const date = Date.parse(clean(value));
  return Number.isFinite(date) ? new Date(date).toISOString() : null;
}

function link(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    /* Invalid or missing URL. */
  }
  return '';
}

function metric(key, value) {
  return Number.isSafeInteger(value) && value >= 0 ? { [key]: value } : {};
}

function tweets(account) {
  if (!Array.isArray(account?.tweets)) return [];
  return account.tweets.map((tweet) => {
    const body = clean(tweet?.text)
      .replace(/https?:\/\/t\.co\/\S+/gi, '')
      .trim();
    if (!ai.test(body) && !builderTerms.test(body)) return null;
    const headline = body.replace(/\s+/g, ' ');
    return {
      author: clean(account.name) || clean(account.handle),
      title: headline.length > 120 ? headline.slice(0, 119) + '…' : headline,
      body: body.slice(0, 4000),
      url: link(tweet.url),
      publishedAt: iso(tweet.createdAt),
      ...metric('likes', tweet.likes),
      ...metric('comments', tweet.replies),
      ...metric('shares', tweet.retweets),
    };
  });
}

function podcast(episode) {
  // Newer feeds sometimes link to a channel and identify episodes by GUID.
  return {
    author: clean(episode?.name),
    title: clean(episode?.title),
    body: clean(episode?.transcript).slice(0, 1800),
    url: link(episode?.url),
    publishedAt: iso(episode?.publishedAt),
  };
}

function story(hit, now) {
  const title = clean(hit?.title);
  const publishedAt = iso(hit?.created_at);
  const age = now - Date.parse(publishedAt);
  if (
    !ai.test(title) ||
    !/^\d+$/.test(hit.objectID) ||
    age > newsWindow ||
    age < 0 ||
    !Number.isSafeInteger(hit.points) ||
    hit.points < 50
  )
    return null;
  const discussionUrl = 'https://news.ycombinator.com/item?id=' + hit.objectID;
  return {
    author: clean(hit.author) || 'Hacker News',
    title,
    publishedAt,
    discussionUrl,
    url: link(hit.url) || discussionUrl,
    body: '', // HN supplies a headline and discussion, not an article summary.
    points: hit.points,
    ...metric('comments', hit.num_comments),
  };
}

async function source(platform, read, now) {
  try {
    const feed = await read();
    const records =
      platform === 'x'
        ? feed.x.flatMap(tweets)
        : platform === 'youtube'
          ? feed.podcasts.map(podcast)
          : feed.hits.map((hit) => story(hit, now));
    const items = records
      .filter((item) => item?.url && item.author && item.title && item.publishedAt)
      .map((item) => ({ kind: platform === 'hn' ? 'news' : 'builder', platform, ...item }));
    const generatedAt = platform === 'hn' ? new Date(now).toISOString() : iso(feed.generatedAt);
    return { platform, generatedAt, items };
  } catch (err) {
    const error =
      err?.name === 'TimeoutError'
        ? '连接超时'
        : err?.status
          ? '请求失败（HTTP ' + err.status + '）'
          : '无法读取数据源';
    return { platform, generatedAt: null, items: [], error };
  }
}

async function request(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw Object.assign(new Error(), { status: res.status });
  return res.json();
}

export async function fetchFeeds() {
  const now = Date.now();
  const news = new URL('https://hn.algolia.com/api/v1/search');
  news.search = new URLSearchParams({
    tags: 'story',
    numericFilters: 'created_at_i>' + Math.floor((now - newsWindow) / 1000) + ',points>=50',
    hitsPerPage: '150',
  });
  return Promise.all([
    ...Object.entries(files).map(([platform, path]) =>
      source(platform, () => request(upstream + path), now),
    ),
    source('hn', () => request(news.href), now),
  ]);
}

export async function bundledFeeds() {
  const { readFile } = await import('node:fs/promises');
  return Promise.all(
    Object.entries(files).map(([platform, path]) =>
      source(platform, async () =>
        JSON.parse(await readFile(new URL('../../' + path, import.meta.url), 'utf8')),
      ),
    ),
  );
}
