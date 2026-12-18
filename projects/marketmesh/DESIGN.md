# MarketMesh design system

Updated 2026-11-02: one combined website, preserving the previous design’s visual identity and the current version’s functionality. The main site at port 8000 is the working version. `previous-design/` is an unchanged reference snapshot.

## Visual authority

Use the warm, restrained appearance of `previous-design/`: white navigation, warm off-white pages, forest-green actions, the original colorful transparent wordmark, and self-hosted Pretendard. The former indigo shell and province patchwork are retired. Do not reintroduce the “지역으로 찾기” diagram, treemap, or colored regional panels.

## Tokens

| Role | Value |
| --- | --- |
| Page | `#faf9f6` |
| Secondary surface | `#efeee9` |
| Cards and header | `#ffffff` |
| Main text | `#242820` |
| Secondary text | `#484e43` |
| Muted text | `#62675e` |
| Dividers | `#dfdfd6` |
| Control borders | `#b8bcb0` |
| Primary action | `#354d38` |
| Primary hover | `#213825` |
| Selection | `#edf0e8` |

`assets/css/platform.css` contains the original shared presentation. `assets/css/unified.css` is the final shared layer on every root HTML page. Page-specific styles own their existing layouts. Do not add an alternative site theme or duplicate feature implementations.

## Typography and interaction

- Pretendard with appropriate CJK and system fallbacks. Body text 16px; secondary result and map text at least 14px.
- Calm 650–700 weight names and headings, rather than oversized extra-heavy titles.
- Tabular figures for counts, distances, prices and dates.
- At least 44px for primary controls and touch navigation; native keyboard focus remains visible.
- Simple SVG controls, generous whitespace and clear dividers. Keep corners around 6–10px. Avoid decorative lift, gradients and heavy shadows.
- Reduced-motion preferences disable animation and smooth scrolling.

## Main journeys

1. Search by market, area, shop or goods. Categories stay directly under the large search field.
2. Area dropdown, explicit Near me control, 1/5/10/25 km radius, and relevance/distance sorting narrow the results.
3. Desktop results on the left, Naver map on the right; mobile uses the existing stacked layout. No regional diagram sits between search and results.
4. Selecting a market centers the map and opens a centered accessible quick preview. Exact-name search can open this preview directly.
5. Market pages lead with real shop listings, goods, contact actions, and original published market layouts when available.
6. Credited shop photographs, language-matched videos, social previews and articles remain available. Large horizontal media controls and see-more sections are retained.
7. The newer stall-video/AI demo navigation, zoom controls, cart, saved shops, and vendor rest-day calendar remain accessible; sample functions retain their demo labels.

## Shared details retained from the newer version

- Region context in a small neutral green label, not a province-color system.
- SVG directional/close/play icons and external-link indicators.
- Explicit public view and like labels, including zero, loading and unavailable states.
- Responsive navigation with all four destinations reachable on mobile.
- Naver provider fixes, Korea bounds/mask and Leaflet fallback.
- Original source attribution, per-language media selection, honest coverage gaps and location privacy.

## Content rules

Do not fabricate stores, exact stall coordinates, hours, images, views or likes. A market coordinate is not a shop coordinate. An original published plan is not guaranteed current tenancy. Keep source links and visible unknown states. No new content or dataset was substituted during this design merge.

## Search and detail behavior (2026-11-03)

The homepage and map ask what product or market the shopper needs. Product searches list matching markets, with matching shops inside each market preview; there is no separate shop tab or upfront shop grid. Explicit search submission may request location, with a region/relevance fallback when unavailable. Result distances use the market’s source coordinates. Selection replaces the map column with a shared inline page preview; the list stays available and Back to map restores the existing map, centered on the selected market at zoom 15. Discovery opens at city scale (zoom 12); searches focus the first matching market at zoom 13. All market pins remain available, with an explicit fit-results control for a wider overview. Original market layouts, source photos, contact actions and full detail pages remain available.

## Polish pass (2026-11-16)

Refinement within the identity above; no new theme.

- One page edge: header, content and footer share `--wrap` (1320px, 40px side margin on desktop, 16px on phones). `national-main` and `discovery-main` no longer set their own widths.
- One corner scale: `--radius-sm` 6px, `--radius` 8px, `--radius-lg` 10px, set in `unified.css`. Pill (999px) and 12–28px corners in the demo-era stylesheets were corrected at their source; only count badges stay round.
- Text floor: visible text is at least 14px (`.875rem`). Exceptions are labels drawn over video or inside SVG plans, count badges, and calendar day cells.
- Selected chips and tabs use the primary green, never ink black.
- Interface icons come from `assets/vendor/lucide/` through `MM.icon()`. No emoji in controls, chips, breadcrumbs, toasts or selects. Product placeholder tiles and star ratings are content, not controls.
- Breadcrumbs use ` / ` on every page.
- Market head: the view count is quiet inline text, with one rule above the counts and one around the section links.
- Shop page: details left, source photograph right from 960px.

## Supplied stall photographs (2026-11-17)

`stall-observations.css` adds photo galleries and dated price observations within the existing warm/green identity. Photographs are displayed uncropped in detail galleries and can be opened at full resolution. Market-card thumbnails may crop visually; the underlying evidence remains intact. Mobile stall pages lead with the photograph, then details and price cards. A price button selects its exact supporting photo. No detection boxes, model confidence scores, generated product images or claims of live prices appear in the shopper flow.

## Map hover summaries (2026-11-17)

Individual market pins on the homepage and map show a compact, clickable summary on hover or keyboard focus: market name, public views/likes, address, phone and listed goods. The summary reads counts without recording a view. Clicking the pin or summary opens the existing market information panel; touch activation opens it directly. Cluster pins continue to zoom. The shared summary supports Naver and Leaflet, Escape dismissal, viewport positioning and return-to-map navigation.

## Homepage media and selected-market coverage (2026-11-18)

Homepage videos, social posts and articles use the complete catalogue filtered by the selected language. Market search, area, distance, sorting and vendor-data loading do not reorder or remount these rails; playback, expanded cards and scroll positions remain in place. Explicit social platform/hashtag filters still change the social rail, and language changes refresh the media. Keep featured visits and other videos in their separate groups.

Selecting a market now hides the search introduction, filters, results sidebar and global homepage media, replacing the workspace with a full-width market detail page. This supersedes the November 3 map-column-only preview. Market information (or the verified market website) is followed by videos, social posts and articles in the homepage order. Featured visits and other videos remain separate groups; every card belongs to the selected market and respects the selected language. “검색 메뉴 및 리스트로 돌아가기” restores the existing query, filters, results, scroll position and focus, with the map centered on the selected market.

The “영상·SNS·기사 보기” button jumps to that coverage and focuses its heading. Closing or replacing a preview releases its players and rail observers. Full market pages continue to show only that market’s source-backed, language-matched coverage. All article section titles use “글/기사로 만나는 시장”. Video dates use the source's `publishedAt`, localized into the selected language; missing or invalid dates display “게시일 미제공” and never use the review date as a substitute.

## Homepage counters and navigation (2026-11-18)

At the user's request, the homepage retains the label “방문자수” but counts actual page arrivals, including reloads. This measures cumulative access, not distinct people; the user explicitly requested a compact display without an explanatory caption. The count is derived from existing `view_events` with `kind=page`; no historical numbers are estimated or seeded. Feature clicks only increase the separate “조회수”. Both counts refresh from the server every ten seconds while the page is visible; refresh reads and request retries never create additional visits. The internal unique-browser history is preserved separately.

The two primary navigation links use 18px bold text, at least 50px desktop / 52px mobile targets, and a green background and underline for the active destination. The mobile menu exposes the same current-page state.

Navigation is aligned with the lettering in the original logo; its decorative mark and transparent margins are not the optical center. At intermediate widths, the search field wraps beneath the logo and navigation. The shared footer ends with `© [current year] MarketMesh. All rights reserved.` across all active pages.

## Source-backed product photographs (2026-11-18)

The “실시간 시장 내 제품 확인” navigation opens `shops-demo.html` at the top, without the former `#live` jump. It uses the existing verified shop-photography and reviewed stall-observation directories. Photos must match the specific shop and market; stock images and unknown photo associations are excluded from this photo-led listing. Shops without verified photos remain in their market's text directory. Face-blurred public derivatives remain in use. The optional recorded-video detection demonstration stays in a collapsed section below the listing and is explicitly labeled as a demonstration.

Official social profile links appear immediately below a verified market homepage address, and in native previews and full market pages. Only accounts linked by an official market website are included; currently five accounts for Mapo and Namdaemun have that evidence. A creator's visit or a matching account name alone does not establish an official account.

Hashtag search distinguishes saved catalogue filtering from external platform retrieval. Missing YouTube/X credentials are shown as an unconnected search, not evidence that those platforms contain no matching posts. External platform search links remain available.
