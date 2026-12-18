# International market social posts

The homepage's social rail shows up to ten individual posts initially, rotating between available platforms. Additional posts and existing channel references remain under See more. The selected site language filters written posts, and the platform selector combines with the visitor's existing area and hashtag filters; it never requests location access or widens the selected area. `?platform=x` and similar URLs preserve the platform choice without storing the visitor's coordinates.

## Source packs

- `social-expansion-x.json`: additional X posts, including Japanese-language sources.
- `social-expansion-tiktok.json`: additional international TikTok posts.
- `social-expansion-asia.json`: publicly verifiable posts on Chinese and Japan-native platforms.

Each pack contains original links, credited publishers, exact-market evidence, Korean and English summaries, language evidence, and a record of unavailable/rejected sources. Hashtags must come from the source. The collection is bounded research, not a complete platform index. Private, deleted, login-only and ambiguous-location posts are not added as verified posts.

## Display policy

Instagram, TikTok and X retain their existing click-to-load native players where language and media-type evidence permit. Written captions alone do not verify the video's spoken language. Source summaries can still be translated and displayed with an original-post image.

Douyin (抖音), RED/Xiaohongshu (小红书), Bilibili, Weibo, Lemon8, note and Huya have strict, platform-specific exact-post URL checks. Accepted records use credited preview cards linking to the original post. No undocumented iframe endpoint, login proxy, downloaded media or fabricated preview is used. The selector shows a platform only when records for it exist; supporting a URL pattern is not a claim that research found an accessible post on that platform.

Preview images must have `thumbnailMetadata.status: verified`, match the original `sourceURL`, identify the credit and evidence URL, and match the stored thumbnail URL. If an image cannot load, the card retains a clear original-post link. Some platforms' signed CDN URLs expire; missing images are never replaced with generic market photos. Platform restrictions may also require visitors to open the original app.

Publisher credit means the account that published the source, not necessarily the original camera operator or the person shown. No celebrity identity, recording GPS, popularity rank, view count or like count is inferred.

## Maintenance

`python3 scripts/refresh_social_previews.py` refreshes the curated Instagram/TikTok/X source previews, including the new X and TikTok packs. It does not discover new posts or refresh foreign-platform image URLs. Recheck those against their original pages before updating their metadata.

```sh
node scripts/check_social_expansion.cjs
node scripts/check_media_selection.cjs
node scripts/check_discovery_controller.cjs
node scripts/check_social_previews.cjs
python3 scripts/validate_market_sources.py
```

The checks cover source/market identity, deduplication, actual loader integration, exact-post URL validation, attribution, source-only fallbacks, language rules, platform/hashtag/area combinations, and gzip consistency. Browser verification should include filtering, mixed-platform scrolling, image loading and a narrow mobile viewport.

## Expansion and browser checks — 2026-10-28

The three international packs add **65 individual posts across 13 canonical markets**: X 25, TikTok 25, note 7, Lemon8 3, Douyin 2, Weibo 2 and Huya 1. They retain **60 source-bound preview images**. Two Weibo images that passed HTTP checks failed in the actual browser, so those images were removed while the credited original posts remain. Douyin posts are source-only. No Bilibili or RED post was accepted without exact original-source evidence.

Browser checks loaded all 32 TikTok previews (25 new plus seven existing), all 25 X previews (24 new plus one existing), all seven note images, all three Lemon8 images and the Huya image. Browser success at this date cannot guarantee signed CDN availability later.

The subsequent four-language change filters these stored posts to the selected Korean/English/Chinese/Japanese language. Selecting a language can yield fewer than ten matching posts; no duplicates or mismatched-language filler are added. Caption-only posts can display original images and text, but do not become language-verified video players. Live hashtag search is a separate, explicitly submitted source flow; see `live-social-search.md`. It is not a preloaded result list or a complete social-platform index.
