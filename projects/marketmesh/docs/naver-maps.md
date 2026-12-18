# Market map providers

Naver Maps is the primary provider when `NAVER_MAPS_CLIENT_ID` is configured.
The local previews on ports 8000 and 8001 are configured and were verified with
real Naver map tiles on 2026-10-29. The Client ID lives in each local `.env`,
which is excluded from Git. A fresh checkout must configure its own environment.
With no key or a provider failure, the shared map uses the bundled Leaflet
library and OpenStreetMap tiles.

To enable Naver, register a Maps application with **Dynamic Map** enabled,
register the website's web service origin in Naver Console, and put its
**public Client ID** in the server environment or local `.env`:

```dotenv
NAVER_MAPS_CLIENT_ID=your-public-client-id
```

Register both `http://localhost` and `http://127.0.0.1` for local previews;
they are different hosts. The current application also retains its registered
production domain. Register the actual deployment domain before deployment.

Restart `python3 server.py`. `GET /api/map-config` returns only
`{"naverClientId":"your-public-client-id"}` (or an empty string), with
`Cache-Control: no-store`. A Naver Client Secret is neither read nor exposed.
Never put a secret in this public Client ID setting. The browser loads:

```text
https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=PUBLIC_CLIENT_ID&callback=__mmNaverReady
```

Verified against the current official [JS v3 getting-started guide](https://navermaps.github.io/maps.js.ncp/docs/tutorial-2-Getting-Started.html)
on 2026-10-26: the current query parameter is `ncpKeyId`; the guide also
documents `window.navermap_authFailure`. Application setup is covered by
the official [Client ID guide](https://navermaps.github.io/maps.js.ncp/docs/tutorial-1-Getting-Client-ID.html).
Marker HTML elements and map cleanup follow the [Marker API](https://navermaps.github.io/maps.js.ncp/docs/naver.maps.Marker.html)
and [Map API](https://navermaps.github.io/maps.js.ncp/docs/naver.maps.Map.html).

## Shared browser interface

Load `core.js`, then `market-map.js`. Leaflet JS/CSS are loaded locally on
demand if the page did not already include them. No map-page CSS is required
for the shared marker icons.

```js
const map = await MM.marketMap.create('homeMarketMap', {
  onSelect(market) { choose(market); },
  onStatus(status) { statusElement.textContent = status.message; }
});
map.setMarkets(markets);
map.fit(markets);
map.select(market);
map.showUser({ lat: 37.5665, lng: 126.9780 }); // only a user-approved origin
console.log(map.provider);
map.destroy();
```

- Market input: `{id, name, lat, lng}` plus any caller-owned fields.
  Coordinates must be finite numbers within the South Korea map frame. Missing coordinates
  are skipped by the map; the page retains those records in its results.
- `setMarkets(markets)` replaces markers without moving the viewport.
- `select(market)` highlights and centers at zoom 15; `select(null)` clears
  selection. Programmatic selection does not invoke `onSelect`.
- `fit(markets)` fits valid coordinates; `fit()` uses the current markers.
- `showUser(origin)` adds a location marker and centers the map. It does not
  request geolocation, persist coordinates, or change the URL.
  `showUser(null)` removes the user marker and forgets the origin, without
  moving the viewport. A later provider switch cannot restore that location.
- `destroy()` removes map resources, listeners and observers; repeated calls
  are safe. Call it before reusing the same host.
- `provider` is a live getter: `naver`, `leaflet`, or `none`.
- `onStatus` receives `{provider, state, reason, message}`. Render `message`
  as text. `state` is `ready`, `tiles-unavailable`, or `unavailable`.
  `reason` is `null` for Naver or `missing-key`, `config-unavailable`,
  `sdk-unavailable`, `auth-failed`, or `offline` for fallback.

The SDK callback is checked after the current script finishes evaluating,
because Naver can invoke it before exporting `naver.maps`. If authentication
invalidates the SDK before cleanup, a teardown exception cannot block the
fallback map. The host exposes `data-map-provider` and
`data-map-fallback-reason` for inspecting the active provider.

Config requests are bounded to 3 seconds and SDK loading to 8 seconds.
An SDK/network error or authentication failure switches to Leaflet. Late
authentication failure preserves the market selection. Once Naver has failed
authentication, reload the page after fixing its key/origin registration.
The offline event also switches a running Naver map to Leaflet. OSM tiles
still require a connection or browser cache: failed tiles are reported
explicitly while local coordinate pins and the list remain usable. If the
local Leaflet script is unavailable, the controller returns `provider: none`
and the page keeps its market list.

Markers use a 20px storefront SVG inside a 24px marker. Visible markets are grouped in a 44px
projection grid and rebuilt on viewport idle, not on every pointer movement.
Selected markets remain separate from clusters. The sidebar uses incremental
40-record pages and includes markets without coordinates.

Both providers restrict panning to the South Korea frame (32.7–38.75°N,
124.3–132.2°E) and zoom to levels 6–19. The frame retains Jeju, western
islands, Ulleungdo and Dokdo. Overseas coordinates cannot recenter the map.
Leaflet also disables world wrapping and limits tile requests to this frame.

`assets/data/korea-context-mask.json` hides the map outside South Korea
with a neutral, non-interactive layer. It is derived from the public-domain [Natural Earth
1:10m country polygons](https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_10m_admin_0_countries.geojson),
with an outward 0.05-degree margin (about 4–6 km) to preserve coastal roads,
ports and islands. All 1,377 source market coordinates remain visible.
The JSON records the source, processing, license,
retrieval date and original SHA-256. It is presentation geometry, never a
legal boundary or source for market locations or stall layouts. If it cannot load, the maps
retain their pan and zoom limits. Market-specific 안내도 and stall layouts
are independent and remain available in market details.

## Map page

The default region is Seoul, with all 17 provinces/cities available, a
“Choose an area” prompt and an explicit nationwide control. No district defaults to “All Seoul”. Search,
region, original-plan filter and selected market ID can be shared by URL.
Location is requested only by pressing a location button, is kept in memory,
and is never included in URL parameters. Nearby results use straight-line
Haversine distances with 1/5/10/25 km radii (selectable before geolocation), and remain empty until the user
shares an origin. Details use a centered native dialog with Close, Escape,
outside-click dismissal and focus return. Vendor previews call
`await MM.national.loadVendors(records, market.id)` only after opening details;
they never fetch the nationwide vendor catalog. Photos use the parent's
optional `MM.marketPhotos.figure`, or credited `market.images` records.

## JSON gzip sidecars

Clients keep requesting `assets/data/example.json`. If a fresh neighboring
`example.json.gz` exists and `Accept-Encoding` permits gzip, the server sends
it with `Content-Type: application/json`, `Content-Encoding: gzip`, accurate
compressed `Content-Length`, and `Vary: Accept-Encoding`. The browser
decompresses transparently. Both files must exist; generate the sidecar after
writing the JSON. Older sidecars are ignored.

Absent gzip support, `gzip;q=0`, and Range requests receive the ordinary JSON.
HEAD negotiates the same representation without a body. Direct `.json.gz`
URLs are not public routes. Original files and sidecars are resolved under
the static root and hidden paths/outside-root symlinks remain blocked.

## Checks

```sh
node scripts/check_market_map.cjs
python3 scripts/test_map_server.py
node --check assets/js/market-map.js
node --check assets/js/national-map.js
python3 -m py_compile server.py
```

If Playwright and Chrome are already available, start the local server and run
`MAP_TEST_URL=http://127.0.0.1:8000 node scripts/check_map_browser.cjs`.
This browser suite intercepts market/provider/tile responses with fixtures
and covers desktop/mobile layout, filters, dialogs/focus, geolocation
success/refusal, real distance rendering and provider/tile errors.

The provider tests use SDK/DOM fixtures and exercise missing keys, SDK errors,
offline state, initial/late auth failures, viewport grouping, selection,
coordinate validation and cleanup. HTTP tests use a temporary directory and
ephemeral port, covering public config isolation, gzip quality negotiation,
identity, HEAD/query, Range, stale files and symlink/path safety. They do not
read or write the application database. Live Naver authentication cannot be
verified until a valid Client ID and origin registration are provided.
