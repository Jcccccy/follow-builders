import { readProfile } from './extract.mjs';

const $ = (selector) => document.querySelector(selector);
const status = $('#status');
const all = $('#all');
const fallback = $('textarea');
const rows = [];

function updateCount() {
  const selected = rows.filter((r) => r.check.checked).length;
  all.indeterminate = selected > 0 && selected < rows.length;
  all.checked = selected === rows.length;
  $('#copy').disabled = selected === 0;
  $('#copy').textContent = '复制 ' + selected + ' 条作品';
  fallback.hidden = true;
}

function addRow(item) {
  const el = $('template').content.firstElementChild.cloneNode(true);
  const [check, title, likes, date] = el.querySelectorAll('input');
  title.value = item.title;
  likes.value = item.likes ?? '';
  date.value = item.publishedAt ?? '';
  el.querySelector('a').href = item.url;
  rows.push({ item, check, title, likes, date });
  $('#cards').append(el);
}

all.onchange = () => {
  for (const row of rows) row.check.checked = all.checked;
  updateCount();
};
$('form').oninput = (event) => {
  if (event.target !== all) updateCount();
};
$('form').onsubmit = async (event) => {
  event.preventDefault();
  const author = $('#author').value.trim();
  if (!author) return $('#author').focus();
  const posts = [];
  for (const { check, item, title, likes, date } of rows) {
    if (!check.checked) continue;
    if (!title.value.trim()) {
      status.textContent = '请补全标题，或取消勾选这条作品。';
      title.focus();
      return;
    }
    const post = { platform: item.platform, author, title: title.value.trim(), url: item.url };
    if (likes.value) post.likes = Number(likes.value);
    if (date.value) post.publishedAt = date.value;
    posts.push(post);
  }
  const json = JSON.stringify(posts);
  try {
    await navigator.clipboard.writeText(json);
    status.textContent = '已复制，请在选题台的批量导入框内粘贴。';
  } catch {
    status.textContent = '浏览器未允许自动复制。请手动复制下方已选中的 JSON。';
    fallback.hidden = false;
    fallback.value = json;
    fallback.select();
  }
};

try {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const supported =
    /^https:\/\/(?:www\.)?(?:xiaohongshu\.com\/user\/profile|douyin\.com\/user)\/[\w-]+\/?(?:[?#]|$)/.test(
      tab?.url,
    );
  const [{ result }] = supported
    ? await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readProfile })
    : [{ result: null }];
  if (!result) {
    status.textContent = '请打开小红书或抖音网页版的博主主页，再点一次扩展。也可以到选题台手动录入。';
  } else if (!result.items.length) {
    status.textContent = '没找到可识别的作品。请确认主页作品已显示，或在选题台手动录入标题、链接和赞数。';
  } else {
    status.textContent =
      '请核对作者、作品和赞数。万、千等单位已换算，缺失数据可留空。单次最多摘录 500 条。';
    $('#author').value = result.author;
    result.items.forEach(addRow);
    $('form').hidden = false;
    updateCount();
  }
} catch {
  status.textContent = '无法读取这个页面。请在普通浏览器标签页打开博主主页，或到选题台手动录入。';
}
