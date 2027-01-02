# Version diff: 2.8.0 → 6.8.1 (Android, base pack)

- old files: 36117, new files: 40664
- added: 23254, removed: 18707, changed (size/CRC): 17410, unchanged: 0

Content equality = zip CRC32 + size. 6.8.1 Base does not include 3D/MV/voice packs, so 'removed' includes files moved to other 6.8.1 packs.

| category | added | removed | changed | unchanged |
|---|---|---|---|---|
| live_pv | 637 | 9791 | 450 | 0 |
| sound | 780 | 4137 | 871 | 0 |
| character | 2446 | 0 | 3031 | 0 |
| live | 2414 | 195 | 2823 | 0 |
| music | 2574 | 14 | 2455 | 0 |
| bonds_honor | 2946 | 0 | 1221 | 0 |
| virtual_live | 310 | 2765 | 544 | 0 |
| honor | 1879 | 0 | 1016 | 0 |
| stamp | 1369 | 0 | 1233 | 0 |
| gacha | 1370 | 693 | 56 | 0 |
| scenario | 970 | 0 | 961 | 0 |
| mysekai | 1641 | 0 | 0 | 0 |
| home | 680 | 0 | 595 | 0 |
| event | 564 | 0 | 606 | 0 |
| movie | 559 | 363 | 0 | 0 |
| live2d | 435 | 0 | 431 | 0 |
| event_story | 390 | 0 | 386 | 0 |
| streaming_live | 0 | 649 | 5 | 0 |
| area_sd | 172 | 12 | 183 | 0 |
| player_frame | 312 | 0 | 0 | 0 |
| paid_virtual_live | 109 | 0 | 133 | 0 |
| loginbonus | 123 | 71 | 3 | 0 |
| score_maker | 126 | 0 | 0 | 0 |
| rank_live | 37 | 0 | 78 | 0 |
| honor_frame | 104 | 0 | 0 | 0 |
| model3d | 38 | 0 | 43 | 0 |
| thumbnail | 40 | 0 | 32 | 0 |
| tutorial | 13 | 0 | 48 | 0 |
| areaitem | 0 | 0 | 57 | 0 |
| story | 20 | 10 | 19 | 0 |
| area | 19 | 0 | 29 | 0 |
| stamp_mission | 38 | 0 | 2 | 0 |
| crystal_shop | 25 | 4 | 6 | 0 |
| actionset | 12 | 0 | 19 | 0 |
| custom_profile | 16 | 0 | 15 | 0 |
| title_screen | 20 | 0 | 8 | 0 |
| unit_story | 10 | 0 | 10 | 0 |
| lottery_game | 9 | 0 | 6 | 0 |
| effect_asset | 5 | 2 | 6 | 0 |
| area_image | 12 | 0 | 0 | 0 |
| worldmap | 5 | 0 | 6 | 0 |
| shader | 0 | 0 | 7 | 0 |
| campaign | 4 | 0 | 2 | 0 |
| ui | 5 | 0 | 0 | 0 |
| (root) | 3 | 0 | 2 | 0 |
| character_icon | 5 | 0 | 0 | 0 |
| multi_room | 0 | 0 | 4 | 0 |
| rank_match | 0 | 0 | 3 | 0 |
| music_collabo | 2 | 0 | 0 | 0 |
| mission | 1 | 0 | 1 | 0 |
| exchange | 2 | 0 | 0 | 0 |
| character_archive | 1 | 0 | 1 | 0 |
| font | 1 | 0 | 0 | 0 |
| serial_code | 1 | 0 | 0 | 0 |
| livetalk | 0 | 1 | 0 | 0 |
| comic | 0 | 0 | 1 | 0 |
| unit | 0 | 0 | 1 | 0 |
| virtual_live_booth_shop | 0 | 0 | 1 | 0 |

## 驗證註記
- 0 個 CRC 相同並非錯誤：UnityFS 容器版本 2.8.0=7、6.8.1=8（引擎升級後全部重新打包）。
- 例：stamp/stamp0001 兩版皆為 296x256 ASTC(format 50)，但解碼後像素 SHA-256 不同（0bcaf6c1… vs 91c3616d…），表示紋理重新壓縮。
- 因此「changed」主要反映重新打包，不代表內容修改；需改用物件名稱/類型層級的語意比對。
