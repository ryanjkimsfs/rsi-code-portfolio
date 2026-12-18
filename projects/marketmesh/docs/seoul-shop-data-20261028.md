# Seoul official shop data — 2026-10-28

Prepared **500 additional historical business/shop records across 13 Gwangjin markets** in `assets/data/vendor-seoul-official-20261028.json` and its byte-equivalent `.json.gz`. Six of those markets previously had no loaded-source shop records. The pack uses the existing `{checkedAt, vendors, markets}` vendor-research schema. It is ready for parent integration through `vendorFiles`/`vendorPacks`; this task does not change JS, the server, canonical markets, existing vendor packs, or Onnuri shards.

These are verified **source records with explicit market affiliations**, not 500 independently verified operating businesses today. The source rows were last written on **2022-09-29 or 2022-09-30**. No source obtained establishes every current shop in every Seoul market.

## Deliverables and integration

- `assets/data/vendor-seoul-official-20261028.json` + `.json.gz`: 500 accepted additions, 13 partial-coverage records.
- `assets/data/seoul-shop-source-20261028.json.gz`: preserved public source cells/rows from all three downloaded datasets, original file hashes, download URLs/parameters, row numbers, licenses and access evidence. This is an audit input, not a frontend pack.
- `assets/data/seoul-shop-audit-20261028.json`: every Gwangjin acceptance/exclusion decision; 196-market existing/after coverage; all 575 Seoul registry records and unresolved crosswalks; Dongdaemun grouping counts; existing-input SHA-256 hashes.
- `scripts/import_seoul_shops.py`: deterministic, offline importer/auditor. Standard library only; imports the existing Onnuri name normalizer read-only.

Parent action: append **`'vendor-seoul-official-20261028'`** to the `vendorFiles` array in `assets/js/national-data.js`. The existing `sourceFiles`/`vendorPacks` path can load it unchanged. No new API key, server route, Onnuri refresh, feature flag, or browser-security override is needed. Preserve the historical `sourceDate`, `sourceDateBasis`, and partial coverage note when presenting the records. Individual shop-name translations are left to the parent language work; they are not invented here.

An offline VM check registered the pack **in memory only**, ran the current real loader and then the complete lazy Onnuri catalog, and confirmed all 500 additions survived unchanged, IDs remained unique, and Seoul loaded **14,022 combined listings**. Nationwide combined loaded listings were **72,692**. These are combined source-listing counts, not unique-business or current-census counts. Existing Onnuri summary fields describe their original import; do not reinterpret them as counts including this supplement.

```sh
python3 -B scripts/import_seoul_shops.py --check
# Rebuild only the new vendor JSON, gzip, and audit JSON:
python3 -B scripts/import_seoul_shops.py --write
```

`--check` regenerates the expected artifacts in memory and compares every byte. It also verifies canonical IDs, source-row conservation, duplicate screening, unique IDs, and the absence of manufactured products/GPS. If another contributor changes an existing vendor/data input, rerun the audit deliberately; changed inputs are recorded in the audit hashes.

## Downloaded official sources

| Source | Download/actual content | Imported outcome |
| --- | --- | --- |
| [Gwangjin: 전통시장 내 점포 이용성, 15111226](https://www.data.go.kr/data/15111226/fileData.do) | Complete XLSX, 266,239 bytes; sheet `1126재검토`; 653 populated rows, 62 named columns | 500 additions across 13 existing canonical markets |
| [Dongdaemun: 입주점포 종합정보, 15111907](https://www.data.go.kr/data/15111907/fileData.do) | Complete 631,424-byte CP949 CSV recovered and CRC/length verified within its public ZIP; 3,335 rows | 0: official grouping-code crosswalk unavailable |
| [Seoul: 전통시장 현황, OA-1176](https://data.seoul.go.kr/dataList/OA-1176/S/1/datasetView.do) | Complete 62,783-byte `서울시 전통시장 현황(2026년 하반기).xlsx`; 575 market/shopping-area rows | Registry/crosswalk audit only; no individual shop rows |

Both district portals label reuse unrestricted. Seoul OA-1176 uses public-license Type 1 attribution; Seoul Metropolitan Government is the source. Attribution and URLs are retained.

Downloads used the public portal's normal file-resolution endpoint, followed by its `check-limit.json` check, which returned `needCaptcha:false`, then the original file-download URL. No login, cookie reuse, API credential, CAPTCHA bypass, or private endpoint was used. Seoul's XLSX used the POST form published by OA-1176 (`infId=OA-1176`, `seq=12`, `infSeq=3`). Exact URLs and hashes are retained in the source snapshot. Search snippets and portal descriptions were discovery aids; imported affiliations come from the actual worksheet cells.

Gwangjin discrepancy: the page advertises **1,207 rows**. The workbook has **653 populated rows plus 554 empty formatted rows** after the header. Twenty trailing unnamed empty columns were omitted from the snapshot. The 20221227 dataset label and later portal metadata update are not shop-observation dates; the row-level `최종작성일(final_end_dt)` is September 2022.

Dongdaemun download limitation: the public ZIP advertises **339,204,127 bytes**, mostly sample imagery. The bounded 120-second fetch received **150,822,904 bytes** and timed out. The CSV is near the beginning and is complete: its local ZIP header length and CRC32 were checked before decoding; it contains exactly the portal's 3,335 rows. The incomplete archive and sample images are not shipped or claimed as a complete download. Its CSV SHA-256 is `46958b074817718ca2de1978822c98dd3b8ad43b6b4ca84bd67cb43ead5ed51b`. The server ignored a bounded byte-range request, so no range-based completion was assumed.

## Affiliation and duplicate rules

Gwangjin has the explicit column **`소속 시장명(market_nm)`** and an individual **`시설명(poi_nm)`**. Affiliation is taken directly from that field, not a radius, polygon, street, or nearest market. Thirteen reviewed label mappings preserve the distinctions between building markets and alley markets. In particular, 광성, 중곡제일 building, and 중곡제일 alley are three different IDs; 노룬산 building/alley and 신성 building/alley remain separate.

The mapping audit records the original label, canonical ID/name, and corresponding 2026 Seoul registry label. [Gwangjin's official market list](https://www.gwangjin.go.kr/portal/main/contents.do?menuNo=200736) distinguishes these building/alley identities and their lot addresses. [Seoul's official Gwangjin event notice](https://youth.seoul.go.kr/infoData/sprtInfo/view.do?key=2309130006&sprtInfoId=52567) explicitly identifies 자양한강전통시장 as the former 능동로골목시장. The current canonical IDs and names were preserved.

The worksheet has some inconsistent **market-level** addresses (for example 광성 repeats a 중곡제일 address). These were not copied into shop addresses or used to assign markets. Vendor addresses use the row's own city, district, road and building components. The named building/alley affiliation, canonical identity and official registry distinction are the basis for mapping.

Duplicate screening reads every existing `vendor-*.json` pack, `seoul-market-profiles.json`, the complete linked `onnuri-catalog.json`, and the current index/summary/raw data. Within the same canonical market, NFKC/case/corporate-marker/punctuation-normalized equal names are excluded. Parenthetical variants, containment matches of at least three characters, and name similarity at least 0.84 are conservatively held for review, never automatically merged. Repeated source names and repeated phone-plus-address pairs are also held. The source lacks a persistent business registration identifier; this reduces duplicate risk but cannot establish physical-business uniqueness or distinguish every rename.

| Gwangjin decision | Rows |
| --- | ---: |
| Accepted additions | 500 |
| Existing normalized name | 75 |
| Possible existing name variant | 22 |
| Ambiguous repeated source name | 4 |
| Ambiguous shared source phone/address | 8 |
| ATM, not a shop | 1 |
| 면곡시장: no canonical market ID | 43 |
| **Total populated source rows** | **653** |

The contact holds include differently named businesses sharing exactly the same address and telephone. No preferred identity was selected. The four repeated-name holds are two 대박치킨 and two 양꼬치 rows in 화양제일. The 43 면곡시장 rows remain available in the source snapshot for a future reviewed canonical-market addition; they are not assigned to a nearby market.

Records retain Korean shop names, their original industry hierarchy, exact row references and historical dates. `products` and `menu` are empty because industry labels do not establish actual stock or menu items. Category tags use only explicit source industry fields; unknown categories remain `other`. Named commercial services/medical/education tenants in the source roster are retained, so this is broader than food retailers. A 365 ATM is excluded.

All `lat`/`lng` values are null. The workbook confusingly labels X as latitude while storing approximately 127, and Y as longitude while storing approximately 37; many rows also share building points. Raw coordinate cells remain in the audit snapshot, but no shop-entrance accuracy is asserted. Historical operating hours, accessibility and payment flags remain raw evidence and are not promoted to current UI claims. Unavailable telephone placeholders are null; no phone numbers are reconstructed.

## Coverage compared with existing MarketMesh/Onnuri data

The existing import was reused, not overwritten or rerun. It contains 225,803 original nationwide Onnuri rows, 70,915 distinct linked listings across 926 markets, plus unresolved rows. The existing importer documents a mismatch against the [current Onnuri portal](https://www.data.go.kr/data/3060079/fileData.do), which advertises 125,589 rows and a 2026-07-31 dataset date. That page date does not establish observation dates for the supplied MarketMesh rows or current voucher acceptance.

The Seoul baseline is **196 canonical markets**, **31,650 raw Onnuri rows**, **13,422 linked Onnuri listings**, and **251 curated records**. After 151 existing Onnuri-to-curated attachments, there are **13,522 combined listings across 175 markets**. Adding this pack yields **14,022 listings across 181 markets**; **15 canonical Seoul markets still have no shop records**. The complete per-market audit includes zeros as well as additions.

| Existing canonical market | Prior combined listings | New records |
| --- | ---: | ---: |
| 광성시장 | 0 | 16 |
| 노룬산골목시장 | 34 | 17 |
| 노룬산시장(건물형) | 1 | 14 |
| 능동로골목시장 | 0 | 83 |
| 신성골목시장 | 1 | 39 |
| 신성종합시장(건물형) | 2 | 4 |
| 영동교골목시장 | 0 | 51 |
| 자양전통시장 | 131 | 43 |
| 조양시장(건물형) | 6 | 16 |
| 중곡제일시장(이오상사) | 0 | 9 |
| 중곡제일전통시장(중곡제일시장) | 0 | 105 |
| 한아름시장 | 1 | 23 |
| 화양제일골목시장 | 0 | 80 |
| **Total** | **176** | **500** |

The newly downloaded Seoul registry includes **106 registered markets, 127 recognized markets, 11 unregistered markets, 65 shopping streets and 266 alley shopping areas**. Only **166 of its 575 rows** match a current canonical market by exact normalized name and district. The other **409 need crosswalk review**: some are aliases, some are outside the existing narrower catalog, and some are newer records. They must not be described as 409 definitively missing traditional markets. Registry stall counts describe a different date/scope and cannot serve as a completeness denominator for these mixed-source shop listings.

## Concrete remaining requirements and exclusions

1. **Dongdaemun code crosswalk:** obtain the district's official mapping for `아이디` codes M01–M20 and U01–U04, with the corresponding market/commercial-area names and scope. The CSV has 2,416 M-code rows and 919 U-code rows, but no market-name column. Codes alone do not identify canonical markets. All 3,335 rows are retained and none imported. Public district map pages were inspected; their commercial-area codes use another scheme and were not guessed into this dataset. The publisher is Dongdaemun 정책관리관; the portal also directs requests for the complete shop image set to that department. No contact was sent.
2. **Market identity coverage:** review the 409 unresolved Seoul registry labels and add missing canonical markets through the parent-owned catalog process. 면곡시장 is an immediate, explicit 43-row opportunity. A parent registry addition must establish its own source and canonical ID before these rows can load.
3. **Existing Onnuri review rows:** some Gwangjin merchant rows already exist in the unresolved raw import under longer aliases such as `중곡제일골목시장(중곡제일전통시장)` and `능동로골목시장(자양한강전통시장)`. They are not currently loaded listings. This supplement does not relink them, alter vouchers, or change shards. Future alias reconciliation must deduplicate against these 500 additions before publishing another pack.
4. **SEMAS shops API:** [상가(상권)정보_API, 15012005](https://www.data.go.kr/data/15012005/openapi.do) requires a data.go.kr account, utilization application and valid service key; the page advertises automatic approval and a 10,000-call development allowance. No key was sought or used. Its listed shop/name/industry/address/coordinate fields do not by themselves prove traditional-market membership. A key alone would not resolve affiliation; an official market-to-shop mapping or exact independent evidence is still needed.
5. **Aggregate Seoul datasets:** [OA-15577 점포-상권](https://data.seoul.go.kr/dataList/OA-15577/S/1/datasetView.do) supplies industry-level counts by commercial area, not named shop rosters. [Seoul's market visualization](https://data.seoul.go.kr/bsp/wgs/theme/detail/2.do) warns about estimated counts and its subset of defined commercial areas. Neither was expanded into fictitious individual shops.
6. **Current completeness:** updated district/merchant-association rosters need a stable shop ID, explicit market ID/name, unit address, active/closed status and observation date. Non-Onnuri merchants and turnover since 2022 remain uncovered. No percentage of all operating shops is asserted.

Validation completed: deterministic importer check; source-row/count reconciliation; duplicate and ID checks; gzip equality; canonical affiliation checks; original input hash preservation; real loader plus full Onnuri merge in an offline VM. Browser testing was unnecessary for this data-only task and was not run.
