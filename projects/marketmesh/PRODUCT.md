# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Shoppers in Korea, including visitors reading in English, Chinese or Japanese, who want to plan a trip to a traditional market (전통시장): find a market near them, see which shops are inside and what they sell, look at stall photos or live camera views, build a shopping list, then go or call. The user asked for the site to work as an actual professional public website, not only a competition demo.

## Product Purpose

MarketMesh is a nationwide directory and planning tool for Korean traditional markets: 1,394 markets and 72,692 loaded shop listings, with maps, stall photos, live stall views, AI-detected produce, a basket and "what to buy next" recommendations. Success means a shopper can get from "where should I go" to a specific market, shop and product without getting lost, on desktop or phone.

## Positioning

Grounded in sourced public data (SEMAS Onnuri merchant data, district worksheets, OSM, original publisher photos) with provenance kept visible, plus live stall views and AI produce detection that ordinary market listings do not have.

## Operating Context

Started from the spec *Traditional Market + KSEF* (a KSEF competition entry). Reference site the user pointed at: https://mysijang.com/m/market/1/. Static multi-page site (HTML/CSS/vanilla JS) served by `server.py`. The map uses Leaflet/OpenStreetMap until a Naver Maps key is configured.

## Capabilities and Constraints

- Journeys, all equally important: find a market (search, region filter, near me, map); browse shops in a market (market → shop → products, photos, call); live camera / AI demo (stall live view with zoom in/out, AI-detected produce); cart and recommendations.
- Pages: index (find markets), shops (explore shops), map, market, shop, store, search, cart, merchant (owner screen), market-demo, shops-demo.
- Must-haves from the spec: zoom in/out on the live view, search menu, call button, nearest-first market ordering, and a photo capture time under every stall photo that is impossible to miss. Some stalls post photos only, with no camera.
- AI-read prices are optional and must be flagged as estimates.
- Four interface languages: Korean (default), English, Chinese, Japanese. Text uses `data-ko`/`data-en` attributes.
- Location is requested only by the user's own action, stays in the tab, and never enters URLs.
- Missing or failed photos get no substitute artwork. Coverage gaps show honest empty states.

## Brand Commitments

Name: MarketMesh. Colorful wordmark with a mesh symbol (also the favicon) on a transparent background; no dark-mode recoloring (see `docs/brand-assets.md`).

## Evidence on Hand

Real market and shop data in `assets/data/`, attributed stall photographs in `assets/img/`, demo video in `assets/video/`, source documentation in `docs/`. No testimonials, user counts or press exist; none may be invented.

## Product Principles

1. Truth over polish: every listing, photo and count keeps its source; gaps are stated, never filled.
2. Every journey is equally reachable within a couple of clicks from any page.
3. Works for a first-time visitor in any of the four languages.
4. Location and personal data stay with the user.

## Accessibility & Inclusion

Korean and CJK typography must render correctly; shoppers include older visitors, so text sizes and touch targets should be generous.
