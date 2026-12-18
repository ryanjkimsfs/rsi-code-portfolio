# Reviewed market websites — 2026-11-03

## November 18 update

The selected-market view now fills the search workspace and temporarily hides the search controls and result sidebar. “검색 메뉴 및 리스트로 돌아가기” restores those controls and the selected market on the map. Market-specific videos, SNS posts and articles appear underneath the market information or external website.

At the user's request, 마포농수산물시장 (`kr-1be3f72b4800c7b9`) now links to `https://manongmarket.qshop.ai`. The page identifies the market at 월드컵로 235 and links to its 매장소개 directory (`/zbOAJ`). It was rendered successfully in the unchanged sandboxed iframe on the local preview. Earlier MFMC tenant-directory and layout citations remain intact as original evidence. The dated review record retains its old audit and includes this follow-up. Technical framing checks do not establish permission to reproduce a website.

The original three-market experiment has expanded to 104 reviewed markets. Search for a product or market on `index.html` or `map.html`, then click a result. Where an approved website exists, its shop/product/layout content immediately replaces the map inside the existing preview. There is no homepage website section or second opening click. Other markets retain the native preview.

## Review and coverage

All 115 nonempty own-website candidates from the previous nationwide review were classified. Seven additional market-specific Wonju government directories were checked and excluded because their `X-Frame-Options: SAMEORIGIN` headers forbid cross-origin embedding. Across all 122 candidates, 104 were approved and 18 excluded. This is the reviewed candidate set, not a claim that no other market websites exist.

Approval requires correct market/operator affiliation, useful named shops, goods or published layouts, and a real rendered iframe in unmodified Chrome with `sandbox="allow-scripts allow-same-origin allow-forms"`. HTTP 200 alone is insufficient. No certificates, frame policies or source HTML were bypassed or rewritten. Review evidence and exclusions are in `market-website-review.json`; the runtime allowlist is `../assets/data/market-websites.json`.

Among excluded examples: the 중부시장 candidate is an individual retailer rather than that market's official site; 상계중앙시장 authority/content could not be established; several sites return errors, and others forbid frames. Their existing MarketMesh shop information remains usable.

## Scope and language

Some valid sites cover an association, an entire complex, nearby shops, a seasonal event or one featured shop. Visible localized scope notes distinguish those from a market-only tenant list. 백년시장's event menu uses source-labelled illustrative food images; the preview explicitly identifies them as illustrations. Published directories and prices may be historical and are not treated as live inventory. Interface controls support Korean, English, Chinese and Japanese; external pages retain their source language.

The current search remains available through Matching shops, including exact published layouts. Back to map restores the selected market. Source links can navigate the frame, but pop-ups and top-level redirects are blocked. A retry and native-information action remain available if an external page stops working. A cross-origin load event is never presented as proof of successful loading; slow requests release busy status after 12 seconds.

## Deployment

Forty approved URLs use HTTPS and 64 use HTTP. All were tested in sandboxed HTTP local previews. HTTP URLs are not auto-upgraded or embedded beneath HTTPS; native market information is shown instead. HTTPS sources have not all been tested under every deployment domain or future source policy.

`check_market_sites_browser.cjs` exercises the result-click flow, representative expanded sources, product matching, source navigation, scope notes, map return, responsive widths, four languages and HTTPS fallback. `check_market_websites.cjs` validates source isolation and failure behavior. Browser tests intercept every local API request; visitor and engagement tests use temporary databases. No fabricated visits/likes are written to public totals. The previous-design snapshot remains unchanged.
