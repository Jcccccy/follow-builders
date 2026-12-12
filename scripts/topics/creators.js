// Local-only helpers. Never follow a short link or fetch a creator's account.
const fields = {
  platform: ['平台', '来源平台'],
  author: ['博主', '作者', '博主昵称', '昵称', '账号', 'creator'],
  title: ['标题', '作品标题', '笔记标题', '视频标题'],
  url: ['链接', '作品链接', '原文链接', '分享链接', 'link'],
  publishedAt: ['发布时间', '发布日期', '日期', 'date'],
  likes: ['点赞', '点赞数', '赞', '获赞'],
  saves: ['收藏', '收藏数', 'favorites'],
  comments: ['评论', '评论数'],
  shares: ['转发', '分享', '转发数', '分享数'],
  views: ['播放', '播放量', '观看数', '浏览量'],
  baseline: ['日常赞', '日常点赞', '日常赞中位数', '点赞中位数', '平时点赞'],
  body: ['备注', '正文', '描述', '文案', '内容', 'notes'],
};
const key = (name) =>
  name
    .trim()
    .replace(/[_\s-]/g, '')
    .toLowerCase();
const columns = new Map(
  Object.entries(fields).flatMap(([name, labels]) => [name, ...labels].map((label) => [key(label), name])),
);
const platforms = new Map([
  ['抖音', 'douyin'],
  ['douyin', 'douyin'],
  ['小红书', 'xhs'],
  ['xhs', 'xhs'],
  ['xiaohongshu', 'xhs'],
]);

export function parseCount(value) {
  if (value == null) return undefined;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const str = value.normalize('NFKC').trim().toLowerCase();
    if (!str) return undefined;
    const match = str.match(/^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*([万wk千亿]?)$/);
    if (match) {
      const power = { '': 0, k: 3, 千: 3, w: 4, 万: 4, 亿: 8 }[match[3]];
      const fraction = (match[2] || '').replace(/0+$/, '');
      // Use digits directly to avoid floating point errors such as 1.001k.
      const count = Number(match[1].replaceAll(',', '') + fraction.padEnd(power, '0'));
      if (fraction.length <= power && Number.isSafeInteger(count)) return count;
    }
  }
  throw new Error('请填写非负整数或带单位的数字，如 800、1.2万、3w');
}

function postLink(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null;
  const { hostname: host, pathname: path } = url;
  if (
    (host === 'v.douyin.com' && /^\/[\w-]+\/?$/.test(path)) ||
    (/^(?:www\.|m\.)?(?:douyin|iesdouyin)\.com$/.test(host) &&
      (/^\/(?:share\/)?(?:video|note|slides)\/\d+\/?$/.test(path) ||
        /^\d+$/.test(url.searchParams.get('modal_id') || '')))
  ) {
    return { url: url.href, platform: 'douyin' };
  }
  if (
    (/^(?:www\.)?xhslink\.com$/.test(host) && /^\/(?:[\w-]+\/)?[\w-]+\/?$/.test(path)) ||
    (/^(?:www\.|m\.)?xiaohongshu\.com$/.test(host) &&
      /^\/(?:explore|discovery\/item|user\/profile\/[\w-]+)\/[\w-]+\/?$/.test(path))
  ) {
    return { url: url.href, platform: 'xhs' };
  }
  return null;
}

export function parseShare(text) {
  const raw = String(text ?? '').trim();
  const result = { title: '', platform: '', url: '', author: '' };
  let prefix = raw;
  for (const match of raw.matchAll(/https?:\/\/[^\s<>"'，。！？、；：）】\u4e00-\u9fff]+/gi)) {
    const link = postLink(match[0].replace(/[.,!)\];]+$/, ''));
    if (link) {
      Object.assign(result, link);
      prefix = raw.slice(0, match.index).trim();
      break;
    }
  }
  const douyin = prefix.match(/【([^】]+?)的作品】/);
  const xhs = prefix.match(/^(?:\d+\s+)?(.+?)\s*发布了?一篇小红书笔记/);
  const webTitle = prefix.match(/^(.+?)\s+-\s+(.+?)\s*\|\s*小红书/);
  if (douyin) {
    result.author = douyin[1].trim();
    prefix = prefix.slice(douyin.index + douyin[0].length);
    result.platform ||= 'douyin';
  } else if (xhs || webTitle) {
    result.author = (xhs?.[1] || webTitle[2]).trim();
    prefix = webTitle?.[1] || '';
    result.platform ||= 'xhs';
  }
  result.title = prefix
    .replace(/^.*?复制打开抖音[，,\s]*(?:看看)?/, '')
    .replace(/[,，\s]*复制(?:本条信息|后打开|此链接).*$/s, '')
    .trim();
  return result;
}

function published(value) {
  if (!value) return '';
  // A date without a timezone is a Beijing date, even on a device in another zone.
  const m = value.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/i,
  );
  if (m) {
    const [, y, mo, d, h = '00', min = '00', s = '00', fraction = '', zone = '+08:00'] = m;
    const date = y + '-' + mo.padStart(2, '0') + '-' + d.padStart(2, '0');
    const epoch = Date.parse(date + 'T' + h + ':' + min + ':' + s + fraction + zone);
    if (Number.isFinite(epoch) && +h < 24 && new Date(date).toISOString().startsWith(date)) {
      return new Date(epoch).toISOString();
    }
  }
  throw new Error('发布时间无效，请用 YYYY-MM-DD 或 ISO 时间，未知可留空');
}

// CSV and TSV share the same quoting rules, including doubled quotes and multiline data.
function* table(text) {
  const delimiter = text.split('\n', 1)[0].includes('\t') ? '\t' : ',';
  let cells = [],
    field = '',
    quoted = false,
    closed = false,
    line = 1,
    start = 1;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      } else {
        field += c;
        if (c === '\n') line++;
      }
    } else if (c === delimiter || c === '\n' || c === '\r') {
      cells.push(field.trim());
      field = '';
      closed = false;
      if (c === delimiter) continue;
      if (cells.some(Boolean)) yield { cells, line: start };
      cells = [];
      if (c === '\r' && text[i + 1] === '\n') i++;
      start = ++line;
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (closed && !/\s/.test(c)) throw new Error('第 ' + start + ' 行的引号后缺少分隔符');
    else field += c;
  }
  if (quoted) throw new Error('第 ' + start + ' 行的双引号未闭合');
}

function* records(text) {
  if (/^[\[{]/.test(text)) {
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error('JSON 格式错误，请检查引号和逗号');
    }
    const posts = Array.isArray(json) ? json : json.items;
    if (!Array.isArray(posts)) throw new Error('请提供 JSON 数组或包含 items 数组的对象');
    for (const [i, row] of posts.entries()) yield { row, line: i + 1 };
    return;
  }
  let headers;
  for (const { cells, line } of table(text)) {
    if (!headers) {
      headers = cells;
      const names = headers.map((label) => columns.get(key(label))).filter(Boolean);
      if (!names.includes('url') || !names.includes('title')) throw new Error('表头至少要有标题和链接两列');
      if (new Set(names).size !== names.length) throw new Error('表头有重复列');
      continue;
    }
    if (cells.length !== headers.length) throw new Error('第 ' + line + ' 行的列数与表头不符');
    yield { row: Object.fromEntries(headers.map((label, i) => [label, cells[i]])), line };
  }
}

function convert(row, defaults) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('作品数据应为对象');
  const data = {};
  for (const [label, val] of Object.entries(row)) {
    const name = columns.get(key(label));
    if (!name || val == null) continue;
    if (typeof val !== 'string' && typeof val !== 'number') throw new Error(fields[name][0] + '格式无效');
    data[name] = typeof val === 'string' ? val.trim() : val;
  }
  const link = postLink(data.url);
  if (!link) throw new Error('请提供抖音或小红书的作品链接');
  const platform = data.platform || defaults.platform;
  if (platform && platforms.get(key(String(platform))) !== link.platform)
    throw new Error('平台与作品链接不符');
  const author = String(data.author || defaults.author || '').trim();
  const title = String(data.title || '').trim();
  if (!author || !title) throw new Error('博主和标题不能为空');
  const item = {
    kind: 'creator',
    ...link,
    author,
    title,
    body: String(data.body ?? ''),
    publishedAt: published(String(data.publishedAt ?? '')),
  };
  for (const name of ['likes', 'saves', 'comments', 'shares', 'views', 'baseline']) {
    try {
      const count = parseCount(data[name]);
      if (count != null) item[name] = count;
    } catch (err) {
      throw new Error(fields[name][0] + '有误，' + err.message);
    }
  }
  return item;
}

export function parsePosts(text, defaults = {}) {
  const posts = [];
  // Do not trim leading tabs (a blank first column can use the selected creator).
  for (const { row, line } of records(
    String(text ?? '')
      .replace(/^\uFEFF/, '')
      .replace(/^\s+(?=[\[{])/, ''),
  )) {
    if (posts.length >= 500) throw new Error('每次最多导入 500 条作品');
    try {
      posts.push(convert(row, defaults));
    } catch (err) {
      throw new Error('第 ' + line + ' 行：' + err.message);
    }
  }
  if (!posts.length) throw new Error('未找到作品，请添加至少一条数据');
  return posts;
}
