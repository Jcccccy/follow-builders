import { makeBrief } from './brief.js';

export const labels = {
  x: 'X',
  youtube: 'AI 播客',
  hn: 'Hacker News',
  xhs: '小红书',
  douyin: '抖音',
  manual: '我的灵感',
};
export const stages = { saved: '待拍摄', filming: '制作中', published: '已发布' };
export const day = (value) =>
  Number.isFinite(Date.parse(value))
    ? new Date(Date.parse(value) + 8 * 3600e3).toISOString().slice(0, 10)
    : '';
export function safeUrl(value) {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    /* Missing or malformed. */
  }
  return '';
}

export function profileUrl(platform, value) {
  if (!value) return '';
  const u = new URL(safeUrl(value) || 'https://invalid.local');
  const domain = platform === 'xhs' ? /(^|\.)(xiaohongshu|xhslink)\.com$/ : /(^|\.)douyin\.com$/;
  if (!domain.test(u.hostname) || u.pathname === '/') throw new Error('请核对博主主页的链接和平台');
  return u.origin + u.pathname;
}

export function keyOf(item) {
  if (item.kind === 'idea') return 'idea:' + item.id;
  if (item.platform === 'youtube') return 'podcast:' + item.author + ':' + item.title;
  const url = new URL(item.url);
  if (item.platform === 'douyin' && url.searchParams.has('modal_id'))
    return 'douyin:' + url.searchParams.get('modal_id');
  if (item.kind === 'creator' && !item.report)
    return item.platform + ':' + url.pathname.split('/').filter(Boolean).pop();
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|ref$|fbclid$)/i.test(key)) url.searchParams.delete(key);
  return item.platform + ':' + url.hostname + url.pathname.replace(/\/$/, '') + url.search;
}
export const creatorKey = (item) => item.platform + ':' + item.author.trim().toLowerCase();

export function median(values) {
  if (!values.length) return null;
  const xs = [...values].sort((a, b) => a - b);
  const m = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2;
}

// Compare an individual post only with older observations by the same account.
// Undated entries must not leak into a chronological baseline.
export function comparison(item, posts) {
  if (item.kind !== 'creator' || item.likes == null) return null;
  let base = item.baseline,
    method = item.report ? '历史报告中的全号中位数' : '手填的日常点赞中位数';
  if (base == null && item.publishedAt) {
    const prior = posts
      .filter(
        (post) =>
          post.kind === 'creator' &&
          creatorKey(post) === creatorKey(item) &&
          !post.report &&
          post.publishedAt &&
          post.publishedAt < item.publishedAt &&
          post.likes != null,
      )
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, 10);
    if (prior.length < 5) return null;
    base = median(prior.map((x) => x.likes));
    method = '此前录入的 ' + prior.length + ' 条同账号作品点赞中位数';
  }
  return base > 0 ? { base, method, ratio: item.likes / base } : null;
}

export function mergeFeeds(previous, incoming) {
  const groups = new Map(previous.map((g) => [g.platform, g]));
  for (const g of incoming) {
    const old = groups.get(g.platform);
    const outdated = old?.generatedAt && g.generatedAt && g.generatedAt < old.generatedAt;
    if ((g.error || outdated) && old)
      groups.set(g.platform, { ...old, error: g.error || '源时间早于缓存' });
    else groups.set(g.platform, g);
  }
  return [...groups.values()];
}

export function addPosts(data, items, now = new Date().toISOString()) {
  const byKey = new Map(data.posts.map((p) => [keyOf(p), p]));
  for (const post of items) {
    // Preserve known metrics and dates on a partial re-import.
    const key = keyOf(post),
      old = byKey.get(key);
    const value = {
      ...old,
      ...post,
      recordedAt: now,
      publishedAt: post.publishedAt || old?.publishedAt || '',
      body: post.body || old?.body || '',
    };
    byKey.set(key, value);
    if (data.queue[key]) data.queue[key].item = value;
    if (post.kind === 'creator' && !data.profiles.some((p) => creatorKey(p) === creatorKey(post))) {
      data.profiles.push({ platform: post.platform, author: post.author, url: '' });
    }
  }
  data.posts = [...byKey.values()];
}

export function createData(seed = {}) {
  return { version: 1, posts: seed.posts || [], profiles: seed.profiles || [], queue: {} };
}

export function readData(text) {
  const data = JSON.parse(text);
  const invalid = () => {
    throw new Error('备份格式有误，请选择本工具导出的 JSON 文件');
  };
  function validateBrief(b) {
    if (b == null) return;
    if (
      !Array.isArray(b.shots) ||
      b.shots.length !== 3 ||
      ![b.title, b.angle, b.check, b.hook, ...b.shots].every((s) => typeof s === 'string')
    )
      invalid();
  }
  if (
    data?.version !== 1 ||
    !Array.isArray(data.posts) ||
    !Array.isArray(data.profiles) ||
    !data.queue ||
    typeof data.queue !== 'object' ||
    Array.isArray(data.queue)
  )
    invalid();
  for (const p of data.profiles) {
    if (!['xhs', 'douyin'].includes(p?.platform) || typeof p.author !== 'string' || !p.author.trim())
      invalid();
    p.url = profileUrl(p.platform, p.url);
  }
  for (const p of [...data.posts, ...Object.values(data.queue).map((q) => q?.item)]) {
    if (
      !p ||
      !Object.hasOwn(labels, p.platform) ||
      typeof p.title !== 'string' ||
      typeof p.author !== 'string' ||
      !['idea', 'creator', 'builder', 'news'].includes(p.kind) ||
      (p.kind !== 'idea' && !safeUrl(p.url)) ||
      (p.kind === 'idea' && (typeof p.id !== 'string' || !p.id || p.url)) ||
      typeof p.publishedAt !== 'string' ||
      (p.publishedAt && !day(p.publishedAt))
    )
      invalid();
    if (p.discussionUrl && !safeUrl(p.discussionUrl)) invalid();
    validateBrief(p.suggestion);
    for (const name of ['likes', 'saves', 'comments', 'views', 'shares', 'points', 'baseline']) {
      if (p[name] != null && (!Number.isSafeInteger(p[name]) || p[name] < 0)) invalid();
    }
  }
  for (const [id, q] of Object.entries(data.queue)) {
    if (id !== keyOf(q.item) || !Object.hasOwn(stages, q.stage)) invalid();
    if (q.at != null && (typeof q.at !== 'string' || !day(q.at))) invalid();
    validateBrief(q.brief);
  }
  return data;
}

export function rank(data, feeds, now = Date.now(), history = data.posts) {
  const items = new Map();
  for (const group of feeds)
    for (const item of group.items) {
      const key = keyOf(item);
      if (!items.has(key)) items.set(key, { ...item, recordedAt: group.generatedAt });
    }
  for (const post of data.posts) items.set(keyOf(post), post);
  const rows = [];
  for (const [id, item] of items) {
    const q = data.queue[id];
    const brief = q?.brief || item.suggestion || makeBrief(item);
    const cmp = comparison(item, history);
    const age = (now - Date.parse(item.publishedAt)) / 3600e3;
    const recency = age >= 0 ? Math.max(0, 30 - age * 0.5) : 0;
    const practical =
      /time.based|\bvs\b|transcribe|model picker|coding|\.js\b|blender|writing|write docs|persistent reasoning|教程|实测|对比/i.test(
        item.title + ' ' + item.body,
      );
    const generic = /这条消息，跟我|值得跟进吗|听完这期访谈/.test(brief.title);
    // Scores are only for ordering. Never present a made-up number as engagement.
    const heat =
      item.kind === 'creator'
        ? cmp
          ? Math.log2(1 + cmp.ratio) * 11
          : 0
        : 3 * Math.log2(1 + (item.points ?? item.likes ?? 0));
    const score =
      recency +
      Math.min(item.kind === 'creator' ? 45 : 30, heat) +
      (practical ? 19 : 0) -
      (generic ? 24 : 0) +
      (item.kind === 'idea' ? 29 : 0) -
      (/\breset|birthday|year ago/i.test(item.title) ? 16 : 0);
    rows.push({ id, item, brief, cmp, score, heat, stage: q?.stage });
  }
  return rows.sort(
    (a, b) => b.score - a.score || (b.item.publishedAt || '').localeCompare(a.item.publishedAt || ''),
  );
}

export function filterRows(list, { todayOnly, hitsOnly }, now = Date.now()) {
  const today = day(new Date(now).toISOString());
  return list.filter(
    (row) =>
      (!todayOnly || (day(row.item.publishedAt) === today && Date.parse(row.item.publishedAt) <= now)) &&
      (!hitsOnly || row.cmp?.ratio >= 2),
  );
}

export function pickHighlights(rows, now = Date.now()) {
  const titles = new Set(),
    authors = new Set(),
    picks = [];
  for (const row of rows) {
    const age = now - Date.parse(row.item.publishedAt);
    if (
      row.stage === 'published' ||
      !(age >= 0 && age < 72 * 3600e3) ||
      titles.has(row.brief.title) ||
      authors.has(row.item.author)
    )
      continue;
    titles.add(row.brief.title);
    authors.add(row.item.author);
    picks.push(row);
    if (picks.length === 3) break;
  }
  return picks;
}
