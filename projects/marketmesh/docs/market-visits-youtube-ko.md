# Korean YouTube market visits — evidence audit

Checked: 2026-10-28 (Asia/Seoul). 20 new featured posts / 15 canonical markets / 15 named people.

Only the requested JSON, deterministic gzip, and this evidence note were written in the repository. UI, loaders and shared tests belong to the main agent.

## Source selection

- Read existing market records and existing video IDs before selection; reject duplicate video IDs and unresolved market mappings.
- Search discovery used public YouTube search pages and web search. Final title, author, channel ID, publication time, playability and caption-track metadata came from each original public watch page.
- Every selected official YouTube oEmbed response returned type video and matched the watch-page original author.
- Every selected watch page returned playabilityStatus.status=OK and playableInEmbed=true. Watch-page footage was visually inspected without login. Standalone /embed navigation returned a player-configuration error, so the pack does not claim that site iframe playback was end-to-end tested.
- Language is on-screen: actual Korean captions/graphics were read in the playing video, separately from titles, descriptions or channel names. Public caption URLs returned empty bodies, so no transcript claim is made. Timestamp observations are samples, not a complete video transcription.
- Featured people are attributed from original titles or descriptions, including creator hashtags. Tzuyang is attributed to her own original channel plus self-naming description, per the user clarification. No person was identified by face.
- Editorial selection reflects the requested recognizable visitors and geographical variety. No view/like counts, popularity scores or endorsement claims were added.
- Titles are verbatim Korean watch-page videoDetails.title; English localization in the browser/oEmbed may differ. Upload dates use publishDate converted to Asia/Seoul.

## Accepted sources

| Video | Canonical market | People | Korean video text sample |
|---|---|---|---|
| [88bZ-7BkKWo](https://www.youtube.com/watch?v=88bZ-7BkKWo) | 남대문시장 (kr-4fbcea9988d9c27c) | 유재석, 김석훈, 이이경 | 00:33 — 석훈아 미안한데 이것 좀 |
| [2n2pcobA6DI](https://www.youtube.com/watch?v=2n2pcobA6DI) | 석곡전통시장 (kr-0330e4db4460ef82) | 백종원 | 02:32 — 재래시장만이 가질 수 있는 독특한 감성 |
| [6T7fWf5EA0s](https://www.youtube.com/watch?v=6T7fWf5EA0s) | 경동시장 (kr-af6138e980db1c11) | 성시경 | 00:32 — 너무 좋아x2 |
| [IUfQCYRP6b0](https://www.youtube.com/watch?v=IUfQCYRP6b0) | 육거리종합시장 (kr-edfc0705b867538d) | 쯔양 | 01:30 — 제가 잠깐 나왔습니다 |
| [eU0b0BgrfsE](https://www.youtube.com/watch?v=eU0b0BgrfsE) | 광장시장 (kr-3847640c11652321) | 풍자 | 00:30 — 생각 못했는데 감사합니다 |
| [AmglRFeyyTE](https://www.youtube.com/watch?v=AmglRFeyyTE) | 인왕시장 (kr-063301c6f671b50e) | 김대호 | 00:30 — 가파른 계단에서 전력 질주 |
| [kXoJ1WQ3Zzw](https://www.youtube.com/watch?v=kXoJ1WQ3Zzw) | 목포종합수산시장 (kr-9af0cdffe6692993) | 전현무, 박나래, 이장우 | 00:30 — 소갈비·비빔국수 |
| [2K1vdTeHZRw](https://www.youtube.com/watch?v=2K1vdTeHZRw) | 망원시장 (kr-1ce08e352957eaf6) | 홍석천, 이원일 | 00:32 — 그렇게 하는 거잖아요 |
| [8BrSRaK71Zo](https://www.youtube.com/watch?v=8BrSRaK71Zo) | 광장시장 (kr-3847640c11652321) | 히밥 | 00:37 — 매니저님이 무슨 |
| [D8vj6tzb4tM](https://www.youtube.com/watch?v=D8vj6tzb4tM) | 망원시장 (kr-1ce08e352957eaf6) | 영탁 | around 00:30 — 만 원에 가방 득템 |
| [sFx-bv_2lD4](https://www.youtube.com/watch?v=sFx-bv_2lD4) | 경동시장 (kr-af6138e980db1c11) | 이장우 | 05:00 — 얼갈이배추와 국수만으로 담백하게 끓여낸 손국시 |
| [HzzE6BxCuFQ](https://www.youtube.com/watch?v=HzzE6BxCuFQ) | 부천자유시장 (kr-76497350320a4966) | 홍석천, 이원일 | 01:02 — 청과물 시장으로 시작했다가 |
| [xGzUPV1lqNw](https://www.youtube.com/watch?v=xGzUPV1lqNw) | 남대문시장 (kr-4fbcea9988d9c27c) | 풍자 | around 00:30 — 제대로 황금 연휴였던 이번 추석 |
| [UhlyCAVklLE](https://www.youtube.com/watch?v=UhlyCAVklLE) | 경동시장 (kr-af6138e980db1c11) | 성시경 | 01:02 — 곱창 |
| [Jg6ynS-a4Ao](https://www.youtube.com/watch?v=Jg6ynS-a4Ao) | 영천시장 (kr-ef87142191886310) | 홍석천, 이원일 | 00:30 — 댓글에 여기 쌀국수집 안 갔다고 |
| [IgQrNVrsQU4](https://www.youtube.com/watch?v=IgQrNVrsQU4) | 광명전통시장 (kr-0c17d4e326cf7fb9) | 홍석천, 이원일 | 00:32 — 칼국수는 얼마야? |
| [FilYu5YL2KY](https://www.youtube.com/watch?v=FilYu5YL2KY) | 아현시장 (kr-52700c5e53ec647e) | 홍석천, 이원일 | 00:31 — 진정한 숨은 맛집이다 |
| [RmgvYhW9PNI](https://www.youtube.com/watch?v=RmgvYhW9PNI) | 통인시장 (kr-c3650ab71633b636) | 홍석천, 이원일 | 02:02 — 벌써 다 먹고 디저트로 가는 거예요? |
| [6e2qb_9w4TE](https://www.youtube.com/watch?v=6e2qb_9w4TE) | 공릉동도깨비시장 (kr-9a24bfb3ce7c8966) | 홍석천, 이원일 | 00:32 — 저희 매니저가 |
| [B3FqooRZZMc](https://www.youtube.com/watch?v=B3FqooRZZMc) | 금남시장 (kr-9d7d1f40d7d2c892) | 홍석천, 이원일 | 00:32 — 이름이 형이랑 안 어울리게 |

## Concrete exclusions

- fFSyYTu6y70 (Tzuyang, Namdaemun), GxqXHXb91O4 (Uijeongbu Jeil), DNGGl1-jFcU (Sinpo), GQ3IRf4L3b0 (Gijang), and blaOigAWkAc (Halmyungsoo, Namdaemun): public watch-page metadata reported playableInEmbed=false. Not added as playable cards.
- QakFqXFK2Xs (Sindang Jungang): 서울중앙시장 and 신중앙시장 are distinct canonical records at the same address; do not arbitrarily choose one.
- YnbLQLQBMVY (Yesan): 예산시장 and 예산상설시장 are separate canonical records; the examined metadata does not resolve the exact one.
- 8X-uk7WO83k (Myeonmok): 면목시장 and 면목골목시장 are separate records; the shop address requires finer verification.
- inq2G9jzdQY and jhAV4lWMlm8: titles say Gyeongdong, but described shops lie around the adjacent Cheongnyangni market records; excluded instead of treating the wider neighborhood as one canonical market.
- rlNH0GUBkbM (Inhyeon) and 3LSQH7ULyaE (Heukseok): no matching market record found in markets.json plus market-extras.json.
- 5tV8wKaUxSA (Gwangju Yangdong): several Yangdong subdivisions are separately represented, and the broad multi-stop tour was not assigned to one subdivision.
- Compilations spanning multiple markets were not reused as one-market posts.

## Artifact checks

The JSON/gzip are UTF-8 with gzip mtime=0 and an empty embedded filename. File-level validation checks canonical IDs, uniqueness against all other media-pack video IDs, bilingual summaries, source/evidence URL equality, supported Korean language basis, original metadata/oEmbed matches, publication dates and deterministic gzip round-trip.
