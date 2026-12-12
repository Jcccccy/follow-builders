// Chrome serializes just this function into an isolated world. Keep it independent
// of extension state. Only rendered text and public links on profile pages count.
export function readProfile() {
  const { hostname, pathname, origin } = location;
  const xhs =
    /^(?:www\.)?xiaohongshu\.com$/.test(hostname) && pathname.match(/^\/user\/profile\/([\w-]+)\/?$/);
  const douyin = /^(?:www\.)?douyin\.com$/.test(hostname) && /^\/user\/[\w-]+\/?$/.test(pathname);
  if (!xhs && !douyin) return null;

  const platform = xhs ? 'xhs' : 'douyin';
  const visible = (el) =>
    el.getClientRects().length > 0 &&
    (!el.checkVisibility ||
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }));
  const text = (root, selectors) => {
    for (const el of root.querySelectorAll(selectors)) {
      if (visible(el) && el.innerText?.trim()) return el.innerText.trim();
    }
    return '';
  };

  const author = text(
    document,
    xhs ? '.user-info .user-name, .user-nickname' : '[data-e2e="user-info"] h1, [data-e2e="user-name"]',
  );
  const items = new Map();
  const links = xhs
    ? 'section.note-item a[href], .feeds-container .note-item a[href]'
    : '[data-e2e="user-post-list"] a[href], [data-e2e="user-post-item"] a[href], [data-e2e="scroll-list"] li a[href]';
  for (const anchor of document.querySelectorAll(links)) {
    if (!visible(anchor)) continue;
    let link;
    try {
      link = new URL(anchor.href, origin);
    } catch {
      continue;
    }
    if (link.origin !== origin) continue;
    // Rebuild from the id, never export the query string or fragment.
    let path;
    if (xhs) {
      const match = link.pathname.match(
        /^\/(?:explore|discovery\/item|user\/profile\/([\w-]+))\/([\w-]+)\/?$/,
      );
      if (!match || (match[1] && match[1] !== xhs[1])) continue;
      path = '/explore/' + match[2];
    } else {
      path = link.pathname.match(/^\/(?:video|note|slides)\/\d+\/?$/)?.[0].replace(/\/$/, '');
      if (!path && link.pathname === pathname) {
        const id = link.searchParams.get('modal_id');
        if (/^\d+$/.test(id || '')) path = '/video/' + id;
      }
    }
    if (!path || items.has(path)) continue;
    const card = anchor.closest(xhs ? '.note-item' : '[data-e2e="user-post-item"], li');
    if (!card || !visible(card)) continue;
    const title =
      text(
        card,
        xhs ? '.title, .note-title' : '[data-e2e="video-desc"], [data-e2e="user-post-item-desc"]',
      ) ||
      card.innerText
        ?.split(/\n/)
        .map((s) => s.trim())
        .find(
          (s) =>
            s.length >= 3 &&
            !/^(?:置顶|合集|图文|已看过|\d[\d,.:/-]*[万千亿wk]?|\d+天前|昨天|今天)$/i.test(s) &&
            s !== author,
        );
    if (!title) continue;
    const item = { platform, url: origin + path, title };
    const count = text(
      card,
      xhs
        ? '.like-wrapper .count, .like-wrapper'
        : '[data-e2e="video-like-count"], [data-e2e="video-info-like"], [data-e2e="user-post-item-like"]',
    );
    const parts = count
      .normalize('NFKC')
      .toLowerCase()
      .match(/^(?:点赞|赞)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*([万千亿wk]?)\s*赞?$/);
    if (parts) {
      const power = { '': 0, k: 3, 千: 3, w: 4, 万: 4, 亿: 8 }[parts[3]];
      const decimals = (parts[2] || '').replace(/0+$/, '');
      const likes = Number(parts[1].replaceAll(',', '') + decimals.padEnd(power, '0'));
      if (decimals.length <= power && Number.isSafeInteger(likes)) item.likes = likes;
    }
    const date = text(card, 'time, .publish-time, .date, [data-e2e="video-publish-time"]').match(
      /^(?:发布于\s*)?(\d{4})[-年/](\d{1,2})[-月/](\d{1,2})日?(?:\s+\d{1,2}:\d{2})?$/,
    );
    if (date) {
      const iso = date[1] + '-' + date[2].padStart(2, '0') + '-' + date[3].padStart(2, '0');
      const stamp = Date.parse(iso);
      if (Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(iso)) item.publishedAt = iso;
    }
    items.set(path, item);
    if (items.size >= 500) break;
  }
  return { author: author.split('\n')[0].trim(), items: Array.from(items.values()) };
}
