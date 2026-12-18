(function () {
  'use strict';
  var app = window.MM;
  var escape = app.dom.esc;
  var english = app.i18n.lang === 'en';
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : english ? en : ko; }
  function itemLanguage(item) { return item.language || ''; }
  function title(item) { return app.mediaLocale ? app.mediaLocale.present(item, 'title') : item.title; }
  function languageBadge(item) { return app.mediaLocale ? '<span class="media-language-badge">' + escape(app.mediaLocale.badge(item)) + '</span>' : ''; }
  function languagePriority(item) {
    if (item.languageNeutral) return 3;
    if (item.languageMode === 'audio-option') return 2;
    return ['subtitles', 'on-screen'].includes(item.languageBasis) ? 1 : 0;
  }
  function featuredVisit(item) {
    var visit = item.featuredVisit;
    return Boolean(item.platform === 'youtube' && visit && youtubeURL(visit.evidenceURL, item.videoId) && visit.basis && visit.evidence && Array.isArray(visit.people) && visit.people.length && visit.people.every(function (person) { return person && typeof person.name === 'string' && person.name.trim(); }));
  }
  function visitNames(item) {
    return item.featuredVisit.people.map(function (person) { return english && person.nameEn || person.name; }).join(' · ');
  }
  function diversifyVisits(items) {
    var groups = new Map();
    items.forEach(function (item) {
      var person = item.featuredVisit.people[0].name;
      if (!groups.has(person)) groups.set(person, []);
      groups.get(person).push(item);
    });
    var result = [];
    while (result.length < items.length) groups.forEach(function (group) { if (group.length) result.push(group.shift()); });
    return result;
  }
  function newestFirst(items) {
    // Preserve the established curation until automatic updates are available.
    if (!items.some(function (item) { return item.provider === 'youtube' || item.provider === 'naver'; })) return items.slice();
    return items.slice().sort(function (left, right) {
      return (Date.parse(right.publishedAt) || 0) - (Date.parse(left.publishedAt) || 0);
    });
  }
  function videoSelection(posts, records, featuredHome) {
    var eligible = posts.filter(function (post) { return records.byId[post.marketId] && (!app.mediaLocale || app.mediaLocale.matches(post)) && (post.platform !== 'youtube' || youtubeURL(post.source, post.videoId)); });
    eligible.sort(function (left, right) { return languagePriority(left) - languagePriority(right); });
    var featured = diversifyVisits(eligible.filter(featuredVisit));
    var ordinary = newestFirst(eligible.filter(function (post) { return !featuredVisit(post); }));
    var automatic = eligible.some(function (post) { return post.provider === 'youtube'; });
    return { posts: featuredHome || automatic ? featured.concat(ordinary) : eligible, featuredCount: featured.length, initialCount: featuredHome ? Math.min(10, featured.length) : Math.min(3, eligible.length) };
  }
  function youtubeURL(value, videoId) {
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    try {
      var url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      if (url.hostname === 'youtu.be') return url.pathname.replace(/\/$/, '') === '/' + videoId ? url.href : null;
      if (!['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
      if (url.pathname === '/watch') return url.searchParams.getAll('v').length === 1 && url.searchParams.get('v') === videoId ? url.href : null;
      return new RegExp('^/(shorts|embed|live)/' + videoId + '/?$').test(url.pathname) ? url.href : null;
    } catch (error) { return null; }
  }
  function card(post, records, options) {
    var market = records.byId[post.marketId];
    if (!market || (app.mediaLocale && !app.mediaLocale.matches(post))) return '';
    if (post.platform !== 'youtube') return socialCard(post, market);
    if (!youtubeURL(post.source, post.videoId)) return '';
    var heading = options && options.headingLevel === 4 ? 'h4' : 'h3';
    var start = Number.isInteger(post.startSeconds) && post.startSeconds > 0 ? post.startSeconds : 0;
    var visitor = featuredVisit(post) ? '<p class="media-visitor">' + escape(visitNames(post)) + '<span>' + (text('시장 방문', 'Market visit')) + '</span></p>' : '';
    var chapter = start ? '<p class="media-chapter">' + (text('시장 방문 구간 · ', 'Market visit starts at ')) + Math.floor(start / 60) + ':' + String(start % 60).padStart(2, '0') + '</p>' : '';
    var published = publicationDate(post.publishedAt);
    var dateMarkup = '<p class="media-published">' + (published ? text('게시일 · ', 'Published · ') + '<time datetime="' + escape(post.publishedAt) + '">' + escape(published) + '</time>' : text('게시일 미제공', 'Publication date unavailable')) + '</p>';
    return '<article class="media-card" data-content-language="' + escape(itemLanguage(post)) + '" data-content-market="' + escape(market.id) + '"' + (visitor ? ' data-featured-visit="true"' : '') + '><div class="media-player"><button type="button" class="media-play" data-video="' + post.videoId + '" data-video-start="' + start + '" data-video-language="' + escape(post.language || '') + '" data-captions="' + String(post.languageBasis === 'subtitles' || post.languageMode === 'audio-option') + '" aria-label="' + escape((text('영상 재생: ', 'Play video: ')) + title(post)) + '"><img loading="lazy" width="480" height="360" src="https://i.ytimg.com/vi/' + post.videoId + '/hqdefault.jpg" alt=""><span aria-hidden="true">▶</span><strong>' + (text('영상 재생', 'Play video')) + '</strong></button></div><div class="media-caption"><span class="archive-kind">YouTube</span>' + visitor + '<' + heading + '>' + escape(title(post)) + '</' + heading + '>' + chapter + languageBadge(post) + (post.languageMode === 'audio-option' ? '<p class="media-audio-note">' + (text('플레이어 설정 → 오디오 트랙에서 English를 선택하세요. 영어 자막을 요청하지만 기본 음성은 다를 수 있습니다.', 'Select English under Settings → Audio track in the player. English captions are requested; the default audio may differ.')) + '</p>' : '') + '<p>' + escape(post.author) + '</p>' + dateMarkup + app.national.locationTag(market) + '<a href="' + escape(post.source) + '" target="_blank" rel="noopener noreferrer">' + (text('원본 영상 보기 ↗', 'Watch original ↗')) + '</a></div></article>';
  }
  var previewControls = new WeakMap();
  var previewNumber = 0;
  var pendingFrames = new WeakMap();
  var bindings = new WeakMap();
  function release(host) {
    var controller = bindings.get(host);
    if (controller) controller.abort();
    bindings.delete(host);
    var more = previewControls.get(host);
    if (more) { more.onclick = null; more.remove(); }
    previewControls.delete(host);
    (pendingFrames.get(host) || []).forEach(function (dispose) { dispose(); });
    pendingFrames.delete(host);
  }
  function mountFrame(host, stage, preview, button, frame, status, provider, readyMessage) {
    var recovery = document.createElement('button');
    recovery.type = 'button';
    recovery.className = 'btn media-return';
    recovery.textContent = text('재생이 안 되나요? 미리보기로 돌아가기', 'Player not working? Return to preview');
    var timer;
    var disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(timer);
      frame.onload = null;
      frame.onerror = null;
      recovery.onclick = null;
      if (readyMessage) window.removeEventListener('message', message);
      recovery.remove();
      if (stage.contains(frame)) stage.replaceChildren(preview);
      button.disabled = false;
      status.hidden = true;
      var pending = pendingFrames.get(host);
      if (pending) pending.delete(dispose);
    }
    function restore(userRequested) {
      if (disposed) return;
      var restoreFocus = userRequested || document.activeElement === frame;
      dispose();
      status.hidden = false;
      status.textContent = text('미리보기로 돌아왔습니다. 다시 시도하거나 아래 원본 링크를 열어주세요.', 'Preview restored. Try again or open the original link below.');
      if (restoreFocus && button.isConnected) button.focus();
    }
    recovery.onclick = function () { restore(true); };
    function loaded() {
      if (disposed) return;
      clearTimeout(timer);
      status.textContent = provider + ' · ' + text('재생이 안 되면 원본 링크를 열어주세요.', 'If playback is unavailable, open the original link.');
    }
    function message(event) {
      if (event.origin !== 'https://www.tiktok.com' || event.source !== frame.contentWindow || !event.data || event.data['x-tiktok-player'] !== true) return;
      if (event.data.type === 'onPlayerReady') loaded();
      if (event.data.type === 'onPlayerError' || event.data.type === 'onError') restore(false);
    }
    // A TikTok document load is not evidence that its player actually became ready.
    frame.onload = readyMessage ? function () {} : loaded;
    if (readyMessage) window.addEventListener('message', message);
    frame.onerror = function () { restore(false); };
    timer = setTimeout(function () { restore(false); }, 15000);
    if (!pendingFrames.has(host)) pendingFrames.set(host, new Set());
    pendingFrames.get(host).add(dispose);
    button.disabled = true;
    status.hidden = false;
    stage.replaceChildren(frame);
    stage.after(recovery);
  }
  function instagramURL(value) {
    try {
      var url = new URL(value);
      return url.protocol === 'https:' && ['www.instagram.com', 'instagram.com'].includes(url.hostname) && !url.username && !url.password && !url.port && /^\/(p|reel)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname) ? 'https://www.instagram.com' + url.pathname.replace(/\/?$/, '/') : null;
    } catch (error) { return null; }
  }
  function instagramCard(item, market) {
    return socialCard(item, market);
  }
  var platformNames = { instagram: 'Instagram', tiktok: 'TikTok', x: 'X', twitter: 'X', douyin: 'Douyin · 抖音', xiaohongshu: 'RED · 小红书', bilibili: 'Bilibili', weibo: 'Weibo · 微博', lemon8: 'Lemon8', note: 'note', huya: 'Huya · 虎牙', facebook: 'Facebook', threads: 'Threads' };
  // These providers use exact-post links; no undocumented player is injected.
  var externalPosts = {
    douyin: { hosts: ['www.douyin.com', 'douyin.com'], path: /^\/video\/\d{15,22}\/?$/ },
    xiaohongshu: { hosts: ['www.xiaohongshu.com', 'xiaohongshu.com'], path: /^\/(?:explore|discovery\/item)\/[a-f0-9]{24}\/?$/ },
    bilibili: { hosts: ['www.bilibili.com', 'bilibili.com'], path: /^\/video\/(?:BV[A-Za-z0-9]{10}|av\d+)\/?$/ },
    weibo: { hosts: ['weibo.com', 'www.weibo.com'], path: /^(?:\/2\/detail\/\d+|\/\d+\/[A-Za-z0-9]+)\/?$/ },
    lemon8: { hosts: ['www.lemon8-app.com', 'lemon8-app.com'], path: /^\/@[A-Za-z0-9._-]+\/(?:article\/)?\d{15,22}\/?$/ },
    note: { hosts: ['note.com'], path: /^\/[A-Za-z0-9_-]+\/n\/n[a-f0-9]{12}\/?$/ },
    huya: { hosts: ['www.huya.com', 'huya.com'], path: /^\/video\/play\/\d+\.html$/ }
  };
  function socialURL(platform, value) {
    try {
      var url = new URL(value);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
      var match;
      if (platform === 'tiktok' && ['www.tiktok.com', 'tiktok.com'].includes(url.hostname)) {
        match = url.pathname.match(/^\/@([A-Za-z0-9._-]+)\/video\/([0-9]{15,22})\/?$/);
        if (match) return { url: 'https://www.tiktok.com/@' + match[1] + '/video/' + match[2], id: match[2], provider: 'TikTok' };
      }
      if (['x', 'twitter'].includes(platform) && ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(url.hostname)) {
        match = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/status\/([0-9]{5,22})\/?$/);
        if (match) return { url: 'https://x.com/' + match[1] + '/status/' + match[2], id: match[2], provider: 'X' };
      }
      var external = externalPosts[platform];
      if (external && external.hosts.includes(url.hostname) && external.path.test(url.pathname)) return { url: url.href, provider: platformNames[platform], external: true, platform: platform };
      if (platform === 'douyin' && url.hostname === 'jingxuan.douyin.com' && /^\/m\/video\/\d{15,22}\/?$/.test(url.pathname)) return { url: url.href, provider: platformNames.douyin, external: true, platform: platform };
    } catch (error) { /* Invalid or noncanonical source stays outside native embeds. */ }
    return null;
  }
  function canEmbed(item) {
    var source = socialURL(item.platform, item.url || item.source);
    if (!source || source.external) return false;
    if (app.mediaLocale && app.mediaLocale.matches(item)) return true;
    // Written X posts can use the native text widget; videos need verified language.
    return source.provider === 'X' && ['text', 'image', 'photo'].includes(item.mediaType) && item.languageBasis === 'post-text' && Boolean(item.languageEvidence);
  }
  function socialCard(item, market) {
    var original = item.url || item.source;
    var instagram = item.platform === 'instagram' && instagramURL(original);
    var source = instagram ? { url: instagram, provider: 'Instagram' } : socialURL(item.platform, original);
    if (!market || !source) return '';
    var provider = source.provider;
    var embed = instagram ? (!app.mediaLocale || app.mediaLocale.matches(item)) : canEmbed(item);
    var poster = postPoster(item);
    var creator = postCreator(item, source);
    var attributes = instagram ? 'data-instagram="' + escape(source.url) + '"' : 'data-platform="' + escape(item.platform) + '" data-social="' + escape(source.url) + '"';
    var action = embed ? (text('게시물 보기', 'View post')) : provider + ' · ' + text('원본 보기', 'Open original');
    var actionClass = embed ? (instagram ? 'instagram-load' : 'social-native-load') : '';
    var open = embed ? '<button type="button" ' + attributes : '<a href="' + escape(source.url) + '" target="_blank" rel="noopener noreferrer"';
    var close = embed ? '</button>' : '</a>';
    var image = poster ? '<img loading="lazy" decoding="async" referrerpolicy="no-referrer" width="' + poster.width + '" height="' + poster.height + '" src="' + escape(poster.url) + '" alt="' + escape(poster.alt || title(item)) + '">' : '';
    var visual = poster ? open + ' class="post-poster ' + actionClass + '" aria-label="' + escape(action + ' · ' + title(item)) + '">' + image + '<span class="post-preview-action">' + escape(action) + '' + (embed ? ' <span aria-hidden="true">▶</span>' : '') + '</span>' + close : '';
    var fallback = '<div class="post-preview-fallback"' + (poster ? ' hidden' : '') + '><p>' + (text('사진과 영상은 원본 게시물에서 확인할 수 있어요.', 'Open the original post to see its photos or video.')) + '</p>' + open + ' class="btn ' + actionClass + '">' + escape(action) + close + '</div>';
    var summary = app.mediaLocale ? app.mediaLocale.present(item, 'summary') : item.context;
    var tags = (item.tags || []).slice(0, 4).map(function (tag) { return '<span>#' + escape(String(tag).replace(/^#+/, '')) + '</span>'; }).join('');
    var date = publicationDate(item.publishedAt);
    return '<article class="media-card social-post-card ' + (instagram ? 'instagram-card' : 'social-native-card') + '" data-content-language="' + escape(item.language || '') + '" data-content-market="' + escape(market.id) + '" data-social-platform="' + escape(item.platform === 'twitter' ? 'x' : item.platform) + '">' +
      '<header class="post-header"><a class="post-creator" href="' + escape(creator.url) + '" target="_blank" rel="noopener noreferrer"><strong>' + escape(creator.name) + '</strong>' + (creator.handle ? '<span translate="no">@' + escape(creator.handle) + '</span>' : '') + '</a><span class="post-platform" translate="no">' + provider + '</span></header>' +
      '<div class="post-intro"><h3>' + escape(title(item)) + '</h3></div>' +
      '<div class="' + (instagram ? 'instagram-stage' : 'social-native-stage') + '"><div class="post-preview">' + visual + fallback + '</div></div>' +
      '<div class="post-body">' + (poster ? '<p class="post-image-credit">' + (poster.kind === 'article-preview-card' ? (text('원본 미리보기: ', 'Original preview: ')) : (text('원본 이미지: ', 'Original post image: '))) + '<a href="' + escape(original) + '" target="_blank" rel="noopener noreferrer">' + escape(poster.credit) + '</a></p>' : '') +
      (date ? '<time class="post-date" datetime="' + escape(item.publishedAt) + '">' + escape(date) + '</time>' : '') + app.national.locationTag(market) +
      (tags ? '<div class="post-tags">' + tags + '</div>' : '') +
      '<details class="post-details"><summary>' + (text('게시물 소개', 'About this post')) + '</summary>' + (summary ? '<p>' + escape(summary) + '</p>' : '') + languageBadge(item) +
      (source.external ? '<p class="social-caption-note">' + escape(text('사진과 영상은 원본 게시물에서 볼 수 있어요.', 'Photos and videos open in the original post.')) + '</p>' : !embed ? '<p class="social-caption-note">' + (text('게시글 요약 · 영상은 언어가 확인된 경우만 재생할 수 있습니다.', 'Written post summary · video playback requires verified language.')) + '</p>' : '<p>' + (text('게시물 보기를 누르면 플랫폼 플레이어에 연결되며 쿠키가 사용될 수 있어요.', 'Only clicking View post loads the platform’s player; it may use cookies.')) + '</p>') +
      (app.mediaLocale ? app.mediaLocale.translationLink(item) : '') + '</details>' +
      '<div class="post-actions"><a class="social-original" href="' + escape(source.url) + '" target="_blank" rel="noopener noreferrer">' + (text('원본 보기 ↗', 'Original post ↗')) + '</a><button type="button" class="post-copy" data-copy-post="' + escape(source.url) + '" aria-label="' + escape((text('게시물 링크 복사: ', 'Copy post link: ')) + title(item)) + '">' + (text('링크 복사', 'Copy link')) + '</button></div><p class="post-copy-status" role="status" hidden></p>' +
      '<p class="' + (instagram ? 'instagram-status' : 'social-native-status') + '" role="status" hidden></p></div></article>';
  }
  function secureURL(value) {
    try { var url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.port ? url.href : ''; }
    catch (error) { return ''; }
  }
  function postPoster(item) {
    var image = item.thumbnailMetadata;
    if (!image || image.status !== 'verified' || !['social-post-poster', 'social-post-image', 'article-header-image', 'article-preview-card'].includes(image.kind) || image.sourceURL !== (item.url || item.source) || !image.checkedAt || !image.credit || image.url !== item.thumbnail || !secureURL(image.url)) return null;
    return Object.assign({}, image, { width: Number.isInteger(image.width) && image.width > 0 ? image.width : 640, height: Number.isInteger(image.height) && image.height > 0 ? image.height : 800 });
  }
  function postCreator(item, source) {
    var publisher = item.publisher || item.author || '';
    var handle = (publisher.match(/@([A-Za-z0-9._-]+)/) || [])[1] || '';
    var name = publisher.replace(/\s*[·|—–-]?\s*@[A-Za-z0-9._-]+\s*$/, '').trim();
    var metadata = item.creatorMetadata;
    if (metadata && metadata.status === 'verified' && metadata.sourceURL === (item.url || item.source) && metadata.checkedAt && metadata.name) {
      name = metadata.name;
      if (/^@?[A-Za-z0-9._-]+$/.test(metadata.handle || '')) handle = metadata.handle.replace(/^@/, '');
    }
    // The exact post URL establishes the account for TikTok and X.
    if (source.provider === 'TikTok') handle = new URL(source.url).pathname.split('/')[1].slice(1);
    if (source.provider === 'X') handle = new URL(source.url).pathname.split('/')[1];
    var profile = handle && !source.external ? (source.provider === 'Instagram' ? 'https://www.instagram.com/' + handle + '/' : source.provider === 'TikTok' ? 'https://www.tiktok.com/@' + handle : 'https://x.com/' + handle) : source.url;
    if (source.external) {
      handle = '';
      var verified = metadata && metadata.status === 'verified' && metadata.sourceURL === (item.url || item.source) && metadata.checkedAt && secureURL(metadata.profileURL);
      var hosts = externalPosts[source.platform].hosts.concat(source.platform === 'bilibili' ? ['space.bilibili.com'] : []);
      if (verified && hosts.includes(new URL(verified).hostname)) profile = verified;
    }
    return { name: name || (handle ? '@' + handle : (text('원본 게시자', 'Original creator'))), handle: name ? handle : '', url: profile };
  }
  function publicationDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return '';
    var date = new Date(value + 'T00:00:00Z');
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? '' : new Intl.DateTimeFormat(({ko:'ko-KR',en:'en-US',ja:'ja-JP',zh:'zh-CN'}[app.i18n.lang] || 'ko-KR'), { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
  }
  function isSocialPost(item) {
    return Boolean(item.platform === 'instagram' ? instagramURL(item.url || item.source) : socialURL(item.platform, item.url || item.source));
  }
  var xWidgets;
  function loadXWidgets() {
    if (window.twttr && window.twttr.widgets && window.twttr.widgets.createTweet) return Promise.resolve(window.twttr.widgets);
    if (!xWidgets) xWidgets = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      var timer;
      function done(error) {
        clearTimeout(timer);
        script.onload = null; script.onerror = null;
        if (error) { script.remove(); reject(error); }
        else resolve(window.twttr.widgets);
      }
      script.src = 'https://platform.twitter.com/widgets.js';
      script.async = true;
      script.onload = function () {
        done(window.twttr && window.twttr.widgets && window.twttr.widgets.createTweet ? null : new Error('X widgets unavailable'));
      };
      script.onerror = function () { done(new Error('X widgets blocked')); };
      timer = setTimeout(function () { done(new Error('X widgets timed out')); }, 12000);
      document.head.appendChild(script);
    }).catch(function (error) { xWidgets = null; throw error; });
    return xWidgets;
  }
  function bind(host) {
    release(host);
    var controller = new AbortController();
    bindings.set(host, controller);
    host.addEventListener('click', function (event) {
      var copy = event.target.closest('[data-copy-post]');
      if (copy && host.contains(copy)) {
        var feedback = copy.closest('.social-post-card').querySelector('.post-copy-status');
        feedback.hidden = false;
        if (!navigator.clipboard || !navigator.clipboard.writeText) { feedback.textContent = text('원본 보기 링크에서 주소를 복사해주세요.', 'Use the original-post link to copy its address.'); return; }
        navigator.clipboard.writeText(copy.dataset.copyPost).then(function () {
          if (copy.isConnected) feedback.textContent = text('게시물 링크를 복사했습니다.', 'Post link copied.');
        }).catch(function () {
          if (copy.isConnected) feedback.textContent = text('복사하지 못했습니다. 원본 보기 링크를 이용해주세요.', 'Could not copy. Use the original-post link.');
        });
        return;
      }
      var button = event.target.closest('.instagram-load, .media-play, .social-native-load');
      if (!button || !host.contains(button)) return;
      if (button.classList.contains('social-native-load')) {
        var source = socialURL(button.dataset.platform, button.dataset.social);
        if (!source || source.external || button.disabled || !button.isConnected) return;
        var card = button.closest('.social-native-card');
        var stage = card.querySelector('.social-native-stage');
        var status = card.querySelector('.social-native-status');
        var placeholder = stage.firstElementChild;
        status.textContent = source.provider + ' · ' + text('불러오는 중…', 'Loading…');
        var frame = document.createElement(source.provider === 'TikTok' ? 'iframe' : 'div');
        frame.className = 'social-native-widget';
        if (source.provider === 'TikTok') {
          frame.title = 'TikTok · ' + card.querySelector('h3').textContent;
          frame.src = 'https://www.tiktok.com/player/v1/' + source.id + '?description=1&music_info=1&autoplay=0';
          frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
          frame.allowFullscreen = true;
          frame.referrerPolicy = 'strict-origin-when-cross-origin';
        }
        mountFrame(host, stage, placeholder, button, frame, status, source.provider, source.provider === 'TikTok');
        if (source.provider === 'X') loadXWidgets().then(function (widgets) {
          if (!stage.contains(frame) || !frame.isConnected) return;
          return widgets.createTweet(source.id, frame, { dnt: true, lang: app.i18n.lang, conversation: 'none', width: Math.max(250, Math.min(550, frame.clientWidth || 350)) }).then(function (tweet) {
            if (tweet && frame.onload) frame.onload();
            else if (frame.onerror) frame.onerror();
          });
        }).catch(function () { if (frame.onerror) frame.onerror(); });
      } else if (button.classList.contains('instagram-load')) {
        var url = instagramURL(button.dataset.instagram);
        if (!url || button.disabled || !button.isConnected) return;
        var card = button.closest('.instagram-card');
        var status = card.querySelector('.instagram-status');
        var stage = card.querySelector('.instagram-stage');
        var placeholder = stage.firstElementChild;
        stage.before(status);
        status.textContent = text('Instagram 불러오는 중…', 'Loading Instagram…');
        var frame = document.createElement('iframe');
        frame.className = 'instagram-native-frame';
        frame.title = 'Instagram · ' + card.querySelector('h3').textContent;
        frame.src = url + 'embed/';
        frame.height = '680';
        frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        mountFrame(host, stage, placeholder, button, frame, status, 'Instagram');
      } else {
        if (button.disabled || !button.isConnected || !/^[a-zA-Z0-9_-]{11}$/.test(button.dataset.video)) return;
        var card = button.closest('.media-card');
        var status = card.querySelector('.media-status');
        if (!status) {
          status = document.createElement('p');
          status.className = 'media-status';
          status.setAttribute('role', 'status');
          card.querySelector('.media-player').before(status);
        }
        status.hidden = false;
        status.textContent = text('YouTube 불러오는 중…', 'Loading YouTube…');
        var frame = document.createElement('iframe');
        frame.title = button.getAttribute('aria-label');
        var parameters = new URLSearchParams({ autoplay: '1', hl: app.i18n.lang });
        if (/^\d+$/.test(button.dataset.videoStart || '') && Number(button.dataset.videoStart) > 0) parameters.set('start', button.dataset.videoStart);
        if (/^[a-z]{2}$/.test(button.dataset.videoLanguage || '')) parameters.set('cc_lang_pref', button.dataset.videoLanguage);
        if (button.dataset.captions === 'true') parameters.set('cc_load_policy', '1');
        frame.src = 'https://www.youtube-nocookie.com/embed/' + button.dataset.video + '?' + parameters.toString();
        frame.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen';
        frame.allowFullscreen = true;
        frame.referrerPolicy = 'strict-origin-when-cross-origin';
        mountFrame(host, card.querySelector('.media-player'), button, button, frame, status, 'YouTube');
        frame.focus();
      }
    }, { signal: controller.signal });
    host.addEventListener('error', function (event) {
      if (event.target.matches('.post-poster img')) {
        var poster = event.target.closest('.post-poster');
        var card = poster.closest('.social-post-card');
        poster.hidden = true;
        poster.parentElement.querySelector('.post-preview-fallback').hidden = false;
        var credit = card.querySelector('.post-image-credit');
        if (credit) credit.hidden = true;
      }
      if (event.target.matches('.social-preview img')) {
        var preview = event.target.closest('.article-thumbnail') || event.target.closest('.social-preview');
        if (preview) preview.hidden = true;
      }
    }, { signal: controller.signal, capture: true });
  }
  function preview(host, cards, label, emptyMessage, options) {
    release(host);
    if (app.mediaRail) app.mediaRail.release(host);
    cards = cards.filter(Boolean);
    options = options || {};
    var initialCount = Number.isInteger(options.initialCount) ? Math.max(0, Math.min(cards.length, options.initialCount)) : Math.min(3, cards.length);
    host.innerHTML = cards.slice(0, initialCount).join('') || '<p class="national-note">' + escape(emptyMessage) + '</p>';
    if (!cards.length) return;
    bind(host);
    if (app.mediaRail && initialCount) app.mediaRail.mount(host, label);
    if (cards.length <= initialCount) return;
    if (!host.id) host.id = 'mediaSelection' + (++previewNumber);
    var more = document.createElement('button');
    more.type = 'button';
    more.className = 'btn media-show-more';
    more.textContent = (options.moreLabel || (text('더 보기', 'Show more'))) + ' · ' + (cards.length - initialCount);
    more.setAttribute('aria-label', label + ' · ' + more.textContent);
    more.setAttribute('aria-controls', host.id);
    more.setAttribute('aria-expanded', 'false');
    more.onclick = function () {
      if (app.mediaRail) app.mediaRail.release(host);
      if (!initialCount) host.replaceChildren();
      host.insertAdjacentHTML('beforeend', cards.slice(initialCount).join(''));
      if (app.mediaRail) app.mediaRail.mount(host, label);
      more.setAttribute('aria-expanded', 'true');
      more.disabled = true;
      more.textContent = (text('전체 표시', 'Showing all')) + ' · ' + cards.length;
      more.setAttribute('aria-label', label + ' · ' + more.textContent);
      var firstAdded = host.children[initialCount];
      firstAdded.setAttribute('tabindex', '-1');
      firstAdded.focus({ preventScroll: true });
      firstAdded.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      more.onclick = null;
    };
    host.after(more);
    previewControls.set(host, more);
  }
  app.marketMedia = function (posts, host, records, options) {
    var home = Boolean(options && options.featuredHome);
    var selection = videoSelection(posts, records, home);
    var empty = home && selection.posts.length ? (text('이 지역·언어의 유명인 방문 영상은 아직 없어요. 아래에서 다른 방문 영상을 만나보세요.', 'No featured visits match this area and language yet. Explore other visits below.')) : (text('이 지역과 선택한 언어에 맞는 확인된 영상이 없습니다.', 'No verified videos match this area and video language.'));
    preview(host, selection.posts.map(function (post) { return card(post, records); }), text('시장 영상', 'Market videos'), empty, { initialCount: selection.initialCount, moreLabel: home ? (text('다른 방문 영상 더 보기', 'See more market visits')) : '' });
  };
  app.marketMedia.card = card;
  app.marketMedia.bind = bind;
  app.marketMedia.release = release;
  app.marketMedia.preview = preview;
  app.marketMedia.instagramCard = instagramCard;
  app.marketMedia.instagramURL = instagramURL;
  app.marketMedia.socialURL = socialURL;
  app.marketMedia.socialCard = socialCard;
  app.marketMedia.canEmbed = canEmbed;
  app.marketMedia.isSocialPost = isSocialPost;
  app.marketMedia.postPoster = postPoster;
  app.marketMedia.featuredVisit = featuredVisit;
  app.marketMedia.videoSelection = videoSelection;
  app.marketMedia.newestFirst = newestFirst;
  app.marketMedia.platformName = function (platform) { return platformNames[platform] || ''; };
})();
