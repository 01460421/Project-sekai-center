# Master data schema: assets/masterdata_681

tables: 419

| table | rows | id unique | fields |
|---|---|---|---|
| costume3dModelAvailablePatterns | 298316 | True | id, headCostume3dId, hairCostume3dId, unit, isDefault |
| costume3dModels | 151564 | True | id, costume3dId, unit, headCostume3dAssetbundleType, thumbnailAssetbundleName, assetbundleName, colorAssetbundleName, part |
| costume3ds | 124154 | True | id, seq, costume3dGroupId, costume3dType, name, partType, colorId, colorName, characterId, costume3dRarity, howToObtain, assetbundleName, designer, archiveDispl |
| costume3dModelDefaultHairs | 76229 | True | id, headCostume3dId, hairCostume3dId, unit |
| costume3dShopItems | 45152 | True | id, seq, groupId, name, bodyCostume3dId, releaseConditionId, costs, startAt, headCostume3dId |
| bondsRewards | 42097 | True | id, bondsGroupId, rank, seq, bondsRewardType, resourceBoxId, description |
| resourceBoxes | 37851 | False | resourceBoxPurpose, id, resourceBoxType, description, details, name, assetbundleName |
| costume3dModelNotAvailablePatterns | 29680 | True | id, headCostume3dId, hairCostume3dId, unit |
| ingameCutinCharacters | 16046 | True | id, ingameCutinCharacterType, priority, gameCharacterUnitId1, gameCharacterUnitId2, assetbundleName1, assetbundleName2, isLotteryTarget, firstCharacterArchiveVo |
| ngWords | 15751 | True | id, word |
| liveMissions | 15578 | True | id, liveMissionPeriodId, liveMissionType, requirement, rewards |
| characterArchiveVoices | 13049 | True | id, groupId, gameCharacterId, characterArchiveVoiceType, displayPhrase, characterArchiveVoiceTagId, assetName, displayStartAt, unit, displayPhrase2, externalId, |
| characterMissions | 11362 | True | id, seq, characterId, characterMissionType, requirement, sentence |
| episodeCharacters | 10118 | True | id, seq, character2dId, storyType, episodeId |
| honors | 8693 | True | id, seq, groupId, honorRarity, name, assetbundleName, levels, honorTypeId, honorMissionType |
| releaseConditions | 8044 | True | id, sentence, releaseConditionType, releaseConditionTypeLevel, releaseConditionTypeId, releaseConditionTypeQuantity, releaseConditionTypeId2 |
| mysekaiCharacterTalkTweets | 7478 | True | id, motionName, expressionEyeName, expressionMouthName, text, emoticonName |
| mysekaiCharacterTalkPreActions | 7285 | True | id, mysekaiCharacterTalkId, mysekaiCharacterTalkTweetId, mysekaiCharacterTalkFixtureTimelineGroupId, mysekaiCharacterTalkFixtureTogetherCommunicationId |
| mysekaiCharacterTalks | 7285 | True | id, mysekaiGameCharacterUnitGroupId, mysekaiCharacterTalkConditionGroupId, mysekaiSiteGroupId, mysekaiCharacterTalkTermId, characterArchiveMysekaiCharacterTalkG |
| systemLive2ds | 7132 | True | id, characterId, unit, serif, assetbundleName, voice, motion, expression, publishedAt, closedAt, weight, specialSeasonId |
| characterArchiveMysekaiCharacterTalkGroups | 6738 | True | id, seq, archiveDisplayType |
| mysekaiCharacterTalkFixtureCommonMysekaiFixtureGroups | 5743 | True | id, groupId, mysekaiFixtureId |
| characterRanks | 4550 | True | id, characterId, characterRank, power1BonusRate, power2BonusRate, power3BonusRate, rewardResourceBoxIds, characterRankAchieveResources |
| mysekaiBlueprintMysekaiMaterialCosts | 4335 | True | id, mysekaiBlueprintId, mysekaiMaterialId, seq, quantity |
| topics | 3921 | True | id, topicType, topicTypeId, releaseConditionId |
| challengeLiveStages | 3900 | True | id, characterId, rank, name, nextStageChallengePoint, completeStageResourceBoxId, completeStageCharacterExp |
| musicDifficulties | 3737 | True | id, musicId, musicDifficulty, playLevel, totalNoteCount, releaseConditionId |
| eventDeckBonuses | 3549 | True | id, eventId, gameCharacterUnitId, cardAttr, bonusRate |
| wordings | 3541 | False | wordingKey, value |
| mysekaiGameCharacterUnitGroups | 3247 | True | id, gameCharacterUnitId1, gameCharacterUnitId2, gameCharacterUnitId3, gameCharacterUnitId4, gameCharacterUnitId5 |
| challengeLiveHighScoreRewards | 3146 | True | id, characterId, highScore, resourceBoxId |
| materialExchanges | 3118 | True | id, materialExchangeSummaryId, seq, isDisplayQuantity, resourceBoxId, refreshCycle, costs, materialExchangeRelationParents, exchangeLimit, startAt, displayName, |
| actionSets | 2883 | True | id, areaId, isNextGrade, scriptId, characterIds, archiveDisplayType, archivePublishedAt, isExtraLottery, releaseConditionId, scenarioId, actionSetType, specialS |
| cardEpisodes | 2778 | True | id, seq, cardId, title, scenarioId, assetbundleName, releaseConditionId, power1BonusFixed, power2BonusFixed, power3BonusFixed, rewardResourceBoxIds, costs, card |
| cheerfulCarnivalPartyNames | 2765 | True | id, partyName, gameCharacterUnitId1, gameCharacterUnitId2, gameCharacterUnitId3, gameCharacterUnitId4, gameCharacterUnitId5 |
| costume3dModelOptionals | 2607 | True | id, costume3dModelId, part, assetbundleName |
| shopItems | 2542 | True | id, shopId, seq, releaseConditionId, resourceBoxId, costs, startAt |
| character3ds | 2472 | True | id, characterType, characterId, unit, name, headCostume3dId, hairCostume3dId, bodyCostume3dId |
| masterLessonRewards | 2398 | True | id, cardId, masterRank, seq, resourceBoxId, cardRarity |
| cardCostume3ds | 2354 | False | cardId, costume3dId, isInitialObtainHair |
| musicVocals | 1797 | True | id, musicId, musicVocalType, seq, releaseConditionId, caption, characters, assetbundleName, archivePublishedAt, specialSeasonId, archiveDisplayType |
| musicTags | 1691 | True | id, musicId, musicTag, seq |
| mysekaiFixtureTags | 1687 | True | id, name, pronunciation, mysekaiFixtureTagType, externalId |
| mysekaiCharacterTalkNoTalkMysekaiFixtureActions | 1589 | True | id, gameCharacterUnitId, mysekaiFixtureId, mysekaiCharacterTalkFixtureTimelineGroupId |
| mysekaiFixtures | 1558 | True | id, mysekaiFixtureType, name, pronunciation, flavorText, seq, gridSize, mysekaiFixtureMainGenreId, mysekaiFixtureSubGenreId, mysekaiFixtureHandleType, mysekaiSe |
| mysekaiBlueprints | 1516 | True | id, mysekaiCraftType, craftTargetId, isEnableSketch, isObtainedByConvert, craftCountLimit, isAvailableWithoutPossession |
| cards | 1452 | True | id, seq, characterId, cardRarityType, specialTrainingPower1BonusFixed, specialTrainingPower2BonusFixed, specialTrainingPower3BonusFixed, attr, supportUnit, skil |
| worldBloomChapterRankingRewardRanges | 1404 | True | id, eventId, gameCharacterId, fromRank, toRank, isToRankBorder, resourceBoxId |
| bondsHonorWords | 1370 | True | id, seq, bondsGroupId, assetbundleName, name, description |
| levels | 1300 | True | id, levelType, level, totalExp |
| characterMissionV2ParameterGroups | 1247 | False | id, seq, requirement, exp, quantity |
| birthdayPartyDeliveryTotalRewards | 1196 | True | id, birthdayPartyId, requirement, resourceBoxId |
| stamps | 1152 | True | id, stampType, seq, name, assetbundleName, balloonAssetbundleName, characterId1, gameCharacterUnitId, archivePublishedAt, description, archiveDisplayType, chara |
| eventCards | 1141 | True | id, cardId, eventId, bonusRate, leaderBonusRate, isDisplayCardStory |
| customProfileCollectionResources | 1135 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName, customProfileResourceCollectionType, groupId |
| eventMissions | 1104 | True | id, eventId, seq, eventMissionType, eventMissionCategory, requirement1, sentence, rewards, requirement2, eventMissionSelectableRewardGroupId |
| areaItemLevels | 1100 | False | areaItemId, level, targetUnit, targetCardAttr, targetGameCharacterId, power1BonusRate, power1AllMatchBonusRate, power2BonusRate, power2AllMatchBonusRate, power3 |
| mysekaiCharacterTalkConditionGroups | 1043 | True | id, groupId, mysekaiCharacterTalkConditionId |
| mysekaiCharacterTalkConditions | 1035 | True | id, mysekaiCharacterTalkConditionType, mysekaiCharacterTalkConditionTypeValue |
| customProfileCollectionResourceUnits | 1022 | True | id, customProfileCollectionResourceId, unit |
| gachas | 1011 | True | id, gachaType, name, seq, assetbundleName, gachaCardRarityRateGroupId, startAt, endAt, isShowPeriod, gachaCeilItemId, wishSelectCount, wishFixedSelectCount, wis |
| mysekaiGateMaterialGroups | 1000 | True | id, groupId, mysekaiMaterialId, quantity |
| bondsHonors | 975 | True | id, seq, bondsGroupId, gameCharacterUnitId1, gameCharacterUnitId2, honorRarity, name, pronunciation, description, levels, configurableUnitVirtualSinger |
| honorMissions | 925 | True | id, seq, honorMissionType, requirement, sentence, rewards |
| mysekaiMusicRecords | 912 | True | id, mysekaiMusicTrackType, externalId |
| playerRankRewards | 901 | True | id, playerRank, seq, resourceBoxId |
| bonds | 890 | True | id, groupId, characterId1, characterId2 |
| musicVideoCharacters | 872 | True | id, musicId, defaultMusicType, gameCharacterUnitId, dancePriority, seq |
| musicCategories | 868 | True | id, musicId, musicCategoryName, musicAssetVariantId, publishedAt |
| musics | 721 | True | id, seq, releaseConditionId, title, pronunciation, creatorArtistId, lyricist, composer, arranger, dancerCount, selfDancerPosition, assetbundleName, liveTalkBack |
| billingShopItems | 672 | True | id, seq, billingShopItemType, billingProductGroupId, name, description, billableLimitType, billableLimitResetIntervalType, assetbundleName, resourceBoxId, billa |
| honorGroups | 661 | True | id, name, pronunciation, honorType, backgroundAssetbundleName, frameName |
| mysekaiCharacterTalkTweetWithoutRelatedTalks | 660 | True | id, gameCharacterUnitId, mysekaiCharacterTalkTweetId |
| liveClearVoices | 634 | True | id, gameCharacterUnitId, isNextGrade, liveClearVoiceType, voiceFileName |
| character2ds | 579 | True | id, characterType, isNextGrade, characterId, unit, isEnabledFlipDisplay, assetName, characterIconAssetbundleName |
| billingShopItemExchangeCosts | 577 | True | id, billingShopItemId, resourceType, resourceId, quantity |
| characterMissionV2s | 572 | True | id, characterMissionType, characterId, parameterGroupId, sentence, progressSentence, isAchievementMission |
| costume2ds | 542 | True | id, costume2dGroupId, character2dId, fromMmddhh, toMmddhh, live2dAssetbundleName, spineAssetbundleName |
| mysekaiCharacterTalkSomeCharacterTalks | 539 | True | id, mysekaiCharacterTalkId, mainGameCharacterUnitId |
| gachaCeilExchangeSummaries | 514 | True | id, seq, gachaId, assetbundleName, startAt, endAt, gachaCeilExchanges, gachaCeilItemId |
| musicOriginals | 499 | True | id, musicId, videoLink |
| virtualLives | 492 | True | id, virtualLiveType, virtualLivePlatform, seq, name, assetbundleName, screenMvMusicVocalId, startAt, endAt, rankingAnnounceAt, virtualLiveSetlists, virtualLiveB |
| gachaCeilItems | 490 | True | id, gachaId, name, assetbundleName, convertStartAt, convertResourceBoxId |
| eventStoryUnits | 456 | True | id, seq, eventStoryId, unit, eventStoryUnitRelation |
| mysekaiLiveMissionRewardMysekaiFixtures | 416 | True | id, groupId, mysekaiFixtureId |
| appeals | 378 | True | id, seq, appealTargetType, appealType, startAt, endAt, appealReadConditionType, text |
| mysekaiCharacterTalkFixtureTimelines | 350 | True | id, groupId, mysekaiCharacterTalkActionPointId, assetbundleName |
| musicArtists | 334 | True | id, name, pronunciation |
| virtualShops | 322 | True | id, seq, name, virtualShopItems, virtualShopType, virtualShopDisplayType, virtualLiveId |
| cheerfulCarnivalResultRewards | 320 | True | id, eventId, cheerfulCarnivalTeamPointTermType, cheerfulCarnivalResultType, resourceBoxId |
| eventHonorBonuses | 312 | True | id, eventId, honorId, leaderGameCharacterId, bonusRate |
| eventItems | 296 | True | id, eventId, name, flavorText, assetbundleName, gameCharacterId |
| mysekaiNormalMissionRewards | 292 | True | id, mysekaiNormalMissionId, seq, mysekaiNormalMissionRewardType, externalId |
| configs | 291 | False | configKey, value |
| materials | 281 | True | id, seq, name, flavorText, canUse, materialType, flavorText2, changeFlavorTextAt |
| playLevelScores | 280 | False | liveType, playLevel, s, a, b, c |
| loginBonusLive2ds | 261 | True | id, characterId, unit, serif, assetbundleName, voice, motion, expression, publishedAt, closedAt, weight |
| billingProducts | 251 | True | id, groupId, platform, productId, price, unitPrice |
| mysekaiCharacterTalkFixtureCommonTweetGroups | 240 | True | id, groupId, mysekaiCharacterTalkTweetId |
| paidVirtualLiveShopItems | 240 | True | id, seq, paidVirtualLiveShopItemGroupId, name, resourceBoxId, paidVirtualLiveShopItemPurchaseType, paidVirtualLiveShopCosts, assetbundleName, description |
| paidVirtualLives | 238 | True | id, virtualLiveId, virtualLivePart, paidVirtualLiveType, units, iconAssetbundleName, backgroundAssetbundleName, isTheater |
| mysekaiSiteHarvestUnavailableSpots | 232 | True | id, mysekaiSiteId, seq, startX, startZ, width, height |
| mysekaiTutorialMysekaiCharacterTalkFixtureUniques | 231 | True | id, mysekaiCharacterTalkId |
| cheerfulCarnivalCharacterPartyNames | 230 | True | id, characterPartyName, gameCharacterUnitId |
| bondsLive2ds | 224 | True | id, characterId, unit, assetbundleName, motion, expression, weight, defaultFlg |
| limitedLoginBonuses | 224 | True | id, seq, name, startAt, endAt, assetbundleName, closeAt, limitedLoginBonusDetails, additionalAssetbundleName |
| mysekaiNormalMissions | 219 | True | id, mysekaiNormalMissionSheetId, seq, sentence, mysekaiNormalMissionType, mysekaiNormalMissionCategory, requirement1, conditionValue1, conditionValue2, requirem |
| eventExchangeSummaries | 218 | True | id, eventId, assetbundleName, startAt, endAt, eventExchanges |
| events | 218 | True | id, eventType, name, assetbundleName, bgmAssetbundleName, eventOnlyComponentDisplayStartAt, startAt, aggregateAt, rankingAnnounceAt, distributionStartAt, eventO |
| clientConfigs | 217 | True | id, value, type |
| eventStories | 216 | True | id, eventId, outline, bannerGameCharacterUnitId, assetbundleName, eventStoryEpisodes |
| virtualItems | 214 | True | id, virtualItemCategory, seq, priority, name, assetbundleName, costVirtualCoin, costJewel, effectAssetbundleName, effectExpressionType, unit, gameCharacterUnitI |
| omikujis | 210 | True | id, omikujiGroupId, unit, fortuneType, summary, title1, description1, title2, description2, title3, description3, unitAssetbundleName, fortuneAssetbundleName, o |
| mysekaiCharacterTalkActionPoints | 204 | True | id, gameCharacterUnitId1ActionPoint, gameCharacterUnitId2ActionPoint, gameCharacterUnitId3ActionPoint, gameCharacterUnitId4ActionPoint |
| musicSoundTracks | 203 | True | id, seq, title, pronunciation, musicSoundTrackCategoryId, assetbundleName, assetbundleFileName |
| mysekaiGateLevels | 200 | True | id, mysekaiGateId, level, mysekaiGateMaterialGroupId, mysekaiGateCharacterVisitCountRateId, powerBonusRate |
| storyMissions | 200 | True | id, requirement, resourceBoxId |
| mysekaiCharacterTalkTweetGreetings | 180 | True | id, mysekaiCharacterTalkTweetWithoutRelatedTalkId, mysekaiCharacterTalkTweetGreetingConditionId |
| mysekaiFixturePlayerTimelines | 170 | True | id, mysekaiFixtureId, actionPoint, assetbundleName |
| bondsRankUpLive2ds | 166 | True | id, characterId, unit, assetbundleName, motion, expression, weight, defaultFlg |
| mysekaiFixtureTabViews | 163 | True | id, mysekaiFixtureTabViewType, mysekaiFixtureMainGenreId, seq, mysekaiFixtureSubGenreId |
| mysekaiLiveMissionRewardGameCharacters | 156 | True | id, groupId, gameCharacterId, name, mysekaiLiveMissionRewardMysekaiFixtureGroupId |
| worldBloomSupportDeckUnitEventLimitedBonuses | 156 | True | id, eventId, gameCharacterId, cardId, bonusRate |
| avatarCostumes | 151 | True | id, seq, name, assetbundleName |
| mysekaiCharacterTalkTweetAfterEditHousingLayouts | 150 | True | id, mysekaiCharacterTalkTweetWithoutRelatedTalkId |
| gachaTabs | 149 | True | id, childGachaIds, seq, assetbundleName |
| gachaBonusItemReceivableRewards | 146 | True | id, groupId, gachaBonusBorderPoint, gachaBonusRewardType, resourceBoxId, cardSupplyGroupId, description, assetbundleName |
| giftGachaExchanges | 145 | True | id, gachaId, seq, resourceBoxId |
| virtualBoothShops | 143 | True | id, virtualLiveId, virtualBoothShopType, targetId |
| mobCharacters | 140 | True | id, seq, name, gender |
| eventMusics | 137 | False | eventId, musicId, seq, releaseConditionId |
| tips | 131 | True | id, title, description, fromUserRank, toUserRank, assetbundleName |
| birthdayPartyDeliveryPointBonuses | 130 | True | id, birthdayPartyId, cardId, rate |
| birthdayPartyMysekaiFixtures | 130 | True | id, birthdayPartyId, seq, mysekaiFixtureId |
| mysekaiBlueprintTerms | 130 | True | id, mysekaiBlueprintId, startAt, endAt |
| mysekaiFixtureDisassembleResources | 130 | True | id, mysekaiFixtureId, resourceBoxId |
| worldBloomCostume2ds | 130 | True | id, eventId, gameCharacterId, costume2dId |
| episodeBackgroundMusics | 128 | True | id, storyType, episodeId, backgroundMusicId |
| customMusicScoreOfficialCreators | 126 | True | id, scoreId, customMusicScoreOfficialCreatorProfileId, musicId, musicDifficultyType, playLevel, title, description, tagId1, tagId2, tagId3, isDerivativeAllowed, |
| penlightUnits | 122 | True | id, penlightId, unit |
| gachaFreebieGroups | 119 | True | id, groupId, seq, resourceBoxId, rarity, weight |
| penlights | 119 | True | id, seq, name, pronunciation, defaultPenlightColorId, assetbundleName |
| avatarCoordinates | 115 | True | id, seq, name, assetbundleName, skinColorCode, costumeAssetbundleName, accessoryPart, accessoryAssetbundleName |
| avatarAccessories | 111 | True | id, seq, name, part, assetbundleName |
| customProfileMaterialResources | 106 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| challengeLiveDecks | 104 | True | id, characterId, releaseConditionId, cardLimit |
| mysekaiTutorialTalks | 104 | True | id, assetbundleName, lua, mysekaiCharacterTalkTweetId |
| userInformations | 104 | True | id, seq, displayOrder, informationType, informationTag, browseType, platform, title, path, startAt, bannerAssetbundleName, endAt |
| liveTalks | 98 | True | id, liveTalkType, scenarioId, characterId1, characterId2 |
| mysekaiRecycleResources | 97 | True | id, resourceType, resourceId, resourceBoxId |
| mysekaiCutScenes | 96 | True | id, timelineAssetbundleName, mysekaiCutSceneConditionType, externalId |
| mysekaiSystemFixtures | 93 | True | id, mysekaiFixtureId, mysekaiSystemFixtureType, externalId |
| mysekaiCharacterTalkTweetHousingRoomSiteEntries | 90 | True | id, mysekaiCharacterTalkTweetWithoutRelatedTalkId |
| mysekaiPhotoGameCharacterUnitCalls | 90 | True | id, gameCharacterUnitId, seq, motionName, expressionEyeName, expressionMouthName |
| mysekaiMaterials | 89 | True | id, seq, mysekaiMaterialType, name, pronunciation, description, mysekaiMaterialRarityType, iconAssetbundleName, modelAssetbundleName, mysekaiSiteIds, mysekaiPhe |
| subGameCharacters | 83 | True | id, seq, name |
| customProfileGachas | 82 | True | id, name, startAt, endAt, assetbundleName, description, notice, customProfileGachaCategory, customProfileGachaBehaviors, customProfileGachaDetails |
| skillPracticeTickets | 82 | True | id, name, exp, flavorText, characterId |
| backgroundMusics | 81 | True | id, title |
| practiceTickets | 81 | True | id, name, exp, flavorText, characterId |
| cheerfulCarnivalTeams | 80 | True | id, eventId, seq, teamName, assetbundleName |
| specialSeasonAreas | 80 | True | id, specialSeasonId, areaId, assetbundleName, fileName, specialSeasonAreaUseType |
| worldBlooms | 80 | True | id, eventId, gameCharacterId, worldBloomChapterType, chapterNo, chapterStartAt, aggregateAt, chapterEndAt, isSupplemental |
| birthdayPartyScenarios | 78 | True | id, birthdayPartyId, seq, lua |
| mysekaiFixtureGameCharacterGroupPerformanceBonuses | 78 | True | id, mysekaiFixtureGameCharacterGroupId, bonusRate |
| mysekaiFixtureGameCharacterGroups | 78 | True | id, groupId, gameCharacterId |
| gachaExtras | 77 | True | id, resourceBoxId, gachaExtraResourceDisplayType |
| cheerfulCarnivalRewards | 76 | True | id, eventId, cheerfulCarnivalTeamId, resourceBoxId |
| customMusicScoreOfficialCreatorProfiles | 76 | True | id, name |
| liveMissionPasses | 74 | True | id, liveMissionPeriodId, costumeName, character3dId1, character3dId2, maleAssetbundleName, femaleAssetbundleName |
| customProfileMemberStandingPictureResources | 72 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName, characterId |
| liveMissionPeriods | 72 | True | id, startAt, endAt, sentence |
| ruleSlides | 72 | True | id, ruleSlideType, assetbundleName |
| subGameCharacterPenlightColors | 71 | True | id, groupId, penlightColorDisplayPositionType, penlightColorDisplayPositionTypeId, seq, uiColorCode, penlightColorCode, assetbundleName, character2dId |
| mysekaiTutorialUseResources | 70 | True | id, resourceType, resourceId, possessionLimit |
| billingShopItemGroups | 68 | True | id, name, assetbundleName, seq, billingShopItemType, billingShopItemIds, mysekaiLiveMissionRewardGameCharacterGroupId |
| specialStories | 68 | True | id, seq, title, assetbundleName, startAt, endAt, episodes |
| cardSkillCosts | 66 | True | id, materialId, exp, characterId, unit |
| characterCostumes | 66 | True | id, characterId, costumeId, sdAssetbundleName, live2dAssetbundleName |
| mysekaiSiteHarvestFixtures | 66 | True | id, mysekaiSiteHarvestFixtureType, hp, lastAttackStamina, mysekaiSiteHarvestFixtureRarityType, assetbundleName |
| materialExchangeSummaries | 63 | True | id, seq, exchangeCategory, materialExchangeType, name, assetbundleName, startAt, materialExchanges, materialExchangeDisplayResourceGroups, endAt, notificationRe |
| mysekaiSiteLayouts | 62 | True | id, mysekaiSiteLevelId, mysekaiLayoutType, width, height, depth |
| mysekaiNormalMissionSheets | 61 | True | id, seq, name |
| honorMissionTypeOrders | 60 | True | id, honorMissionType, seq |
| mysekaiCharacterTalkFixtureCommons | 60 | True | id, gameCharacterUnitId, mysekaiCharacterTalkFixtureCommonType, mysekaiCharacterTalkFixtureCommonMysekaiFixtureGroupId, mysekaiCharacterTalkFixtureCommonTweetGr |
| mysekaiCustomFixtures | 57 | True | id, mysekaiFixtureId, mysekaiCustomFixtureType, mysekaiCustomFixtureOrnamentType, customProfileResourceCollectionType, width, height, depth, baseAssetBundleName |
| gameCharacterUnits | 56 | True | id, gameCharacterId, unit, colorCode, skinColorCode, skinShadowColorCode1, skinShadowColorCode2 |
| areaItems | 55 | True | id, areaId, name, flavorText, spawnPoint, assetbundleName |
| characterMissionV2AreaItems | 55 | True | id, characterMissionType, areaItemId, characterId, unit |
| mysekaiConvertItems | 54 | True | id, mysekaiConvertItemTabId, consumeResourceBoxId, mysekaiConvertItemObtainType, externalId, requiredConvertFixtureLevel, convertMinutes, refreshCycle, onceConv |
| playerFrames | 54 | True | id, seq, playerFrameGroupId, description, gameCharacterId, partsCount |
| musicAssetVariants | 53 | True | id, musicVocalId, seq, musicAssetType, assetbundleName |
| another3dmvCutIns | 52 | True | id, cardId, musicId, cutInNo |
| virtualLiveCheerMessages | 50 | True | id, virtualLiveType, resourceType, fromCost, toCost, assetbundleName, messageLengthLimit, displaySec, messageSize, colorCode, virtualLiveCheerMessageDisplayLimi |
| customProfileStoryBackgroundResources | 46 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| musicDanceMembers | 45 | True | id, musicId, defaultMusicType, characterId1, unit1, characterId2, unit2, characterId3, unit3, characterId4, unit4, characterId5, unit5 |
| avatarMotions | 44 | True | id, seq, name, syncMusicFlg, repeatCount, assetbundleName |
| outsideCharacters | 43 | True | id, seq, name |
| customProfileUserInterfaceIconResources | 42 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| cheerfulCarnivalSummaries | 40 | True | id, eventId, theme, midtermAnnounce1At, midtermAnnounce2At, assetbundleName |
| ingamePlayLevels | 40 | False | playLevel, scoreCoefficient |
| mysekaiGateCharacterVisitCountRates | 40 | True | id, characterCount1SpawnRate, characterCount2SpawnRate, characterCount3SpawnRate, characterCount4SpawnRate, characterCount5SpawnRate |
| beginnerLoginBonuses | 39 | True | id, day, resourceBoxId, loginBonusId |
| actionSetLotteryConditions | 38 | True | id, actionSetId, releaseConditionLogicalExpressionId, releaseConditionLogicalExpressionFlag |
| areaSpiritWorldTrees | 38 | True | id, areaId, seq, worldTreeType, displayAssetbundleName, releaseConditionId1, releaseConditionId2, areaSpiritWorldTreeReactionLotteries |
| mysekaiFixtureOnlyDisassembleMaterials | 38 | True | id, mysekaiFixtureId, mysekaiMaterialId, seq, quantity |
| gachaTickets | 37 | True | id, name, assetbundleName, gachaDisplayType |
| mysekaiFixtureSubGenres | 36 | True | id, name, mysekaiFixtureSubGenreType, assetbundleName |
| mysekaiTutorialMysekaiStaminaLimits | 36 | True | id, groupId, mysekaiTutorialMysekaiSiteHarvestFixtureGroupId, staminaLimit |
| omikujiRates | 35 | True | id, omikujiGroupId, fortuneType, rate |
| customProfileTextColors | 33 | True | id, seq, colorCode |
| mysekaiFixtureMainGenres | 33 | True | id, name, mysekaiFixtureMainGenreType, assetbundleName, groupId |
| mysekaiHousingCompetitions | 33 | True | id, name, description, submitStartAt, reviewStartAt, submitEndAt, aggregateAt, backgroundImageAssetbundleFileName, backNumberAccentColorCode, mysekaiHousingComp |
| penlightColors | 32 | True | id, seq, name, description, colorCode, characterId, unit |
| gameCharacterUnit3dMotions | 31 | True | id, gameCharacterUnitId, motionType, assetbundleName |
| mysekaiCharacterTalkMotions | 31 | True | id, gameCharacterUnitId, walkMotion, idleMotion, runMotion, pauseMilliSeconds, changeMotionMilliSeconds, walkSpeed, runSpeed, runOccurRate |
| customMusicScoreTags | 30 | True | id, seq, name, isOfficialCreatorOnly |
| eventRarityBonusRates | 30 | True | id, cardRarityType, masterRank, bonusRate |
| mysekaiBlueprintMysekaiCanvasRelations | 30 | True | id, mysekaiBlueprintId, cardRarityType, quantity |
| mysekaiCharacterTalkSoloActions | 30 | True | id, gameCharacterUnitId, lua |
| mysekaiCharacterTalkTogetherCommunications | 30 | True | id, gameCharacterUnitId, lua |
| mysekaiGateCharacterLotteries | 30 | True | id, mysekaiGateId, gameCharacterUnitId, visitableMysekaiGateLevel |
| boostItems | 29 | True | id, seq, name, recoveryValue, assetBundleName, flavorText |
| virtualLiveTickets | 29 | True | id, virtualLiveId, virtualLiveTicketType, name, flavorText, assetbundleName, virtualLiveScheduleId |
| musicAchievements | 28 | True | id, musicAchievementType, musicAchievementTypeValue, resourceBoxId, musicDifficultyType |
| mysekaiFixtureIdleTimelines | 28 | True | id, mysekaiFixtureId, mysekaiFixtureIdleTimelineType, assetbundleName, lotteryWeight |
| mysekaiSiteBgms | 28 | True | id, mysekaiSiteId, mysekaiPhenomenaBrightnessType, assetbundleName, cue |
| normalMissions | 28 | True | id, seq, normalMissionType, requirement, sentence, rewards |
| areas | 27 | True | id, assetbundleName, groupId, isBaseArea, areaType, viewType, displayTimelineType, additionalAreaType, name, releaseConditionId, subName, label, startAt, endAt, |
| mysekaiRankReleases | 27 | True | id, mysekaiRank, mysekaiRankRelaseType, externalId |
| birthdayParties | 26 | True | id, gameCharacterUnitId, startAt, birthdayStartAt, closedAt, deliveryItemMaterialId, deliveryRewardMysekaiMaterialId, mysekaiSiteHarvestSpawnLimitedRelationGrou |
| birthdayPartyDeliveryRewards | 26 | True | id, birthdayPartyId, seq, requirement |
| birthdayPartyMysekaiSiteHarvestFixtureRepeatRefreshes | 26 | True | id, birthdayPartyId, seq, requirement |
| challengeLiveCharacters | 26 | True | id, characterId, releaseConditionId, orReleaseConditionId |
| challengeLiveStageExs | 26 | True | id, characterId, fromRank, toRank, name, nextStageChallengePoint, completeStageResourceBoxId, completeStageCharacterExp |
| characterProfiles | 26 | False | characterId, characterVoice, birthday, height, school, schoolYear, hobby, specialSkill, favoriteFood, hatedFood, weak, introduction, scenarioId |
| customProfileCharacterIconResources | 26 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| gameCharacters | 26 | True | id, seq, resourceId, firstName, givenName, firstNameRuby, givenNameRuby, firstNameEnglish, givenNameEnglish, gender, height, live2dHeightAdjustment, figure, bre |
| mysekaiMaterialGameCharacterRelations | 26 | True | id, groupId, mysekaiMaterialId, gameCharacterId |
| playerFrameParts | 26 | True | id, seq, playerFrameGroupId, gameCharacterId |
| virtualLiveTransitionItems | 26 | True | id, name, flavorText, assetbundleName, virtualLiveId |
| masterLessons | 25 | False | cardRarityType, masterRank, power1BonusFixed, power2BonusFixed, power3BonusFixed, characterRankExp, costs, rewards |
| rankMatchClasses | 25 | True | id, name |
| rankMatchTierBonusPoints | 25 | True | id, rankMatchTierId, maxBonusPoint, rewardPoint |
| rankMatchTiers | 25 | True | id, rankMatchGradeId, rankMatchClassId, tier, totalMusicDifficulty, point, gradeAssetbundleName, tierAssetbundleName |
| materialAutoExchangeMusicVocals | 23 | True | id, materialId, musicVocalId, obtainAt |
| mysekaiTutorialMysekaiSiteHarvestFixtureGroups | 23 | True | id, groupId, mysekaiSiteHarvestFixtureId |
| beginnerMissionV2s | 22 | True | id, seq, sentence, beginnerMissionV2Type, beginnerMissionV2Category, requirement, rewards, conditionValue |
| skills | 22 | True | id, shortDescription, description, descriptionSpriteName, skillFilterId, skillEffects |
| mysekaiMissionPasses | 21 | True | id, liveMissionPeriodId, mysekaiLiveMissionRewardGameCharacterGroupId, assetbundleName |
| mysekaiTutorialCutScenes | 20 | True | id, timelineAssetbundleName |
| mysekaiFixturePlants | 19 | True | id, beforeMysekaiFixtureId, afterMysekaiFixtureId, growthMin |
| mysekaiPhenomenaGroups | 19 | False | groupId, mysekaiPhenomenaId |
| preliminaryTournaments | 19 | True | id, preliminaryTournamentType, startAt, endAt, releaseConditionId, preliminaryTournamentCards, preliminaryTournamentMusics |
| rankMatchSeasons | 19 | True | id, name, startAt, aggregatedAt, rankingPublishedAt, batchExecutionAt, distributionStartAt, distributionEndAt, closedAt, assetbundleName, isDisplayResult, demot |
| areaPlaylists | 18 | True | id, areaId, musicId, assetbundleName, bgmName, releaseConditionId, assetbundleName2, bgmName2 |
| customProfileGachaTabs | 18 | True | id, childCustomProfileGachaIds, seq, assetbundleName |
| ingameJudgeFrames | 18 | True | id, ingameNoteType, perfect, great, good, bad, perfectBefore, perfectAfter, greatBefore, greatAfter, goodBefore, goodAfter, badBefore, badAfter |
| mysekaiFixturePutLimitLevels | 18 | True | id, level, putCostLimit, mysekaiSiteCategory |
| mysekaiFixturePutSounds | 18 | True | id, assetbundleName |
| mysekaiPhenomenas | 17 | True | id, mysekaiPhenomenaBrightnessType, name, englishName, description, mysekaiPhenomenaTimePeriodType, mysekaiPhenomenaBackgroundColorId, assetbundleName, rampText |
| mysekaiSiteLevels | 17 | True | id, mysekaiSiteId, level, characterEntryMaxNum |
| eventMissionSelectableRewards | 16 | True | id, groupId, resourceBoxId |
| mysekaiSiteMysekaiPhenomenaSounds | 16 | True | id, mysekaiSiteId, mysekaiPhenomenaSoundConditionType, cue, mysekaiPhenomenaId |
| panelMissionCampaigns | 16 | True | id, name, assetbundleName, bgmAssetbundleName, selectableLimit, startAt, progressEndAt, closedAt, informationId, panelMissionSelectionType, panelMissionSheetGro |
| ingameNotes | 15 | True | id, ingameNoteType, scoreCoefficient, damageBad, damageMiss |
| musicSoundTrackCategories | 15 | True | id, name, assetbundleName |
| avatarSkinColors | 14 | True | id, seq, name, colorCode |
| cardExtras | 14 | True | id, cardId, resourceBoxId |
| customProfilePlayerInfoResources | 14 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName, groupId |
| musicCollaborations | 14 | True | id, label |
| virtualLivePamphlets | 14 | True | id, virtualLiveId, name, flavorText, assetbundleName |
| customProfileEtcResources | 13 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| customProfileGachaShops | 12 | True | id, seq, name, assetbundleName, customProfileGachaTabParentId, releasedYear, customProfileGachaShopGameCharacters |
| eventBreakTimeMysekaiStaminas | 12 | True | id, eventBreakTimeId, eventBreakTimeHarvestFixtureType, mysekaiStaminaType, breakTimePoint |
| mysekaiPhotoDecorations | 12 | True | id, name, seq, description, assetbundleName |
| mysekaiSiteGroups | 12 | True | id, groupId, mysekaiSiteId |
| rankMatchPenalties | 12 | True | id, count, rankMatchPenaltyType, rankMatchPenaltyTypeValue |
| streamingLiveBgms | 12 | True | id, virtualLiveId, seq, musicVocalId |
| beginnerMissions | 11 | True | id, seq, beginnerMissionType, beginnerMissionCategory, requirement, sentence, rewards |
| boosts | 11 | True | id, costBoost, isEventOnly, expRate, rewardRate, livePointRate, eventPointRate, bondsExpRate |
| customProfileShapeResources | 11 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| ingameCombos | 11 | True | id, fromCount, toCount, scoreCoefficient |
| mysekaiMaterialPossessions | 11 | True | id, level, possessionLimit |
| shops | 11 | True | id, seq, shopType, areaId, name, releaseConditionId |
| cardSupplyGroups | 10 | True | id, groupId, cardSupplyId |
| customProfileGeneralBackgroundResources | 10 | True | customProfileResourceType, id, seq, name, pronunciation, resourceLoadType, resourceLoadVal, fileName |
| customProfileTextFonts | 10 | True | id, name, fontName, assetbundleName |
| googleAchievements | 10 | True | id, googleAchievementType, requirement |
| ingameNoteJudgeTechnicalScores | 10 | True | id, liveType, ingameNoteJadgeType, score |
| limitedTitleScreens | 10 | True | id, priority, downloadStartAt, downloadEndAt, displayStartAt, displayEndAt, bgAssetbundleName, logoAssetbundleName, bgmAssetbundleName, startEffectAssetbundleNa |
| mysekaiFixturePossessions | 10 | True | id, level, possessionLimit |
| mysekaiRanks | 10 | True | id, mysekaiRank, totalExp |
| mysekaiSiteHousingLayoutUnavailableZones | 10 | True | id, mysekaiSiteLayoutId, startX, startY, startZ, width, height, depth |
| omikujiCosts | 10 | True | id, omikujiGroupId, seq, resourceType, resourceQuantity |
| omikujiRewards | 10 | True | id, omikujiGroupId, seq, resourceType, resourceId, resourceQuantity |
| unitStoryEpisodeGroups | 10 | True | id, unit, unitEpisodeCategory, outline, assetbundleName |
| virtualLiveCheerMessageRelations | 10 | True | id, groupId, virtualLiveCheerMessageId |
| characterMissionTypeOrders | 9 | True | id, characterMissionType, seq |
| mysekaiGateSkins | 9 | True | id, mysekaiGateSkinType, mysekaiGateSkinTypeId, mysekaiGateMaterialGroupId |
| mysekaiPhenomenaBgms | 9 | True | id, mysekaiPhenomenaId, assetbundleName, cue |
| mysekaiSites | 9 | True | id, mysekaiSiteType, mysekaiSiteCategory, assetbundleName, name, positionX, positionY, positionZ, isBase, isEnabledForMulti, presetGroupId |
| mysekaiSystemFixtureTypeIcons | 9 | True | id, mysekaiSystemFixtureType, assetBundleName |
| virtualItemRelations | 9 | True | id, groupId, virtualItemId |
| billingShopTabChildren | 8 | True | id, seq, billingShopTabParentId, billingShopItemType, name |
| mysekaiFixtureFootsteps | 8 | True | id, walkCue, runCue |
| mysekaiMissionMysekaiFixtureGroups | 8 | True | id, groupId, mysekaiFixtureId |
| mysekaiMusicRecordCategories | 8 | True | id, name, seq, mysekaiMusicTrackType, unit |
| mysekaiSiteFootsteps | 8 | True | id, red, green, blue, walkCue, runCue |
| mysekaiTools | 8 | True | id, seq, mysekaiToolType, toolLevel, name, pronunciation, description, assetbundleName, spriteName, attackPower, maxDurability, coolTimeMicroSeconds |
| oneTimeBehaviors | 8 | True | id, oneTimeBehaviorType, releaseConditionId, releaseConditionId2 |
| cardSupplies | 7 | True | id, cardSupplyType, assetbundleName |
| ingameNoteJudges | 7 | True | id, ingameNoteJadgeType, scoreCoefficient, damage |
| limitedTimeMusics | 7 | True | id, musicId, startAt, endAt, collaborationModeId |
| loginBonuses | 7 | True | id, day, resourceBoxId |
| mysekaiReleaseConditionIcons | 7 | True | id, mysekaiReleaseConditionType, assetbundleName |
| offlineEvents | 7 | True | id, name, displayStartAt, entryEvaluationStartAt, entryStartAt, entryEndAt, conditionContinuousBuyHighTierCount, url |
| rankMatchGrades | 7 | True | id, name |
| unitAssets | 7 | True | id, unit |
| adRewards | 6 | True | id, adRewardPlayType, resourceBoxId, dailyLimitCount, displayFlg, startAt, endAt, liveBonusCount |
| billingShopTabParents | 6 | True | id, seq, name, startAt |
| characterArchiveVoiceTags | 6 | True | id, seq, characterArchiveVoiceTagType, name |
| customMusicScoreDifficultyPlayLevels | 6 | True | id, musicDifficultyType, minPlayLevel, maxPlayLevel |
| eventTotalPowerLimits | 6 | True | id, eventId, upperTotalPower |
| homeExchangeButtons | 6 | True | id, startAt, endAt, assetbundleName |
| ingameCutins | 6 | True | id, musicDifficulty, combo |
| mysekaiCharacterTalkTweetGreetingConditions | 6 | True | id, mysekaiCharacterTalkTweetGreetingConditionType, mysekaiCharacterTalkTweetGreetingConditionValue1, mysekaiCharacterTalkTweetGreetingConditionValue2 |
| mysekaiGateUnitSkins | 6 | True | id, unit, name, assetbundleName |
| mysekaiHousingExhibitions | 6 | True | id, displayUserName, startAt |
| serialCodeCampaigns | 6 | True | id, serialCodeCampaignType, externalId, useCountLimit, startAt, closedAt, serialCodeCampaignRewards |
| unitProfiles | 6 | False | unit, unitName, unitProfileName, seq, profileSentence, colorCode |
| unitStories | 6 | False | unit, seq, chapters |
| cardMysekaiCanvasBonuses | 5 | True | id, cardRarityType, power1BonusFixed, power2BonusFixed, power3BonusFixed |
| cardRarities | 5 | False | cardRarityType, seq, maxLevel, maxSkillLevel, trainingMaxLevel |
| episodeMusicVideoCostumes | 5 | True | id, musicVocalId, character3dId1, character3dId2, character3dId3, character3dId4, character3dId5 |
| friendInvitationCampaigns | 5 | True | id, groupId, title, assetbundleName, startAt, progressEndAt, receiveRewardEndAt, closedAt, missions |
| mysekaiCharacterTalkFixtureTogetherCommunications | 5 | True | id, mysekaiCharacterTalkActionPointId |
| mysekaiConvertItemObtainMysekaiBlueprintChoices | 5 | True | id, name, mysekaiFixtureMainGenreGroupId |
| mysekaiConvertItemTabs | 5 | True | id, mysekaiConvertItemTabType, seq, name, assetbundleName |
| mysekaiGates | 5 | True | id, unit, name, assetbundleName |
| mysekaiItems | 5 | True | id, seq, mysekaiItemType, name, pronunciation, description, iconAssetbundleName |
| mysekaiMaterialTabs | 5 | True | id, mysekaiMaterialType, name, assetbundleName |
| mysekaiPhenomenaBackgroundColors | 5 | True | id, baseColor, groundColor, gradationColor, cornerColor, groundHighlightColor |
| omikujiGroups | 5 | True | id, name, summary, description, assetbundleName, appealAssetbundleName, soundAssetbundleName |
| specialSeasons | 5 | True | id, specialSeasonType, startAt, endAt, priority |
| streamingLiveArchives | 5 | True | id, virtualLiveId, virtualLivePart, streamingLiveCategoryId, streamingLiveSetlists, playTime, assetbundleName |
| userHomeBanners | 5 | False | homeBannerId, seq, homeBannerType, name, assetbundleName, transitionDestinationType, startAt, endAt, url, transitionDestinationId |
| virtualLiveCheerMessageDisplayLimits | 5 | True | id, displayLimit |
| worldBloomDifferentAttributeBonuses | 5 | False | attributeCount, bonusRate |
| worldBloomSupportDeckBonuses | 5 | False | cardRarityType, worldBloomSupportDeckCharacterBonuses, worldBloomSupportDeckMasterRankBonuses, worldBloomSupportDeckSkillLevelBonuses |
| cardExchangeResources | 4 | False | cardRarityType, seq, resourceBoxId |
| challengeLivePlayDayRewardPeriods | 4 | True | id, startAt, endAt, priority, challengeLivePlayDayRewards |
| costume2dGroups | 4 | True | id, name |
| multiLiveLobbies | 4 | True | id, seq, name, photonLobbyName, matchingLogic, totalPower, assetbundleName, multiLiveLobbyType |
| mysekaiFixtureCharacter2ds | 4 | True | id, mysekaiFixtureId, character2dId |
| rankMatchBonusPointConditions | 4 | True | id, rankMatchBonusPointConditionType, groupId, priority, calcType, bonusPoint |
| rankMatchPlacements | 4 | True | id, rankMatchPlacementConditionType, tierBehaviorType, tierBehaviorTypeValue, rankMatchPlacementConditionTypeValue |
| beginnerLoginBonusSummaries | 3 | True | id, loginBonusId, startAt, endAt |
| boostPresents | 3 | True | id, seq, recoveryValue, presentLimit, assetbundleName, isUnlimitedReceive, boostPresentCostId |
| cheerfulCarnivalLiveTeamPointBonuses | 3 | True | id, teamPointBonusRate |
| colorfulPassV2s | 3 | True | id, name, colorfulPassTier, resourceBoxId, presentSentence, expireDays, challengeLivePointRate, livePointRate, dailyPaidGachaSpinLimit, dailyFreeGachaSpinLimit, |
| eventShuffleUnitBonuses | 3 | True | id, eventId, unitCount, bonusRate |
| facilities | 3 | True | id, facilityType, releaseConditionId, andReleaseConditionId |
| gachaBonusPoints | 3 | True | id, resourceType, point |
| mysekaiConvertFixtureLevels | 3 | True | id, level |
| mysekaiConvertItemObtainMysekaiBlueprints | 3 | True | id, mysekaiConvertItemObtainMysekaiBlueprintType, quantity |
| mysekaiFixtureLabels | 3 | True | id, mysekaiFixtureLabelType, name |
| mysekaiFixtureMysekaiFixtureLabelRelations | 3 | True | id, mysekaiFixtureId, mysekaiFixtureLabelId |
| mysekaiGateCommonSkins | 3 | True | id, name, assetbundleName |
| mysekaiPhenomenaTimePeriodTypeIntValues | 3 | True | id, mysekaiPhenomenaTimePeriodType |
| mysekaiPhotoEffects | 3 | True | id, mysekaiPhotoEffectType, assetbundleName |
| mysekaiSiteHousingPresetGroups | 3 | True | id, name |
| mysekaiStaminas | 3 | True | id, mysekaiStaminaType, maxStamina |
| mysekaiToolTabs | 3 | True | id, mysekaiToolType, name, assetbundleName |
| serialCodeItems | 3 | True | id, serialCodeCampaignId, name, description, assetbundleName |
| boostPresentCosts | 2 | True | id, resourceType, resourceQuantity |
| characterMissionV2ExJsons | 2 | True | id, characterMissionExType, characterMissionType, resourceType |
| eventBreakTimes | 2 | True | id, initialPoint, maxPoint, notificationBorderPoint, gaugeDisplayBorderPoint, pointsPerMusicSecond, musicOffsetSeconds, decreaseMinutes, decreasePoint, required |
| eventMysekaiFixtureGameCharacterPerformanceBonusLimits | 2 | True | id, eventId, bonusRateLimit |
| eventSkillScoreUpLimits | 2 | True | id, eventId, scoreUpRateLimit |
| gachaBonuses | 2 | True | id, switchFixedBonusWeight |
| liveStages | 2 | True | id, name, assetbundleName |
| mysekaiBlueprintShops | 2 | False | mysekaiBlueprintShopItemLotteryType, consumeJewelQuantity, purchaseLimit |
| mysekaiConvertItemObtainMysekaiMusicRecords | 2 | True | id, mysekaiConvertItemObtainMysekaiMusicRecordType, quantity |
| mysekaiGateRefreshSchedules | 2 | True | id, fromHour, fromMinute, toHour, toMinute |
| mysekaiHousingCompetitionLotteryHours | 2 | True | id, hour |
| mysekaiRefreshTimePeriods | 2 | True | id, startHour, endHour |
| paidVirtualLiveShopItemGroups | 2 | True | id, seq, paidVirtualLiveShopItemIds, name, assetbundleName |
| playerFrameGroups | 2 | True | id, seq, name, assetbundleName, playerFrameType, editCount |
| rateChoiceGachaWishes | 2 | True | id, groupId, seq, lotteryType, selectCount |
| areaDecorations | 1 | True | id, areaId, spawnPoint, assetbundleName, releaseConditionId1, releaseConditionId2 |
| challengeLives | 1 | True | id, playableCount, challengeLiveDetails |
| collaborationModes | 1 | True | id, assetbundleName |
| collectionShopTabs | 1 | True | id, seq, collectionShopTabType, name |
| colorfulPasses | 1 | True | id, resourceBoxId, receivableDays, presentSentence, expireDays, dailyPaidGachaSpinLimit, challengeLivePointMultiple, livePointMultiple |
| eventCardBonusLimits | 1 | True | id, eventId, memberCountLimit |
| jewelBehaviors | 1 | True | id, seq, jewelBehaviorType, jewelBehaviorTypeQuantity, amount |
| mysekaiCharacterTalkTerms | 1 | True | id, startAt |
| mysekaiConvertFixtureLevelReleases | 1 | True | id, mysekaiConvertFixtureLevel, mysekaiConvertFixtureLevelReleaseType |
| mysekaiHousingCompetitionReviewRanks | 1 | True | id, rank |
| mysekaiItemTabs | 1 | True | id, mysekaiItemTypes, name, assetbundleName |
| mysekaiNormalMissionRewardMysekaiRankObtainedExps | 1 | True | id, quantity |
| mysekaiRankObtainedExps | 1 | True | id, mysekaiRankObtainedExpType, quantity |
| mysekaiReleaseElements | 1 | True | id, mysekaiReleaseElementType |
| releaseConditionLogicalExpressions | 1 | True | id, enableReleaseConditionId1, enableReleaseConditionId2, disableReleaseConditionId |
| streamingLiveCategory | 1 | True | id, name |
| virtualLiveGroups | 1 | True | id, name, assetbundleName, startAt, endAt |
| virtualShopItemFirstPurchaseBonuses | 1 | True | id, resourceBoxId, bonusResourceBoxId |
| characterArchiveMysekaiCharacterTalkGroupTags | 0 | False |  |
| customProfileMemberResourceExcludeCards | 0 | False |  |
| gachaBonusRewardItemGroups | 0 | False |  |
| musicNewlyWrittenInstrumentals | 0 | False |  |
| mysekaiColorfulPass |  |  | (object) expireDays, id, mysekaiConvertFixtureConvertMinutesDecreaseRate, mysekaiSiteHousingPresetSlotExpireDays |
| mysekaiConvertFixtureSlot |  |  | (object) id, slotNoLowerLimit, slotNoUpperLimit, slotNoUpperLimitForMysekaiColorfulPass |
| mysekaiFixtureGameCharacterPerformanceBonusLimit |  |  | (object) bonusRateLimit, id |
| mysekaiLimitedBlueprints | 0 | False |  |
| mysekaiSiteHousingPreset |  |  | (object) id, slotNoLowerLimit, slotNoUpperLimit, slotNoUpperLimitForMysekaiColorfulPass |
| mysekaiStaminaRecovery |  |  | (object) boostQuantity, id, recoveryBoostStamina |
| versions |  |  | (object) appHash, appVersion, appVersionStatus, assetHash, assetVersion, dataVersion, multiPlayVersion, systemProfile |
