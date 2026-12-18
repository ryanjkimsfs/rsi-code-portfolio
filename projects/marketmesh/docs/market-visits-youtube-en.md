# English YouTube market visits

Checked 2026-10-28. The companion JSON and deterministic gzip contain **12 new, distinct original videos and 4 featured-only overrides**, contributing **16 English-eligible featured visits across 8 existing market records**. The new posts cover 5 markets. All featured visitors are established creators: Mark Wiens, Doobydobap, Mike Chen, Zermatt Neo, Korean Englishman and Miss Mina. Other existing English uploaders are not automatically marked famous.

Only `assets/data/market-visits-youtube-en.json`, its `.gz`, and this note are owned by this research task. The main task handles loading and UI behavior.

## Checks

Every new video's public watch-page metadata and YouTube oEmbed agree on the exact original title and author. All 12 new uploads and the 4 existing override targets returned `playabilityStatus.status: OK` and `playableInEmbed: true`. This verifies public availability and embed permission at the check time, not uninterrupted playback on every device or in every region.

Language classification uses the original player's English source-ASR caption track `a.en`, plus an explicitly labeled original English audio track where available. English titles and descriptions alone were never used as language proof. Two original transcript samples were additionally read in YouTube's normal public browser UI: Mark Wiens' Netflix/Gwangjang visit and Doobydobap's Jeju visit. The remaining ten new entries use caption/audio metadata and honestly say that caption text was not retrieved. Direct public caption-file requests returned empty responses; no login, alternate client, access bypass, third-party transcript service, media download or rehosting was used.

YouTube can choose a regional dub. Strictly Dumpling's Jeju upload has English original audio `en-US.4`, but the inspected Korea-locale player selected an automatic Korean dub. That new entry has `languageMode: audio-option`. Miss Mina's existing video also exposes original English alongside regional auto dubs; its previously verified English transcript and other language fields are retained unchanged, as requested.

Creator status is separately supported by original channel identities and visible audience/verification metadata. At inspection, the verified main channels displayed approximately 12M subscribers for Mark Wiens, 4.51M for Doobydobap, 4.29M for Strictly Dumpling, 4.58M for Zermatt Neo, 6.19M for Korean Englishman and 1.13M for sweetandtastyTV. These are approximate observations, not permanent audience claims or a general automatic fame threshold. Mark Wiens Abroad displayed about 1.14M and is cross-linked as Channel 2 from the verified main channel. VisitSeoul's collaboration explicitly names **Tina / Doobydobap as its visitor**; it is not featured merely because a tourism organization uploaded it.

## New original videos

The original titles remain verbatim in JSON. The labels below are editorial descriptions.

| Original video | Visitor | Exact associated market | Scope / evidence |
| --- | --- | --- | --- |
| [VisitSeoul market collaboration](https://www.youtube.com/watch?v=UBtGhwEHRVg) | Doobydobap | 경동시장 · `kr-af6138e980db1c11` | Publisher identifies Gyeongdong and its Dongdaemun-gu address. Gwangjang in the title is a comparison. |
| [Netflix food-stall visit](https://www.youtube.com/watch?v=GalLzn7Tyzo) | Mark Wiens | 광장시장 · `kr-3847640c11652321` | Transcript read at 00:28–00:56 and 01:48–02:16; original description names market stalls. Later Dongdaemun waffle stop is separate. |
| [Gwangjang street-food vlog](https://www.youtube.com/watch?v=SYE0eTOIyYs) | Doobydobap | 광장시장 · `kr-3847640c11652321` | Original title and location section explicitly name Gwangjang. |
| [Jeju City five-day market](https://www.youtube.com/watch?v=nXGVX5LJCag) | Mike Chen | 제주시민속오일시장 · `kr-815c67e01b389c78` | Creator's location link explicitly identifies Jeju City Traditional Five Day Market. Original English audio is selectable. |
| [Busan seafood tour](https://www.youtube.com/watch?v=1JIOAUEPYLQ) | Mark Wiens | 자갈치시장 · `kr-3f7dd7f6aabc22ed` | Jagalchi purchase/upstairs meal only. Gukje, other restaurants and Amnam Park remain separate. Publisher discloses KTO sponsorship. |
| [Namdaemun noodle and dumpling stops](https://www.youtube.com/watch?v=aooIpwlyTJY) | Doobydobap | 남대문시장 · `kr-4fbcea9988d9c27c` | Original description gives the market alley and three Namdaemunsijang 4-gil addresses. Later city stops remain separate. |
| [Jeju five-day market vlog](https://www.youtube.com/watch?v=RxoFjb0-xKA) | Doobydobap | 제주시민속오일시장 · `kr-815c67e01b389c78` | Transcript identifies the market at 00:13, its 2nd/7th-day schedule at 00:23, and Jeju City at 00:49. Later brewery visit is separate. |
| [Seoul traditional-market tour](https://www.youtube.com/watch?v=BmEFZYOMCgI) | Mike Chen | 광장시장 · `kr-3847640c11652321` | Publisher's Locations section explicitly links Gwangjang Market in Seoul. No other market is guessed from the second itinerary link. |
| [2012 Gwangjang visit](https://www.youtube.com/watch?v=ueEHwyV_WZo) | Mark Wiens | 광장시장 · `kr-3847640c11652321` | Original title and first-person stall-visit description explicitly name the market. |
| [Day 5 Gwangjang visit](https://www.youtube.com/watch?v=1N2loINKkTA) | Mark Wiens | 광장시장 · `kr-3847640c11652321` | Publisher-written **6:28** market timestamp; `startSeconds: 388` and `startEvidence`. Other meals remain separate. |
| [Day 3 Namdaemun walk](https://www.youtube.com/watch?v=b38wnCBfbbU) | Mark Wiens | 남대문시장 · `kr-4fbcea9988d9c27c` | Publisher-written **5:31** market timestamp; `startSeconds: 331` and `startEvidence`. The video's BBQ dinner is not attributed to this market. |
| [Gwangjang shopping visit](https://www.youtube.com/watch?v=lKYXAUQuIG4) | Mark Wiens | 광장시장 · `kr-3847640c11652321` | Official second-channel description identifies shopping and buying a grill at Gwangjang. The stream and eel restaurant remain separate. |

## Existing-video overrides

Each override contains only `source`, `marketId` and `featuredVisit`. `featuredVisit.evidenceURL` is exactly the existing original `source` string. No existing post, title, market association, translation or language evidence is replaced.

| Existing original | Featured identity | Existing market |
| --- | --- | --- |
| [Doobydobap's traditional-market tour](https://www.youtube.com/watch?v=zPuLGkluoTY) | Doobydobap | 창동신창시장 · `kr-10879e8e5fbb8604` |
| [Mangwon food tour](https://www.youtube.com/watch?v=08nKl5wylj8) | Zermatt Neo | 망원시장 · `kr-1ce08e352957eaf6` |
| [Majang meat-market visit](https://www.youtube.com/watch?v=89zeh0nmUn0) | Korean Englishman | 마장축산물시장 · `kr-7ed1bdea5a8df47b` |
| [Mangwon street-food visit](https://www.youtube.com/watch?v=OPeuAL-hUDw) | Miss Mina | 망원시장 · `kr-1ce08e352957eaf6` |

Korean Englishman's creator team is the featured identity; this does not label the student guests celebrities. The third-party [Gordon Ramsay reference clip](https://www.youtube.com/watch?v=E9pWjqKjxR8) is excluded as instructed: discussing his visit does not establish that he visits in that clip.

## Validation result

All 12 new IDs are absent from the other existing catalogue JSON files. Every market ID resolves to `markets.json` or `market-extras.json`. JSON and decompressed gzip are byte-identical. Metadata assertions verify exact titles/authors, English source captions, embed permission and both publisher timestamps.

The actual current `national-data.js`, `media-locale.js` and `market-media.js` were loaded against the repository data in a Node VM. All **16** contributed videos passed the real English and featured predicates, all four overrides merged by the exact source URL, and the homepage selector returned **10 initial cards, all featured**, with remaining entries available to See More. This is a loader/selection check, not a browser layout or full streaming playback test.

The new footage spans 2012–2024. Historical prices, hours and stall availability are not represented as current facts.
