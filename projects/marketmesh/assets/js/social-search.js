(function () {
  'use strict';
  var app = window.MM, escape = app.dom.esc;
  var pending, generation = 0;
  var names = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', x: 'X', douyin: 'Douyin · 抖音', xiaohongshu: 'RED · 小红书', weibo: 'Weibo · 微博', bilibili: 'Bilibili', note: 'note', lemon8: 'Lemon8', huya: 'Huya · 虎牙', bluesky: 'Bluesky', mastodon: 'Mastodon' };
  var copy = {
    title: ['해시태그로 찾기', 'Discover by hashtag', '按话题搜索', 'ハッシュタグで探す'],
    loading: ['플랫폼에서 검색 중…', 'Searching platforms…', '正在搜索平台…', '各プラットフォームを検索中…'],
    scope: ['한국 시장을 언급한 공개 게시물을 찾습니다. 내 주변 결과가 아니며, 정확한 시장 위치와 영상의 음성 언어는 확인되지 않을 수 있어요.', 'Search public posts mentioning Korean markets. These are not verified nearby matches; exact location and video speech may be unverified.', '搜索提及韩国市场的公开帖子。这些并非已确认的附近结果，具体位置和视频语音语言可能尚未核实。', '韓国の市場に言及した公開投稿を検索します。近隣との一致、正確な場所や動画の音声言語は未確認の場合があります。'],
    external: ['플랫폼에서 더 찾기', 'Continue on a platform', '在平台上继续搜索', 'プラットフォームでさらに探す'],
    externalNote: ['아래 링크는 각 플랫폼의 검색 결과를 엽니다. 로그인이나 앱이 필요할 수 있어요.', 'These links open each platform’s own search. A login or app may be required.', '以下链接打开各平台的搜索结果，可能需要登录或使用应用。', '各リンクからプラットフォームの検索結果を開きます。ログインやアプリが必要な場合があります。'],
    unavailable: ['지금 사이트로 가져올 수 있는 결과가 없습니다. 아래에서 직접 검색해보세요.', 'No results can be fetched into the site right now. Continue searching below.', '目前无法在本站显示结果。请使用下方的平台搜索。', '現在サイト内に表示できる結果はありません。下のリンクから検索を続けられます。'],
    disconnected: ['{platforms}의 사이트 내 검색은 아직 연결되지 않았습니다. 아래 링크에서 검색할 수 있어요.', 'In-site search for {platforms} is not connected yet. Use the platform links below to search.', '本站尚未连接{platforms}搜索。可通过下方链接在平台上搜索。', '{platforms}のサイト内検索はまだ接続されていません。下のリンクから各プラットフォームで検索できます。'],
    empty: ['현재 연결된 피드에서 이 태그와 언어에 맞는 한국 시장 게시물을 찾지 못했습니다.', 'No matching Korean-market posts were found in the available feeds for this hashtag and language.', '已连接的动态中没有找到符合此话题和语言的韩国市场帖子。', '接続中のフィードには、このタグと言語に合う韓国市場の投稿がありません。'],
    invalid: ['해시태그 하나를 입력해주세요. 공백 없이 최대 100자까지 검색할 수 있어요.', 'Enter one hashtag, up to 100 characters without spaces.', '请输入一个不含空格、最多100个字符的话题标签。', '空白を含まない100文字以内のハッシュタグを1つ入力してください。'],
    original: ['원본 보기', 'Open original', '查看原文', '元の投稿を見る'],
    results: ['개 검색 결과', ' search results', '条搜索结果', '件の検索結果'],
    retry: ['다시 검색', 'Search again', '重新搜索', '再検索'],
    rate: ['검색이 많아 잠시 쉬고 있어요. 잠시 후 다시 검색해주세요.', 'Search is temporarily limited. Please try again shortly.', '搜索次数过多，请稍后重试。', '検索が一時的に制限されています。しばらくしてから再検索してください。']
  };
  function text(key) { return copy[key][{ ko: 0, en: 1, zh: 2, ja: 3 }[app.i18n.lang] || 0]; }
  function safeURL(value) {
    try { var url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : ''; }
    catch (error) { return ''; }
  }
  function tagValue(value) {
    var tag = String(value || '').normalize('NFKC').trim().replace(/^#/, '');
    return tag && Array.from(tag).length <= 100 && /[\p{L}\p{N}]/u.test(tag) && /^[\p{L}\p{N}\p{M}\p{So}\p{Sk}_\u200d]+$/u.test(tag) ? tag : '';
  }
  function publicSearches(tag, language) {
    var term = encodeURIComponent('#' + tag), value = encodeURIComponent(tag);
    return [
      ['youtube', 'https://www.youtube.com/results?search_query=' + term + '&hl=' + language],
      ['x', 'https://x.com/search?q=' + term + '%20lang%3A' + language + '&f=live'],
      ['tiktok', 'https://www.tiktok.com/tag/' + value],
      ['instagram', 'https://www.instagram.com/explore/tags/' + value + '/'],
      ['douyin', 'https://www.douyin.com/search/' + value],
      ['xiaohongshu', 'https://www.xiaohongshu.com/search_result?keyword=' + term],
      ['weibo', 'https://s.weibo.com/weibo?q=' + term],
      ['bilibili', 'https://search.bilibili.com/all?keyword=' + term],
      ['note', 'https://note.com/hashtag/' + value],
      ['lemon8', 'https://www.lemon8-app.com/search?q=' + term],
      ['huya', 'https://www.huya.com/search?hsk=' + term],
      ['bluesky', 'https://bsky.app/search?q=' + term + '%20lang%3A' + language],
      ['mastodon', 'https://mastodon.social/tags/' + value]
    ].map(function (entry) { return { platform: entry[0], searchURL: entry[1] }; });
  }
  function links(providers, platform) {
    return '<div class="live-social-outlets"><h4>' + text('external') + '</h4><p>' + text('externalNote') + '</p><div class="social-search-links">' + providers.filter(function (provider) { return (!platform || platform === 'all' || provider.platform === platform) && safeURL(provider.searchURL) && names[provider.platform]; }).map(function (provider) {
      return '<a href="' + escape(safeURL(provider.searchURL)) + '" target="_blank" rel="noopener noreferrer">' + escape(names[provider.platform]) + '</a>';
    }).join('') + '</div></div>';
  }
  function resultCard(item, language) {
    // Live results are not assigned a market or a celebrity status without research.
    if (!safeURL(item.url) || item.language !== language || !item.languageEvidence || !names[item.platform]) return '';
    var author = item.author || item.publisher || '';
    var image = safeURL(item.thumbnail);
    var source = safeURL(item.url);
    return '<article class="live-social-card" data-content-language="' + escape(item.language) + '"><header><strong>' + escape(author) + '</strong><span translate="no">' + escape(names[item.platform]) + '</span></header>' +
      (image ? '<a class="live-social-image" href="' + escape(source) + '" target="_blank" rel="noopener noreferrer"><img loading="lazy" referrerpolicy="no-referrer" src="' + escape(image) + '" alt="' + escape(item.title || '') + '"></a>' : '') +
      '<div class="live-social-body">' + (item.title ? '<h4>' + escape(item.title) + '</h4>' : '') + (item.text && item.text !== item.title ? '<p>' + escape(item.text) + '</p>' : '') +
      (item.publishedAt && /^\d{4}-\d{2}-\d{2}/.test(item.publishedAt) ? '<time datetime="' + escape(item.publishedAt) + '">' + escape(item.publishedAt.slice(0, 10)) + '</time>' : '') + '<a href="' + escape(source) + '" target="_blank" rel="noopener noreferrer">' + text('original') + '</a></div></article>';
  }
  function clear(host) {
    generation++;
    if (pending) pending.abort();
    pending = null;
    if (host) {
      var rail = host.querySelector && host.querySelector('.live-social-results');
      if (rail && app.marketMedia) app.marketMedia.release(rail);
      if (rail && app.mediaRail) app.mediaRail.release(rail);
      host.hidden = true; host.innerHTML = ''; host.setAttribute('aria-busy', 'false');
    }
  }
  async function search(options, host) {
    if (!host) return;
    clear(host);
    var tag = tagValue(options.tag);
    if (!String(options.tag || '').trim()) return;
    host.hidden = false;
    if (!tag) { host.innerHTML = '<p role="status">' + text('invalid') + '</p>'; return; }
    var request = generation, language = app.i18n.lang, platform = options.platform || 'all';
    var header = '<h3>' + text('title') + ' · <span translate="no">#' + escape(tag) + '</span></h3><p class="live-social-scope">' + text('scope') + '</p>';
    var defaults = publicSearches(tag, language);
    host.innerHTML = header + '<p role="status">' + text('loading') + '</p>' + links(defaults, platform);
    host.setAttribute('aria-busy', 'true');
    pending = new AbortController();
    var controller = pending;
    var timeout = setTimeout(function () { controller.abort(); }, 25000);
    try {
      var query = new URLSearchParams({ tag: tag, language: language, platform: platform });
      var response = await fetch('/api/social-search?' + query, { signal: controller.signal, credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (request !== generation) return;
      if (!response.ok) throw Object.assign(new Error('Search unavailable'), { limited: response.status === 429 });
      var result = await response.json();
      if (request !== generation) return;
      var cards = (Array.isArray(result.results) ? result.results : []).map(function (item) { return resultCard(item, language); }).filter(Boolean);
      var queried = (result.providers || []).some(function (provider) { return ['ok', 'empty', 'live', 'success'].includes(provider.status); });
      var providers = defaults.map(function (entry) { var actual = (result.providers || []).find(function (provider) { return provider.platform === entry.platform; }); return actual && safeURL(actual.searchURL) ? actual : entry; });
      var disconnected = (result.providers || []).filter(function (provider) {
        return provider.status === 'not_configured' && names[provider.platform] && (platform === 'all' || provider.platform === platform);
      }).map(function (provider) { return names[provider.platform]; });
      host.innerHTML = header + '<p class="live-social-count" role="status">' + (cards.length ? cards.length + text('results') : text(queried ? 'empty' : 'unavailable')) + '</p>' +
        (disconnected.length ? '<p class="live-social-availability">' + escape(text('disconnected').replace('{platforms}', disconnected.join(' · '))) + '</p>' : '') +
        (cards.length ? '<div class="live-social-results">' + cards.join('') + '</div>' : '') + links(providers, platform);
      if (cards.length && app.marketMedia) app.marketMedia.preview(host.querySelector('.live-social-results'), cards, text('title'), text('empty'), { initialCount: 10 });
      host.addEventListener('error', function (event) { if (event.target.matches('img')) event.target.closest('.live-social-image').hidden = true; }, { capture: true, once: false, signal: controller.signal });
    } catch (error) {
      if (request === generation) host.innerHTML = header + '<p role="status">' + text(error.limited ? 'rate' : 'unavailable') + '</p>' + links(defaults, platform);
    } finally {
      clearTimeout(timeout);
      if (request === generation) host.setAttribute('aria-busy', 'false');
    }
  }
  app.socialSearch = { search: search, clear: clear, validTag: tagValue, platforms: names, resultCard: resultCard, publicSearches: publicSearches };
})();
