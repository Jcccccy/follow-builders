import { fetchFeeds } from './feeds.js';
import { makePrompt, shareLink } from './brief.js';
import { parseShare, parsePosts } from './creators.js';
import {
  day,
  keyOf,
  creatorKey,
  labels,
  stages,
  createData,
  readData,
  addPosts,
  mergeFeeds,
  rank,
  filterRows,
  pickHighlights,
  profileUrl,
  median,
} from './model.js';
import { icon, esc, btn, link, options, number, zhDate, hero, card, detail } from './ui.js';

const $ = (key) => document.getElementById(key);
const panel = $('panel');
const DATA = 'kaipai.data.v1',
  CACHE = 'kaipai.public.v1';
const platforms = { xhs: '小红书', douyin: '抖音' };
const filters = {
  all: '全部',
  builder: '从业者动态',
  news: '热门新闻',
  creator: '博主作品',
  idea: '我的灵感',
};
let data,
  groups = [],
  rows = [],
  picks = [],
  queue = [],
  syncing = false,
  proxy = false;
let page = 'home',
  filter = 'all',
  sort = 'rank',
  keyword = '',
  focus = '',
  position = 0,
  limit = 12;
let toastTimer,
  storageBlocked = false,
  todayOnly = false,
  hitsOnly = false;

function toast(message) {
  const el = $('toast');
  // A native modal lives above the normal stacking context.
  (panel.open ? panel : document.body).append(el);
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 3100);
}
function save(change) {
  const next = structuredClone(data);
  change(next);
  if (storageBlocked) throw new Error('浏览器存储不可用，请允许本站保存数据后再试');
  try {
    localStorage.setItem(DATA, JSON.stringify(next));
  } catch {
    throw new Error('保存失败，请先导出备份，检查浏览器存储空间');
  }
  data = next;
  update();
}
function update() {
  rows = rank(data, groups);
  queue = rank(
    { ...data, posts: Object.values(data.queue).map((q) => q.item) },
    [],
    Date.now(),
    data.posts,
  ).sort((a, b) => (data.queue[b.id].at || '').localeCompare(data.queue[a.id].at || ''));
  picks = pickHighlights(rows);
  position = Math.min(position, Math.max(0, picks.length - 1));
  render();
}
function find(id) {
  return (page === 'queue' ? queue : rows).find((r) => r.id === id) || queue.find((r) => r.id === id);
}
function go(next = 'home', which = 'all', who = '') {
  todayOnly = false;
  hitsOnly = false;
  page = next;
  filter = which;
  focus = who;
  limit = 12;
  keyword = '';
  sort = 'rank';
  position = 0;
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}
const heading = (title) => `<div class="heading"><h1>${title}</h1></div>`;
function syncLabel() {
  const failed = groups.filter((g) => g.error).length;
  return syncing ? '正在更新' : failed ? failed + ' 个源未更新' : '刷新动态';
}
function render() {
  $('nav').innerHTML = Object.entries({ home: '发现选题', queue: '拍摄清单', profiles: '关注博主' })
    .map(([key, text]) =>
      btn(
        key,
        text + (key === 'queue' && queue.length ? '<em>' + queue.length + '</em>' : ''),
        page === key ? 'active' : '',
      ),
    )
    .join('');
  $('actions').innerHTML =
    btn('settings', icon('settings', 21), 'iconbtn', '', '数据与设置') +
    btn('add', icon('plus', 20) + '记灵感', 'button dark');
  if (page === 'profiles') return showProfiles();
  const home = page === 'home';
  const today = new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Shanghai',
  }).format(new Date());
  const isOld = !picks.length && rows.length > 0 && !keyword && filter === 'all';
  $('main').innerHTML = home
    ? `<div class="heading"><h1>今天拍什么<span>？</span></h1><div class="date">${icon('calendar', 17)}${today}</div>
      ${btn('sync', icon('refresh', 16) + syncLabel(), 'sync' + (syncing ? ' busy' : ''))}</div>
      <div id="hero">${hero(picks[position], position, picks.length)}</div>
      ${isOld ? '<p class="notice">近 72 小时没有新的可推荐选题。下方保留原始日期，方便回看。</p>' : ''}
      ${!syncing && groups.some((g) => g.error) ? '<div class="notice">部分来源未能刷新，已保留可用的历史数据。' + btn('settings', '查看来源状态', 'textbtn') + '</div>' : ''}`
    : heading('拍摄清单');
  $('main').insertAdjacentHTML(
    'beforeend',
    `
    <section class="pool">
      <div class="pool-title">${home ? '<h2>选题池</h2>' : ''}<span id="total"></span>
        <label class="search">${icon('search', 18)}<input type="search" id="keyword" value="${esc(keyword)}" placeholder="搜索选题或博主" aria-label="搜索选题或博主"></label>
        <label class="sort">${icon('sort', 18)}<select aria-label="排序" id="sort">${options({ rank: home ? '综合推荐' : '加入时间', recent: '最新发布', heat: '热度优先' }, sort)}</select>${icon('down', 15)}</label>
      </div>
      <div class="filters" id="filters"></div>
      <div id="context" class="context"></div>
      <div class="grid" id="grid"></div><div id="more"></div>
    </section>
    <footer>开拍 · Follow Builders <span>个人数据保存在本浏览器</span> ${btn('settings', '管理与备份', 'textbtn')}</footer>`,
  );
  $('keyword').oninput = (e) => {
    keyword = e.target.value;
    limit = 12;
    paintList();
  };
  $('sort').onchange = (e) => {
    sort = e.target.value;
    limit = 12;
    paintList();
  };
  paintList();
}
function paintList() {
  const home = page === 'home',
    list = home ? rows : queue;
  const visible = filterRows(list, { todayOnly });
  const match = (row, k) => k === 'all' || (home ? row.item.kind : row.stage) === k;
  const choices = home ? filters : { all: '全部', ...stages };
  $('filters').innerHTML = Object.entries(choices)
    .map(([k, v]) =>
      btn(
        'filter',
        v + ' <em>' + visible.filter((r) => match(r, k)).length + '</em>',
        filter === k ? 'chip selected' : 'chip',
        k,
      ),
    )
    .join('');
  if (home) {
    $('filters').insertAdjacentHTML(
      'beforeend',
      btn(
        'today',
        icon(todayOnly ? 'check' : 'calendar', 15) + '只看今天',
        'today chip' + (todayOnly ? ' selected' : ''),
      ),
    );
    if (filter === 'creator')
      $('filters').insertAdjacentHTML(
        'beforeend',
        btn(
          'hits',
          icon(hitsOnly ? 'check' : 'trend', 15) + '日常 2 倍以上',
          'chip' + (hitsOnly ? ' selected' : ''),
        ),
      );
  }
  let result = filterRows(visible, { hitsOnly }).filter(
    (r) =>
      match(r, filter) &&
      (!focus || creatorKey(r.item) === focus) &&
      [r.brief.title, r.item.title, r.item.author, r.item.body, r.brief.angle, labels[r.item.platform]]
        .join(' ')
        .toLowerCase()
        .includes(keyword.trim().toLowerCase()),
  );
  if (home) {
    const chosen = pickHighlights(result);
    if (chosen.map((r) => r.id).join() !== picks.map((r) => r.id).join()) position = 0;
    picks = chosen;
    $('hero').innerHTML = hero(picks[position], position, picks.length);
  }
  if (home && filter === 'creator' && sort === 'heat') {
    result.sort((a, b) => (b.cmp?.ratio ?? -1) - (a.cmp?.ratio ?? -1));
  }
  if (sort === 'recent')
    result.sort((a, b) => (b.item.publishedAt || '').localeCompare(a.item.publishedAt || ''));
  if (sort === 'heat' && !(home && filter === 'creator')) result.sort((a, b) => b.heat - a.heat);
  if (sort === 'rank' && home && filter === 'all' && !keyword.trim()) {
    // Lead with a mix of sources. Keep the highlighted item reachable in the list.
    const lead = [];
    for (const kind of ['builder', 'news', 'creator', 'idea']) {
      const row = result.find((r) => r.item.kind === kind && !picks.some((p) => p.id === r.id));
      if (row) lead.push(row);
    }
    result = [...lead, ...result.filter((r) => !lead.includes(r))];
  }
  $('total').textContent = result.length + ' 条';
  $('context').innerHTML =
    home && filter === 'creator'
      ? (focus
          ? btn(
              'unfocus',
              esc(data.profiles.find((p) => creatorKey(p) === focus)?.author) + icon('close', 13),
              'chip selected',
            )
          : '') +
        btn('post', icon('plus', 16) + '录入作品', 'textbtn', focus) +
        btn('import', icon('upload', 16) + '批量导入', 'textbtn', focus)
      : home && filter === 'idea'
        ? btn('add', icon('plus', 16) + '记一条灵感', 'textbtn')
        : '';
  if (!result.length) {
    const searching = !!keyword || !!focus || todayOnly || hitsOnly;
    $('grid').innerHTML = `<div class="empty">${icon(searching ? 'search' : 'light', 34)}
      <h3>${searching ? '没有匹配的选题' : !home ? '这里暂时还没有选题' : filter === 'idea' ? '记下你想亲自试试的事' : filter === 'creator' ? '从一条感兴趣的作品开始' : syncing ? '正在获取动态…' : '暂时没有可展示的动态'}</h3>
      ${searching ? btn('clear', '清空筛选', 'button') : !home ? btn('home', '发现选题', 'button dark') : filter === 'creator' ? btn('post', '录入作品', 'button') : filter === 'idea' ? btn('add', '记灵感', 'button dark') : btn('sync', '刷新动态', 'button')}</div>`;
  } else
    $('grid').innerHTML = result
      .slice(0, limit)
      .map((r) => card(r, !home))
      .join('');
  $('more').innerHTML = result.length > limit ? btn('more', '加载更多 ' + icon('down', 16), 'button') : '';
}
function showProfiles() {
  $('main').innerHTML =
    `<div class="heading"><h1>关注博主</h1><div class="row">${btn('import', icon('upload', 16) + '批量导入', 'button')}${btn('profile', icon('plus', 18) + '添加博主', 'button dark')}</div></div>
    <p class="muted">打开博主主页，复制作品分享文案，或用浏览器扩展选取页面上的作品。这里只记录你导入的内容。</p>
    <div class="grid profiles">${
      data.profiles
        .map((p) => {
          const id = creatorKey(p);
          const posts = data.posts.filter((item) => item.kind === 'creator' && creatorKey(item) === id);
          const typical = median(posts.filter((i) => !i.report && i.likes != null).map((i) => i.likes));
          return `<article class="profile">
        <div class="row"><span class="platform">${labels[p.platform]}</span>${btn('profile', icon('edit', 18), 'iconbtn', id, '编辑博主主页')}</div>
        <h2>${esc(p.author)}</h2>
        <p>${p.handle ? '账号 ' + esc(p.handle) + ' · ' : ''}${posts.length} 条作品</p>
        ${typical != null ? '<p>已录入作品的点赞中位数 ' + number(typical) + '</p>' : ''}
        ${p.url ? link(p.url, '打开主页') : btn('profile', '补充主页链接', 'textbtn', id)}
        <div class="row">${btn('author', '查看作品', 'button', id)}${btn('post', icon('plus', 16) + '录入作品', 'button dark', id)}</div>
      </article>`;
        })
        .join('') ||
      `<div class="empty">${icon('person', 36)}<h3>添加你常看的 AI 博主</h3>${btn('profile', '添加博主', 'button dark')}</div>`
    }</div>
    <p class="muted">对比同一博主过往作品的点赞中位数，减少粉丝量差异带来的影响。日期未知的作品不参与历史基准计算。</p>
    ${btn('help', '怎样从浏览器收集作品？', 'textbtn')}`;
}
function openPanel(title, html, drawer = false) {
  document.body.append($('toast'));
  panel.className = drawer ? 'drawer' : '';
  panel.innerHTML =
    `<div class="panel-head"><h2 id="panel-title">${esc(title)}</h2>${btn('close', icon('close', 20), 'iconbtn', '', '关闭')}</div>` +
    html;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  panel.querySelector('[autofocus]')?.focus();
}
function form(title, body, submit, handler) {
  openPanel(
    title,
    `<form>${body}<div id="error" role="alert"></div><div class="form-actions">${btn('close', '取消', 'button')}<button class="button dark" type="submit">${submit}</button></div></form>`,
  );
  panel.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    try {
      await handler(
        Object.fromEntries(
          Object.entries(values).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
        ),
      );
    } catch (err) {
      $('error').textContent = err.message;
    }
  };
}
const input = (key, label, value = '', placeholder = '', attrs = '') =>
  `<label>${label}<input name="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${attrs}></label>`;
const area = (key, label, value = '', placeholder = '', attrs = '') =>
  `<label>${label}<textarea name="${key}" rows="3" placeholder="${esc(placeholder)}" ${attrs}>${esc(value)}</textarea></label>`;
function addIdea() {
  form(
    '记灵感',
    input(
      'title',
      '想拍什么？',
      '',
      '比如，AI 写的口播怎样才像我说的话？',
      'autofocus required maxlength="200"',
    ) +
      area(
        'body',
        '备注（选填）',
        '',
        '记下刚刚发生的事、想对比的结果，或准备怎么拍。',
        'maxlength="4000"',
      ) +
      btn('post', icon('link', 16) + '从抖音或小红书作品添加', 'textbtn'),
    '保存灵感',
    (v) => {
      if (!v.title) throw new Error('写下一个想法再保存');
      const item = {
        ...v,
        kind: 'idea',
        platform: 'manual',
        id: crypto.randomUUID(),
        author: '我的灵感',
        url: '',
        publishedAt: new Date().toISOString(),
      };
      save((d) => addPosts(d, [item]));
      panel.close();
      go('home', 'idea');
      toast('灵感已记录');
    },
  );
}
function profileForm(id) {
  const p = data.profiles.find((p) => creatorKey(p) === id);
  form(
    p ? '编辑博主' : '添加博主',
    `<label>平台<select name="platform" ${p ? 'disabled' : ''}>${options(platforms, p?.platform)}</select></label>` +
      input('author', '昵称', p?.author, '博主昵称', p ? 'readonly' : 'required autofocus maxlength="80"') +
      input('url', '主页链接（选填）', p?.url, '粘贴抖音或小红书主页链接') +
      (p ? btn('unfollow', '取消关注，保留已录入作品', 'danger', id) : ''),
    '保存',
    (v) => {
      const platform = p?.platform || v.platform;
      if (!v.author) throw new Error('请填写博主昵称');
      const profile = { ...p, platform, author: v.author, url: profileUrl(platform, v.url) };
      if (!p && data.profiles.some((q) => creatorKey(q) === creatorKey(profile)))
        throw new Error('这个博主已在关注列表中');
      save((d) => {
        if (p) d.profiles = d.profiles.map((q) => (creatorKey(q) === id ? profile : q));
        else d.profiles.push(profile);
      });
      panel.close();
      toast('已保存博主');
    },
  );
}
function postForm(id, previous) {
  const p = previous || data.profiles.find((p) => creatorKey(p) === id) || {};
  const stats = [
    ['likes', '点赞'],
    ['saves', '收藏'],
    ['comments', '评论'],
    ['shares', '转发'],
    ['views', '播放'],
    ['baseline', '日常赞中位数'],
  ];
  form(
    previous ? '更新作品' : '录入博主作品',
    input(
      'url',
      '作品链接或分享文案',
      p.kind ? p.url : '',
      '粘贴分享内容，自动识别已有信息',
      previous ? 'required readonly' : 'required autofocus',
    ) +
      input('title', '作品标题', p.title, '原作品在解决什么问题？', 'required maxlength="300"') +
      `<div class="columns"><label>平台<select name="platform">${options(platforms, p.platform)}</select></label>` +
      input('author', '博主', p.author, '选择或输入昵称', 'list="names" required maxlength="80"') +
      '<datalist id="names">' +
      data.profiles.map((q) => `<option value="${esc(q.author)}">${labels[q.platform]}</option>`).join('') +
      '</datalist></div>' +
      input(
        'publishedAt',
        '发布日期（选填）',
        day(p.publishedAt),
        '',
        'type="date" max="' + day(new Date().toISOString()) + '"',
      ) +
      '<div class="columns">' +
      stats.map(([key, label]) => input(key, label, p[key], '可留空')).join('') +
      '</div>' +
      '<small>可输入 1.2万。日常赞不填时，按此前录入的 5–10 条同账号作品计算。</small>' +
      area('body', '我想借鉴什么？', p.body, '选题、开头、演示方法或评论区反馈…') +
      btn('import', '批量导入作品', 'textbtn', previous ? '' : id),
    '保存作品',
    (v) => {
      const items = parsePosts(JSON.stringify([v]));
      save((d) => {
        if (previous) d.posts = d.posts.filter((q) => keyOf(q) !== keyOf(previous));
        addPosts(d, items);
      });
      panel.close();
      go('home', 'creator');
      toast('已保存，点击作品查看拍法');
    },
  );
  const fields = panel.querySelector('form').elements;
  fields.author.onchange = () => {
    const match = data.profiles.find((pro) => pro.author === fields.author.value);
    if (match && !fields.url.value) fields.platform.value = match.platform;
  };
  fields.url.oninput = (e) => {
    const parsed = parseShare(e.target.value);
    if (!parsed.url) return;
    for (const k of ['url', 'title', 'platform', 'author']) if (parsed[k]) fields[k].value = parsed[k];
  };
}
function importForm(id) {
  const p = data.profiles.find((p) => creatorKey(p) === id);
  form(
    '批量导入作品',
    `<p>粘贴扩展复制的 JSON，或带表头的 Excel 表格。也可以选择 CSV、TSV 或 JSON 文件。每次最多 500 条。</p>
    <label>缺省博主<select name="profile">${options({ '': '使用表格中的博主', ...Object.fromEntries(data.profiles.map((q) => [creatorKey(q), labels[q.platform] + ' · ' + q.author])) }, p ? creatorKey(p) : '')}</select></label>
    <input type="file" id="batch-file" accept=".csv,.tsv,.json,.txt" aria-label="作品文件">
    ${area('content', '作品数据', '', '平台,博主,标题,链接,发布时间,点赞,收藏,评论,日常赞', 'required rows="6"')}
    <small>标题与作品链接必填。同一链接会更新数据，每行需有博主昵称或选择缺省博主。</small>
    <div class="row">${btn('template', '下载 CSV 模板', 'textbtn')}${btn('help', '扩展使用说明', 'textbtn')}</div>`,
    '导入作品',
    (v) => {
      const items = parsePosts(
        v.content,
        data.profiles.find((q) => creatorKey(q) === v.profile),
      );
      save((d) => addPosts(d, items));
      panel.close();
      go('home', 'creator');
      toast('已处理 ' + items.length + ' 条作品，相同链接已合并');
    },
  );
  $('batch-file').onchange = async (e) => {
    const file = e.target.files[0];
    if (file) panel.querySelector('textarea').value = await file.text();
  };
}
function edit(row) {
  const b = row.brief;
  form(
    '修改拍法',
    input('title', '我的标题', b.title, '', 'required') +
      area('angle', '切入角度', b.angle) +
      area('hook', '前三秒', b.hook) +
      b.shots.map((s, i) => area('shot' + i, '镜头 ' + (i + 1), s)).join('') +
      area('check', '拍前核对', b.check),
    row.stage ? '保存修改' : '保存至拍摄清单',
    (v) => {
      if (!v.title) throw new Error('请输入标题');
      const brief = {
        title: v.title,
        angle: v.angle,
        hook: v.hook,
        shots: [v.shot0, v.shot1, v.shot2],
        check: v.check,
      };
      save((d) => {
        d.queue[row.id] = { ...entry(row), brief };
      });
      showDetail(find(row.id));
      toast('拍摄稿已保存');
    },
  );
}
function settings() {
  openPanel(
    '数据与设置',
    `<div class="sheet-body">
    <h3>公开来源 · 北京时间</h3>
    ${groups
      .map(
        (
          g,
        ) => `<div class="source-row"><strong>${labels[g.platform]} · ${g.items.length} 条</strong><span>${g.generatedAt ? zhDate(g.generatedAt, true) : '暂无数据'}</span>
      ${g.error ? '<small>' + esc(g.error) + (g.items.length ? '，正在显示缓存' : '') + '</small>' : ''}</div>`,
      )
      .join('')}
    <p>打开时自动刷新。X 和播客沿用 Follow Builders 的公开源。热门新闻取自 Hacker News 最近 72 小时的高分讨论，积分不代表播放量。</p>
    <p>推荐结合时效、可实测性和来源互动。博主作品按点赞相对日常表现比较，达到 2 倍时显示标记。手动录入的数据请回原帖核对。</p>
    <p>拍法由本地规则生成，适合做第一版草稿。需要深入改写时，可在详情中复制 AI 提示词。</p>
    <h3>本机数据</h3><p>灵感、关注与拍摄清单只保存在当前浏览器。换设备或清理浏览器前请导出备份。备份中可能包含私人笔记与分享链接，请妥善保存。</p>
    <div class="row">${btn('export', icon('download', 16) + '导出备份', 'button dark')}${btn('restore', icon('upload', 16) + '恢复备份', 'button')}</div>
    <input type="file" id="restore" accept=".json" hidden>
    ${btn('help', '如何收集博主作品？', 'textbtn')}</div>`,
  );
  $('restore').onchange = async (e) => {
    try {
      const file = e.target.files[0];
      if (!file) return;
      const restored = readData(await file.text());
      if (
        !confirm(
          '用备份中的 ' +
            restored.posts.length +
            ' 条素材和 ' +
            Object.keys(restored.queue).length +
            ' 条拍摄记录替换当前个人数据？',
        )
      )
        return;
      save((d) => {
        d.posts = restored.posts;
        d.queue = restored.queue;
        d.profiles = restored.profiles;
      });
      panel.close();
      go();
      toast('已恢复备份');
    } catch {
      toast('未恢复，请检查备份文件和存储空间');
    }
  };
}
function help() {
  openPanel(
    '收集博主作品',
    `<div class="sheet-body"><h3>只想记一条</h3>
    <p>在抖音或小红书复制作品的分享内容，点「录入作品」。补上文案中缺少的标题、日期和互动数。</p>
    <h3>一次收集多条</h3>
    <p>在电脑上下载仓库，解压后用 Chrome 或 Edge 的扩展管理页加载 tools/creator-clipper 文件夹。打开博主主页，点扩展，核对作品后复制数据。</p>
    <p>回这里点「批量导入」，粘贴数据即可。扩展仅在点击时读取网页上已显示的作品，页面改版可能漏读。也可以直接导入 CSV 表格。</p>
    <div class="row">${link('https://github.com/Jcccccy/follow-builders/archive/refs/heads/feature/video-topics.zip', '下载含扩展的仓库')}${link('https://github.com/Jcccccy/follow-builders/tree/feature/video-topics/tools/creator-clipper', '安装说明')}</div>
    <div class="row">${btn('post', '录入作品', 'button')}${btn('import', '批量导入', 'button dark')}</div></div>`,
  );
}
function showDetail(row) {
  openPanel('拍摄建议', detail(row), true);
  if ($('stage'))
    $('stage').onchange = (e) => {
      try {
        save((d) => {
          d.queue[row.id].stage = e.target.value;
        });
        toast('进度已更新');
      } catch (err) {
        toast(err.message);
      }
    };
}
function entry(row) {
  return data.queue[row.id] || { item: row.item, at: new Date().toISOString(), stage: 'saved' };
}
function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
async function copy(row, prompt) {
  const { title, angle, hook, shots, check } = row.brief;
  const text = prompt
    ? makePrompt(row.item, row.brief)
    : [
        title,
        angle,
        '',
        '开场',
        hook,
        '',
        '分镜',
        ...shots.map((s, i) => i + 1 + '. ' + s),
        '',
        '核对',
        check,
        '',
        shareLink(row.item),
      ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    toast(prompt ? '已复制提示词，可粘贴给 AI' : '已复制拍摄稿');
  } catch {
    openPanel(
      '选中文字手动复制',
      `<div class="sheet-body"><textarea readonly rows="14">${esc(text)}</textarea></div>`,
    );
    panel.querySelector('textarea').select();
  }
}
async function refresh(manual = false) {
  if (syncing) return;
  syncing = true;
  render();
  try {
    const current = proxy
      ? await (await fetch('./current.json', { signal: AbortSignal.timeout(12000) })).json()
      : await fetchFeeds();
    groups = mergeFeeds(groups, current);
    try {
      localStorage.setItem(CACHE, JSON.stringify(groups));
    } catch {
      /* Personal records have priority. */
    }
    if (manual) toast(current.some((g) => g.error) ? '部分来源未更新，请查看数据与设置' : '公开来源已刷新');
  } catch {
    toast('更新失败，已保留之前的数据');
  } finally {
    syncing = false;
    update();
  }
}
async function act(action, id) {
  const row = find(id);
  switch (action) {
    case 'home':
    case 'queue':
    case 'profiles':
      go(action);
      break;
    case 'refresh':
    case 'sync':
      await refresh(true);
      break;
    case 'close':
      panel.close();
      break;
    case 'filter':
      filter = id;
      focus = '';
      hitsOnly = false;
      limit = 12;
      paintList();
      break;
    case 'today':
      todayOnly = !todayOnly;
      limit = 12;
      paintList();
      break;
    case 'hits':
      hitsOnly = !hitsOnly;
      limit = 12;
      paintList();
      break;
    case 'more':
      limit += 12;
      paintList();
      break;
    case 'unfocus':
      focus = '';
      paintList();
      break;
    case 'clear':
      go(page);
      break;
    case 'prev':
    case 'next':
      position = (position + (action === 'next' ? 1 : -1) + picks.length) % picks.length;
      $('hero').innerHTML = hero(picks[position], position, picks.length);
      break;
    case 'settings':
      settings();
      break;
    case 'help':
      help();
      break;
    case 'export':
      download('开拍备份-' + day(new Date().toISOString()) + '.json', JSON.stringify(data, null, 2));
      break;
    case 'restore':
      $('restore').click();
      break;
    case 'template':
      download(
        '作品导入模板.csv',
        '\uFEFF平台,博主,标题,链接,发布时间,点赞,收藏,评论,转发,播放,日常赞,备注\r\n',
        'text/csv;charset=utf-8',
      );
      break;
    case 'add':
      addIdea();
      break;
    case 'profile':
      profileForm(id);
      break;
    case 'author':
      go('home', 'creator', id);
      break;
    case 'unfollow':
      save((d) => {
        d.profiles = d.profiles.filter((p) => creatorKey(p) !== id);
      });
      panel.close();
      toast('已取消关注，原有作品已保留');
      break;
    case 'post':
      postForm(id);
      break;
    case 'amend':
      postForm('', row.item);
      break;
    case 'import':
      importForm(id);
      break;
    case 'detail':
      showDetail(row);
      break;
    case 'copy':
    case 'prompt':
      await copy(row, action === 'prompt');
      break;
    case 'edit':
      edit(row);
      break;
    case 'delete':
      if (!confirm('删除这条记录和关联的拍摄稿？')) break;
      save((d) => {
        d.posts = d.posts.filter((i) => keyOf(i) !== id);
        delete d.queue[id];
      });
      panel.close();
      toast('记录已删除');
      break;
    case 'pin': {
      const old = data.queue[id];
      if (
        old &&
        (old.brief || old.stage !== 'saved') &&
        !confirm('移出清单会同时移除已改写的稿件和拍摄进度，确定继续？')
      )
        break;
      save((d) => {
        if (old) delete d.queue[id];
        else d.queue[id] = entry(row);
      });
      if (panel.open) {
        if (find(id)) showDetail(find(id));
        else panel.close();
      }
      toast(old ? '已移出拍摄清单' : '已加入拍摄清单');
      break;
    }
  }
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-act]');
  if (button) act(button.dataset.act, button.dataset.id).catch((err) => toast(err.message));
  else if (e.target === panel) {
    const rect = panel.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      panel.close();
  }
});
panel.addEventListener('close', () => document.body.append($('toast')));
window.addEventListener('storage', (e) => {
  if (e.key === DATA && e.newValue) {
    data = readData(e.newValue);
    update();
  }
});
async function start() {
  let snapshot = {};
  try {
    snapshot = await (await fetch('./snapshot.json')).json();
  } catch {
    /* Try the live sources even without a bundled feed. */
  }
  proxy = !!snapshot.proxy;
  groups = snapshot.groups || [];
  data = createData(snapshot.seed);
  try {
    const text = localStorage.getItem(DATA);
    if (text) data = readData(text);
    else localStorage.setItem(DATA, JSON.stringify(data));
  } catch {
    storageBlocked = true;
    toast('本机数据读取失败，已暂停写入');
  }
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE));
    if (cached) {
      const newer = cached.filter((g) => {
        const current = groups.find((f) => f.platform === g.platform);
        return !current?.generatedAt || g.generatedAt >= current.generatedAt;
      });
      groups = mergeFeeds(groups, newer);
    }
  } catch {
    /* A broken cache can be refreshed. */
  }
  update();
  await refresh();
}
start().catch((err) => toast('启动失败，' + err.message));
