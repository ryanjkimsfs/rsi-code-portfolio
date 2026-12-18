(function () {
  'use strict';
  var app = window.MM;
  var names = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文', es: 'Español', fr: 'Français', de: 'Deutsch', ru: 'Русский', vi: 'Tiếng Việt', th: 'ไทย', ar: 'العربية', id: 'Bahasa Indonesia', pt: 'Português', it: 'Italiano', hi: 'हिन्दी', tr: 'Türkçe' };
  var includeWalks = app.storage.get('media-walkthroughs', false) !== false;
  function language() { return app.i18n.lang; }
  function text(ko, en) { return app.i18n.text ? app.i18n.text(ko, en) : app.i18n.lang === 'en' ? en : ko; }
  function evidenced(item) { return !!item && typeof item.languageEvidence === 'string' && !!item.languageEvidence.trim(); }
  function matches(item) {
    if (!evidenced(item)) return false;
    if (item.languageNeutral === true && item.languageBasis === 'silent-walkthrough') return includeWalks;
    return item.language === language() && (['transcript', 'creator-description', 'on-screen', 'subtitles'].includes(item.languageBasis) || (item.platform === 'youtube' && item.languageBasis === 'creator-audio-metadata'));
  }
  // Written evidence never grants audiovisual playback or infers a language.
  function matchesWritten(item) {
    if (!item || !['ko', 'en', 'zh', 'ja'].includes(language()) || item.language !== language()) return false;
    if (['article', 'guide'].includes(item.kind)) {
      // Existing written-source records use matchEvidence rather than video
      // languageEvidence. Keep their explicitly supplied source language.
      var sourceEvidence = typeof item.matchEvidence === 'string' && !!item.matchEvidence.trim();
      var accessed = ['original-page', 'original-page-metadata', 'original-page-readable', 'verified'].includes(item.sourceAccess);
      return evidenced(item) || sourceEvidence || accessed;
    }
    return evidenced(item) && ['caption-only', 'post-text', 'article-text', 'transcript', 'creator-description', 'on-screen', 'subtitles'].includes(item.languageBasis);
  }
  function present(item, field) {
    if (app.i18n.present) return app.i18n.present(item, field);
    var translation = item.translations && item.translations[app.i18n.lang];
    return translation && translation[field] || item[field] || '';
  }
  function badge(item) {
    if (item.languageNeutral && item.languageBasis === 'silent-walkthrough') return text('대사 없는 산책', 'No-narration walk');
    var label = names[item.language] || text('언어 미확인', 'Language unverified');
    if (item.languageBasis === 'creator-audio-metadata') label += ' · ' + ({
      ko: '제작자 표기 음성 · 청취 검증 아님',
      en: 'creator-reported audio · not listening-verified',
      ja: '投稿者申告の音声 · 聴取検証なし',
      zh: '创作者标注的音频 · 未经试听验证'
    }[language()] || 'creator-reported audio · not listening-verified');
    if (item.languageMode === 'audio-option') label += text(' 선택 가능한 음성', ' audio option');
    if (item.languageBasis === 'subtitles') label += text(' 자막', ' subtitles');
    if (item.languageBasis === 'on-screen') label += text(' 화면 텍스트', ' on-screen text');
    if (item.languageBasis === 'caption-only') label += text(' 게시글 · 영상 언어 미확인', ' caption · video language unverified');
    if (item.languageBasis === 'post-text') label += text(' 게시글', ' written post');
    return label;
  }
  function translationLink(item) {
    var source = app.national.safeLink(item.source || item.url);
    if (!source) return '';
    return '<a class="source-translate" href="https://translate.google.com/translate?sl=auto&amp;tl=' + encodeURIComponent(app.i18n.lang) + '&amp;u=' + encodeURIComponent(source) + '" target="_blank" rel="noopener noreferrer">' + text('원문 번역해서 읽기 ↗', 'Translate original ↗') + '</a>';
  }
  app.mediaLocale = { matches: matches, matchesWritten: matchesWritten, language: language, present: present, badge: badge, translationLink: translationLink, name: function () { return names[language()] + (includeWalks ? text(' + 대사 없는 산책', ' + no-narration walks') : ''); } };
})();
