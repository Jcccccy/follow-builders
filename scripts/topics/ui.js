import { labels, day, safeUrl, stages } from './model.js';

const icons = {
  plus: 'M12 5v14M5 12h14',
  light: 'M9 18h6m-5 3h4M9 15c0-3-4-3-4-7a7 7 0 0 1 14 0c0 4-4 4-4 7Z',
  spark:
    'M11 3c.7 6.6 2.8 8.3 9 9-6.2.7-8.3 2.4-9 9-.7-6.6-2.8-8.3-9-9 6.2-.7 8.3-2.4 9-9ZM20 2v5m-2.5-2.5h5',
  refresh: 'M20 10a8.5 8.5 0 0 0-15-3l-2 3m0-6v6h6m-5 4a8.5 8.5 0 0 0 15 3l2-3m0 6v-6h-6',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5L21 21',
  save: 'M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21Z',
  play: 'M5 5 20 12 5 19Z',
  prev: 'm14 6-6 6 6 6',
  next: 'm10 6 6 6-6 6',
  check: 'm4 13 5 5L20 6',
  close: 'M6 6l12 12M18 6 6 18',
  sort: 'M4 6h16M4 12h11M4 18h6',
  calendar: 'M7 2v4m10-4v4M3 10h18M5 4h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z',
  heart: 'M12 21 3.9 13C-2 6 6 0 12 6.6 18 0 26 6 20.1 13Z',
  comment: 'M20 12a8.5 8.5 0 1 0-15.6 4.7L3 21l4.5-1.4A8.5 8.5 0 0 0 20 12Z',
  trend: 'm3 17 7-7 4 4 7-8m-6 0h6v6',
  copy: 'M10 8h9q2 0 2 2v9q0 2-2 2h-9q-2 0-2-2v-9q0-2 2-2ZM15 5V4q0-1-1-1H4Q3 3 3 4v10q0 1 1 1h1',
  settings:
    'M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Zm7 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0Z',
  edit: 'm15 5 4 4M4 20l5-1L21 7l-4-4L5 15Z',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
  person: 'M5 21v-2a7 6 0 0 1 14 0v2M8 6a4 4 0 1 0 8 0 4 4 0 1 0-8 0Z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18ZM12 7v5l3 2',
  link: 'm9 15 6-6m-4-2 2-2a4.2 4.2 0 1 1 6 6l-2 2m-4 4-2 2a4.2 4.2 0 1 1-6-6l2-2',
  down: 'm6 10 6 6 6-6',
};
export function icon(key, size = 18, solid = false) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${solid ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
}
export const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const number = (n) => n.toLocaleString('en-US');
export const btn = (act, html, cls = '', id = '', label = '') =>
  `<button type="button" class="${cls}" data-act="${act}" data-id="${esc(id)}" ${label ? 'aria-label="' + esc(label) + '" title="' + esc(label) + '"' : ''}>${html}</button>`;
export const link = (url, text) =>
  safeUrl(url)
    ? `<a rel="noopener noreferrer" target="_blank" href="${esc(safeUrl(url))}">${icon('link', 15)}${esc(text)}</a>`
    : '';
export const options = (list, selected) =>
  Object.entries(list)
    .map(([k, v]) => `<option value="${esc(k)}" ${selected === k ? 'selected' : ''}>${esc(v)}</option>`)
    .join('');
export const zhDate = (d, full = false) => {
  const date = day(d),
    today = day(new Date().toISOString());
  if (!date) return '日期未知';
  if (full) return date + ' ' + new Date(Date.parse(d) + 8 * 3600e3).toISOString().slice(11, 16);
  if (date === today) return '今天';
  if (date.slice(0, 4) === today.slice(0, 4)) return +date.slice(5, 7) + '月' + +date.slice(8) + '日';
  return date;
};

function badge(platform) {
  const logos = {
    x: '𝕏',
    hn: 'Y',
    youtube: icon('play', 13, true),
    manual: icon('light', 16),
    douyin: '♪',
    xhs: '小红书',
  };
  return `<span class="source"><b class="logo ${platform}">${logos[platform]}</b>${platform === 'xhs' ? '' : labels[platform]}</span>`;
}
export function metrics(row, full = false) {
  const { item: i } = row;
  const metrics = [
    ['likes', 'heart', '点赞'],
    ['points', 'trend', '积分'],
    ['saves', 'save', '收藏'],
    ['comments', 'comment', '评论'],
    ['shares', '', '转发'],
    ['views', '', '播放'],
  ];
  let known = metrics.filter(([k]) => i[k] != null);
  if (!full) known = known.slice(0, 2);
  if (!known.length) return i.kind === 'creator' ? '<span>互动待补</span>' : '';
  return known
    .map(
      ([k, glyph, label]) =>
        `<span class="metric" title="${label}" aria-label="${label} ${number(i[k])}">${glyph ? icon(glyph, 16) : ''}${number(i[k])}${full || !glyph || k === 'points' ? ' ' + label : ''}</span>`,
    )
    .join('');
}
export const multiple = (cmp) =>
  (cmp.ratio > 0 && cmp.ratio < 0.1 ? '<0.1' : Number(cmp.ratio.toFixed(1))) + ' 倍';
export function hero(row, position, count) {
  if (!row) return '';
  const { id, item: i, brief: b, stage } = row;
  return `<section class="hero" aria-label="优先推荐">
    <img class="camera" src="./camera.svg" alt="">
    <div class="feature">
      <div class="feature-meta"><strong>${icon('spark', 17, true)} 今日推荐</strong><span>${esc(i.author)}</span><i></i>${esc(zhDate(i.publishedAt))}${i.likes != null ? '<i></i>' + number(i.likes) + ' 赞' : i.points != null ? '<i></i>' + number(i.points) + ' 积分' : ''}</div>
      <h2>${esc(b.title)}</h2>
      <p>${esc(b.angle)}</p>
      <div class="feature-buttons">${btn('detail', icon('play', 16, true) + '查看拍法', 'button dark', id)}${btn('pin', icon(stage ? 'check' : 'save', 17) + (stage ? '已加入清单' : '加入清单'), 'button outline', id)}</div>
    </div>
    ${count > 1 ? `<div class="pager">${btn('prev', icon('prev', 16), 'round', '', '上一个推荐')}<span>${position + 1} / ${count}</span>${btn('next', icon('next', 16), 'round', '', '下一个推荐')}</div>` : ''}
  </section>`;
}

export function card(row, queue = false) {
  const { id, brief: b, item: i, stage, cmp } = row;
  const byline = i.kind === 'news' ? new URL(i.url).hostname.replace(/^www\./, '') : i.author;
  return `<article class="card">
    <div class="card-top">${badge(i.platform)}<i></i><span class="when">${i.report ? '历史案例' : zhDate(i.publishedAt)}</span>
    ${cmp && cmp.ratio >= 2 ? '<span class="ratio" title="点赞相对同账号中位数">' + icon('trend', 15) + esc(multiple(cmp)) + '</span>' : ''}
    ${btn('pin', icon('save', 20, !!stage), 'pin' + (stage ? ' pinned' : ''), id, stage ? '移出拍摄清单' : '加入拍摄清单')}</div>
    ${btn('detail', esc(b.title), 'headline', id)}
    <p>${esc(b.angle)}</p>
    <div class="card-bottom"><span class="author" title="${esc(byline)}">${esc(byline)}</span>
    ${queue ? `<span class="stage">${stages[stage]}</span>` : metrics(row)}</div>
  </article>`;
}

export function detail(row) {
  const { item: i, brief: b, cmp, stage, id } = row;
  const body = i.body && i.body !== i.title ? i.body : '';
  const evidence = cmp
    ? `${cmp.method}为 ${number(cmp.base)} 赞，这条是它的 ${multiple(cmp)}。`
    : i.kind === 'creator'
      ? '可填写平时的点赞中位数，或补齐这条作品发布前至少 5 条带日期和点赞的作品。'
      : '';
  return `<div class="sheet-body">
    <div class="row">${badge(i.platform)} <span class="muted">${esc(i.author)} · ${day(i.publishedAt) || '发布日期未知'}</span></div>
    <h2>${esc(b.title)}</h2><p>${esc(b.angle)}</p>
    <section class="hook"><h3>前 3 秒怎么说</h3><p>${esc(b.hook)}</p></section>
    <h3>怎么拍 <small>约 30 秒</small></h3>
    ${b.shots.map((s, k) => `<div class="shot"><b>${['0–5 秒', '5–20 秒', '20–30 秒'][k]}</b><span>${esc(s)}</span></div>`).join('')}
    <h3>开拍前核对</h3><p>${esc(b.check)}</p>
    <section class="evidence"><h3>${i.kind === 'idea' ? '灵感原文' : '选题依据'}</h3>
      <div class="row stats">${metrics(row, true)}</div>
      ${evidence ? '<p>' + esc(evidence) + '</p>' : ''}
      <strong>${esc(i.title)}</strong>
      ${body ? `<p class="original">${esc(body)}</p>` : ''}
      <div class="row">${link(i.url, i.report ? '数据来源' : i.platform === 'youtube' ? '播客频道' : '打开原文')}${link(i.discussionUrl, i.report ? '作者复盘' : '查看讨论')}</div>
      <small>${i.report ? '历史数据截至 ' + day(i.recordedAt) : i.kind === 'creator' ? '录入于 ' + zhDate(i.recordedAt, true) + ' · 请对照原帖核实' : i.kind === 'idea' ? '个人记录' : '数据时间 ' + zhDate(i.recordedAt, true) + ' · 北京时间'}</small>
    </section>
    ${stage ? `<label>拍摄进度<select id="stage" data-id="${esc(id)}">${options(stages, stage)}</select></label>` : ''}
    <div class="row secondary">${btn('edit', icon('edit', 16) + '修改拍法', 'textbtn', id)}${btn('prompt', icon('copy', 16) + '复制 AI 提示词', 'textbtn', id)}
    ${i.kind === 'creator' && !i.report ? btn('amend', '更新数据', 'textbtn', id) : ''}
    ${['idea', 'creator'].includes(i.kind) ? btn('delete', '删除记录', 'danger', id) : ''}</div>
  </div><div class="sheet-foot">${btn('copy', icon('copy', 16) + '复制拍摄稿', 'button', id)}${btn('pin', icon(stage ? 'check' : 'save', 16) + (stage ? '移出清单' : '加入拍摄清单'), 'button dark', id)}</div>`;
}
