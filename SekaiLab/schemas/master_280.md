# Master data schema: assets/masterdata_280

tables: 210

| table | rows | id unique | fields |
|---|---|---|---|
| costume3dModelAvailablePatterns | 140189 | True | id, headCostume3dId, hairCostume3dId, unit, isDefault |
| costume3dModels | 65626 | True | id, costume3dId, unit, headCostume3dAssetbundleType, thumbnailAssetbundleName, assetbundleName, colorAssetbundleName, part |
| costume3ds | 53711 | True | id, seq, costume3dGroupId, costume3dType, name, partType, colorId, colorName, characterId, costume3dRarity, howToObtain, assetbundleName, designer, archiveDispl |
| costume3dShopItems | 20432 | True | id, seq, groupId, name, bodyCostume3dId, releaseConditionId, costs, startAt, headCostume3dId |
| ngWords | 15752 | True | id, word |
| resourceBoxes | 15291 | False | resourceBoxPurpose, id, resourceBoxType, details, description, assetbundleName, name |
| characterMissions | 11362 | True | id, seq, characterId, characterMissionType, requirement, sentence |
| bondsRewards | 10476 | True | id, bondsGroupId, rank, seq, bondsRewardType, resourceBoxId, description |
| episodeCharacters | 5421 | True | id, seq, character2dId, storyType, episodeId |
| liveMissions | 5418 | True | id, liveMissionPeriodId, liveMissionType, requirement, rewards |
| ingameCutinCharacters | 4519 | True | id, ingameCutinCharacterType, priority, gameCharacterUnitId1, gameCharacterUnitId2, assetbundleName1, assetbundleName2, releaseConditionId |
| releaseConditions | 4146 | True | id, sentence, releaseConditionType, releaseConditionTypeLevel, releaseConditionTypeId, releaseConditionTypeQuantity |
| systemLive2ds | 3332 | True | id, characterId, unit, serif, assetbundleName, voice, motion, expression, publishedAt, closedAt, weight, specialSeasonId |
| honors | 3085 | True | id, seq, groupId, honorRarity, name, assetbundleName, levels, honorTypeId, honorMissionType |
| characterRanks | 2860 | True | id, characterId, characterRank, power1BonusRate, power2BonusRate, power3BonusRate, rewardResourceBoxIds, characterRankAchieveResources |
| costume3dModelOptionals | 2607 | True | id, costume3dModelId, part, assetbundleName |
| challengeLiveStages | 2600 | True | id, characterId, rank, name, nextStageChallengePoint, completeStageResourceBoxId, completeStageCharacterExp |
| cheerfulCarnivalPartyNames | 2413 | True | id, partyName, gameCharacterUnitId1, gameCharacterUnitId2, gameCharacterUnitId3, gameCharacterUnitId4, gameCharacterUnitId5 |
| topics | 2254 | True | id, topicType, topicTypeId, releaseConditionId |
| wordings | 2064 | False | wordingKey, value |
| challengeLiveHighScoreRewards | 1846 | True | id, characterId, highScore, resourceBoxId |
| musicDifficulties | 1745 | True | id, musicId, musicDifficulty, playLevel, releaseConditionId, totalNoteCount |
| actionSets | 1738 | True | id, areaId, scriptId, characterIds, archiveDisplayType, archivePublishedAt, releaseConditionId, scenarioId, actionSetType, specialSeasonId |
| shopItems | 1699 | True | id, shopId, seq, releaseConditionId, resourceBoxId, costs, startAt |
| eventDeckBonuses | 1623 | True | id, eventId, gameCharacterUnitId, cardAttr, bonusRate |
| cardEpisodes | 1400 | True | id, seq, cardId, title, scenarioId, assetbundleName, releaseConditionId, power1BonusFixed, power2BonusFixed, power3BonusFixed, rewardResourceBoxIds, costs, card |
| character3ds | 1133 | True | id, characterType, characterId, unit, name, headCostume3dId, hairCostume3dId, bodyCostume3dId |
| masterLessonRewards | 1042 | True | id, cardId, masterRank, seq, resourceBoxId, cardRarity |
| materialExchanges | 1018 | True | id, materialExchangeSummaryId, seq, resourceBoxId, refreshCycle, costs, exchangeLimit, startAt |
| cardCostume3ds | 997 | False | cardId, costume3dId |
| musicTags | 887 | True | id, musicId, musicTag, seq |
| musicVocals | 882 | True | id, musicId, musicVocalType, seq, releaseConditionId, caption, characters, assetbundleName, archivePublishedAt, specialSeasonId, archiveDisplayType |
| areaItemLevels | 825 | False | areaItemId, level, targetUnit, targetCardAttr, targetGameCharacterId, power1BonusRate, power1AllMatchBonusRate, power2BonusRate, power2AllMatchBonusRate, power3 |
| characterMissionV2ParameterGroups | 784 | False | id, seq, requirement, exp, quantity |
| levels | 765 | True | id, levelType, level, totalExp |
| cards | 701 | True | id, seq, characterId, cardRarityType, specialTrainingPower1BonusFixed, specialTrainingPower2BonusFixed, specialTrainingPower3BonusFixed, attr, supportUnit, skil |
| stamps | 612 | True | id, stampType, seq, name, assetbundleName, balloonAssetbundleName, characterId1, gameCharacterUnitId, archivePublishedAt, description, archiveDisplayType |
| bondsHonorWords | 582 | True | id, seq, bondsGroupId, assetbundleName, name, description |
| bonds | 570 | True | id, groupId, characterId1, characterId2 |
| honorMissions | 562 | True | id, seq, honorMissionType, requirement, sentence, rewards |
| eventCards | 537 | True | id, cardId, eventId, bonusRate |
| playerRankRewards | 501 | True | id, playerRank, seq, resourceBoxId |
| characterMissionV2s | 468 | True | id, characterMissionType, characterId, parameterGroupId, sentence, progressSentence, isAchievementMission |
| musicVideoCharacters | 438 | True | id, musicId, defaultMusicType, gameCharacterUnitId, dancePriority, seq, priority |
| bondsHonors | 388 | True | id, seq, bondsGroupId, gameCharacterUnitId1, gameCharacterUnitId2, honorRarity, name, description, levels, configurableUnitVirtualSinger |
| gachas | 376 | True | id, gachaType, name, seq, assetbundleName, gachaCardRarityRateGroupId, startAt, endAt, isShowPeriod, gachaCeilItemId, wishSelectCount, wishFixedSelectCount, wis |
| musics | 349 | True | id, seq, releaseConditionId, categories, title, pronunciation, creator, lyricist, composer, arranger, dancerCount, selfDancerPosition, assetbundleName, liveTalk |
| customProfileCollectionResources | 334 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName, customProfileResourceCollectionType, groupId |
| billingShopItems | 315 | True | id, seq, billingShopItemType, billingProductGroupId, name, description, billableLimitType, billableLimitResetIntervalType, assetbundleName, resourceBoxId, billa |
| honorGroups | 299 | True | id, name, honorType, backgroundAssetbundleName |
| playLevelScores | 280 | False | liveType, playLevel, s, a, b, c |
| billingShopItemExchangeCosts | 271 | True | id, billingShopItemId, resourceType, resourceId, quantity |
| character2ds | 271 | True | id, characterType, characterId, unit, assetName |
| virtualLives | 259 | True | id, virtualLiveType, virtualLivePlatform, seq, name, assetbundleName, screenMvMusicVocalId, startAt, endAt, rankingAnnounceAt, virtualLiveSetlists, virtualLiveB |
| costume2ds | 255 | True | id, costume2dGroupId, character2dId, fromMmddhh, toMmddhh, live2dAssetbundleName, spineAssetbundleName |
| eventStoryUnits | 252 | True | id, seq, eventStoryId, unit, eventStoryUnitRelation |
| musicOriginals | 244 | True | id, musicId, videoLink |
| cheerfulCarnivalResultRewards | 240 | True | id, eventId, cheerfulCarnivalTeamPointTermType, cheerfulCarnivalResultType, resourceBoxId |
| cheerfulCarnivalCharacterPartyNames | 230 | True | id, characterPartyName, gameCharacterUnitId |
| bondsLive2ds | 224 | True | id, characterId, unit, assetbundleName, motion, expression, weight, defaultFlg |
| virtualShops | 221 | True | id, seq, name, virtualShopItems, virtualShopType, virtualLiveId |
| configs | 216 | False | configKey, value |
| eventMissions | 216 | True | id, eventId, seq, eventMissionType, eventMissionCategory, requirement1, sentence, rewards, requirement2 |
| gachaCeilExchangeSummaries | 189 | True | id, seq, gachaId, assetbundleName, startAt, endAt, gachaCeilExchanges, gachaCeilItemId |
| gachaCeilItems | 181 | True | id, gachaId, name, assetbundleName, convertStartAt, convertResourceBoxId |
| bondsRankUpLive2ds | 166 | True | id, characterId, unit, assetbundleName, motion, expression, weight, defaultFlg |
| billingProducts | 140 | True | id, groupId, platform, productId, price, unitPrice |
| tips | 121 | True | id, title, description, fromUserRank, toUserRank, assetbundleName |
| mobCharacters | 120 | True | id, seq, name, gender |
| paidVirtualLiveShopItems | 116 | True | id, seq, paidVirtualLiveShopItemGroupId, name, resourceBoxId, paidVirtualLiveShopItemPurchaseType, paidVirtualLiveShopCosts, assetbundleName, description |
| paidVirtualLives | 115 | True | id, virtualLiveId, virtualLivePart, paidVirtualLiveType, units, iconAssetbundleName, backgroundAssetbundleName |
| virtualItems | 113 | True | id, virtualItemCategory, seq, priority, name, assetbundleName, costVirtualCoin, costJewel, cheerPoint, effectAssetbundleName, effectExpressionType, unit, gameCh |
| avatarCostumes | 111 | True | id, seq, name, assetbundleName |
| episodeBackgroundMusics | 111 | True | id, storyType, episodeId, backgroundMusicId |
| appeals | 107 | True | id, seq, appealTargetType, appealType, startAt, endAt, appealReadConditionType, text |
| eventExchangeSummaries | 107 | True | id, eventId, assetbundleName, startAt, endAt, eventExchanges |
| eventItems | 107 | True | id, eventId, name, flavorText, assetbundleName |
| eventStories | 107 | True | id, eventId, outline, bannerGameCharacterUnitId, assetbundleName, eventStoryEpisodes |
| events | 107 | True | id, eventType, name, assetbundleName, bgmAssetbundleName, startAt, aggregateAt, rankingAnnounceAt, distributionStartAt, closedAt, distributionEndAt, virtualLive |
| challengeLiveDecks | 104 | True | id, characterId, releaseConditionId, cardLimit |
| liveTalks | 98 | True | id, liveTalkType, scenarioId, characterId1, characterId2 |
| loginBonusLive2ds | 93 | True | id, characterId, unit, serif, assetbundleName, voice, motion, expression, publishedAt, closedAt, weight |
| penlights | 92 | True | id, seq, name, defaultPenlightColorId, assetbundleName |
| userInformations | 88 | True | id, seq, displayOrder, informationType, informationTag, browseType, platform, title, path, startAt, bannerAssetbundleName, endAt |
| omikujis | 84 | True | id, omikujiGroupId, unit, fortuneType, summary, title1, description1, title2, description2, title3, description3, unitAssetbundleName, fortuneAssetbundleName, o |
| limitedLoginBonuses | 76 | True | id, seq, name, startAt, endAt, assetbundleName, closeAt, limitedLoginBonusDetails |
| avatarAccessories | 72 | True | id, seq, name, part, assetbundleName |
| eventMusics | 70 | False | eventId, musicId, seq, releaseConditionId |
| virtualBoothShops | 69 | True | id, virtualLiveId, virtualBoothShopType, targetId |
| characterCostumes | 66 | True | id, characterId, costumeId, sdAssetbundleName, live2dAssetbundleName |
| avatarCoordinates | 65 | True | id, seq, name, assetbundleName, skinColorCode, costumeAssetbundleName, accessoryPart, accessoryAssetbundleName |
| clientConfigs | 63 | True | id, value, type |
| cheerfulCarnivalRewards | 60 | True | id, eventId, cheerfulCarnivalTeamId, resourceBoxId |
| cheerfulCarnivalTeams | 60 | True | id, eventId, seq, teamName, assetbundleName |
| materials | 58 | True | id, seq, name, flavorText, materialType |
| gameCharacterUnits | 56 | True | id, gameCharacterId, unit, colorCode, skinColorCode, skinShadowColorCode1, skinShadowColorCode2 |
| areaItems | 55 | True | id, areaId, name, flavorText, spawnPoint, assetbundleName |
| characterMissionV2AreaItems | 55 | True | id, characterMissionType, areaItemId, characterId, unit |
| ruleSlides | 47 | True | id, ruleSlideType, assetbundleName |
| musicDanceMembers | 45 | True | id, musicId, defaultMusicType, characterId1, unit1, characterId2, unit2, characterId3, unit3, characterId4, unit4, characterId5, unit5 |
| avatarMotions | 41 | True | id, seq, name, syncMusicFlg, repeatCount, assetbundleName |
| ingamePlayLevels | 40 | False | playLevel, scoreCoefficient |
| virtualLiveCheerMessages | 40 | True | id, virtualLiveType, resourceType, fromCostVirtualCoin, toCostVirtualCoin, fromCost, toCost, assetbundleName, messageLengthLimit, displaySec, messageSize, color |
| liveMissionPasses | 38 | True | id, liveMissionPeriodId, costumeName, character3dId1, character3dId2, maleAssetbundleName, femaleAssetbundleName |
| customProfileMemberStandingPictureResources | 36 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName, characterId |
| liveMissionPeriods | 36 | True | id, startAt, endAt, sentence |
| giftGachaExchanges | 35 | True | id, gachaId, seq, resourceBoxId |
| customProfileTextColors | 33 | True | id, seq, colorCode |
| penlightColors | 32 | True | id, seq, name, description, colorCode, characterId, unit |
| specialSeasonAreas | 32 | True | id, specialSeasonId, areaId, assetbundleName, fileName, specialSeasonAreaUseType |
| specialStories | 32 | True | id, seq, title, assetbundleName, startAt, endAt, episodes |
| gameCharacterUnit3dMotions | 31 | True | id, gameCharacterUnitId, motionType, assetbundleName |
| cheerfulCarnivalSummaries | 30 | True | id, eventId, theme, midtermAnnounce1At, midtermAnnounce2At, assetbundleName |
| eventRarityBonusRates | 30 | True | id, cardRarityType, masterRank, bonusRate |
| normalMissions | 28 | True | id, seq, normalMissionType, requirement, sentence, rewards |
| gachaTabs | 27 | True | id, childGachaIds, seq, assetbundleName |
| beginnerLoginBonuses | 26 | True | id, day, resourceBoxId, loginBonusId |
| challengeLiveCharacters | 26 | True | id, characterId, releaseConditionId, orReleaseConditionId |
| challengeLiveStageExs | 26 | True | id, characterId, fromRank, toRank, name, nextStageChallengePoint, completeStageResourceBoxId, completeStageCharacterExp |
| characterProfiles | 26 | False | characterId, characterVoice, birthday, height, school, schoolYear, hobby, specialSkill, favoriteFood, hatedFood, weak, introduction, scenarioId |
| gameCharacters | 26 | True | id, seq, resourceId, firstName, givenName, firstNameRuby, givenNameRuby, gender, height, live2dHeightAdjustment, figure, breastSize, modelName, unit, supportUni |
| musicAssetVariants | 26 | True | id, musicVocalId, seq, musicAssetType, assetbundleName |
| masterLessons | 25 | False | cardRarityType, masterRank, power1BonusFixed, power2BonusFixed, power3BonusFixed, characterRankExp, costs, rewards |
| rankMatchClasses | 25 | True | id, name |
| rankMatchTierBonusPoints | 25 | True | id, rankMatchTierId, maxBonusPoint, rewardPoint |
| rankMatchTiers | 25 | True | id, rankMatchGradeId, rankMatchClassId, tier, totalMusicDifficulty, point, gradeAssetbundleName, tierAssetbundleName |
| billingShopItemGroups | 24 | True | id, name, assetbundleName, seq, billingShopItemIds |
| musicAchievements | 24 | True | id, musicAchievementType, musicAchievementTypeValue, resourceBoxId, musicDifficultyType |
| backgroundMusics | 23 | True | id, title |
| gachaExtras | 21 | True | id, resourceBoxId |
| skills | 19 | True | id, shortDescription, description, descriptionSpriteName, skillFilterId, skillEffects |
| customProfileStoryBackgroundResources | 17 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName |
| outsideCharacters | 16 | True | id, seq, name |
| areas | 15 | True | id, assetbundleName, areaType, viewType, name, releaseConditionId, label, startAt, endAt |
| avatarSkinColors | 14 | True | id, seq, name, colorCode |
| customProfileGachas | 14 | True | id, name, startAt, endAt, assetbundleName, description, notice, customProfileGachaBehaviors, customProfileGachaDetails |
| customProfilePlayerInfoResources | 14 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName, groupId |
| omikujiRates | 14 | True | id, omikujiGroupId, fortuneType, rate |
| boostItems | 13 | True | id, seq, name, recoveryValue, assetBundleName, flavorText |
| rankMatchPenalties | 12 | True | id, count, rankMatchPenaltyType, rankMatchPenaltyTypeValue |
| streamingLiveBgms | 12 | True | id, virtualLiveId, seq, musicVocalId |
| beginnerMissions | 11 | True | id, seq, beginnerMissionType, beginnerMissionCategory, requirement, sentence, rewards |
| boosts | 11 | True | id, costBoost, isEventOnly, expRate, rewardRate, livePointRate, eventPointRate, bondsExpRate |
| gachaTickets | 11 | True | id, name, assetbundleName, gachaDisplayType |
| ingameCombos | 11 | True | id, fromCount, toCount, scoreCoefficient |
| materialExchangeSummaries | 11 | True | id, seq, exchangeCategory, materialExchangeType, name, assetbundleName, startAt, materialExchanges, endAt, notificationRemainHour |
| preliminaryTournaments | 11 | True | id, preliminaryTournamentType, startAt, endAt, releaseConditionId, preliminaryTournamentCards, preliminaryTournamentMusics |
| shops | 11 | True | id, seq, shopType, areaId, name, releaseConditionId |
| virtualLiveTickets | 11 | True | id, virtualLiveId, virtualLiveTicketType, name, flavorText, assetbundleName |
| customProfileTextFonts | 10 | True | id, name, fontName, assetbundleName |
| ingameJudgeFrames | 10 | True | id, ingameNoteType, perfect, great, good, bad, perfectBefore, perfectAfter, greatBefore, greatAfter, goodBefore, goodAfter, badBefore, badAfter |
| ingameNoteJudgeTechnicalScores | 10 | True | id, liveType, ingameNoteJadgeType, score |
| unitStoryEpisodeGroups | 10 | True | id, unit, unitEpisodeCategory, outline, assetbundleName |
| characterMissionTypeOrders | 9 | True | id, characterMissionType, seq |
| ingameNotes | 9 | True | id, ingameNoteType, scoreCoefficient, damageBad, damageMiss |
| customProfileEtcResources | 7 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName |
| ingameNoteJudges | 7 | True | id, ingameNoteJadgeType, scoreCoefficient, damage |
| loginBonuses | 7 | True | id, day, resourceBoxId |
| rankMatchGrades | 7 | True | id, name |
| rankMatchSeasons | 7 | True | id, name, startAt, aggregatedAt, rankingPublishedAt, batchExecutionAt, distributionStartAt, distributionEndAt, closedAt, assetbundleName, isDisplayResult, rankM |
| areaPlaylists | 6 | True | id, areaId, musicId, assetbundleName, bgmName, releaseConditionId |
| customProfileShapeResources | 6 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName |
| unitProfiles | 6 | False | unit, unitName, seq, profileSentence, colorCode |
| unitStories | 6 | False | unit, seq, chapters |
| virtualLivePamphlets | 6 | True | id, virtualLiveId, name, flavorText, assetbundleName |
| cardRarities | 5 | False | cardRarityType, seq, maxLevel, maxSkillLevel, trainingMaxLevel |
| customProfileGeneralBackgroundResources | 5 | True | customProfileResourceType, id, seq, name, resourceLoadType, resourceLoadVal, fileName |
| episodeMusicVideoCostumes | 5 | True | id, musicVocalId, character3dId1, character3dId2, character3dId3, character3dId4, character3dId5 |
| ingameCutins | 5 | True | id, musicDifficulty, combo |
| musicCollaborations | 5 | True | id, label |
| cardExchangeResources | 4 | False | cardRarityType, seq, resourceBoxId |
| challengeLivePlayDayRewardPeriods | 4 | True | id, startAt, endAt, priority, challengeLivePlayDayRewards |
| costume2dGroups | 4 | True | id, name |
| multiLiveLobbies | 4 | True | id, seq, name, photonLobbyName, matchingLogic, totalPower, assetbundleName, multiLiveLobbyType |
| omikujiCosts | 4 | True | id, omikujiGroupId, seq, resourceType, resourceQuantity |
| omikujiRewards | 4 | True | id, omikujiGroupId, seq, resourceType, resourceId, resourceQuantity |
| rankMatchBonusPointConditions | 4 | True | id, rankMatchBonusPointConditionType, groupId, priority, calcType, bonusPoint |
| rankMatchPlacements | 4 | True | id, rankMatchPlacementConditionType, tierBehaviorType, tierBehaviorTypeValue, rankMatchPlacementConditionTypeValue |
| virtualLiveCheerMessageDisplayLimits | 4 | True | id, displayLimit |
| boostPresents | 3 | True | id, seq, recoveryValue, presentLimit, assetbundleName, isUnlimitedReceive, boostPresentCostId |
| cheerfulCarnivalLiveTeamPointBonuses | 3 | True | id, teamPointBonusRate |
| colorfulPassV2s | 3 | True | id, name, colorfulPassTier, resourceBoxId, presentSentence, expireDays, challengeLivePointRate, livePointRate, dailyPaidGachaSpinLimit, dailyFreeGachaSpinLimit, |
| facilities | 3 | True | id, facilityType, releaseConditionId, andReleaseConditionId |
| gachaBonusPoints | 3 | True | id, resourceType, point |
| practiceTickets | 3 | True | id, name, exp, flavorText |
| skillPracticeTickets | 3 | True | id, name, exp, flavorText |
| streamingLiveArchives | 3 | True | id, virtualLiveId, virtualLivePart, streamingLiveCategoryId, streamingLiveSetlists, playTime, assetbundleName |
| beginnerLoginBonusSummaries | 2 | True | id, loginBonusId, startAt, endAt |
| boostPresentCosts | 2 | True | id, resourceType, resourceQuantity |
| cardSkillCosts | 2 | True | id, materialId, exp |
| friendInvitationCampaigns | 2 | True | id, groupId, title, assetbundleName, startAt, progressEndAt, receiveRewardEndAt, closedAt, missions |
| gachaBonuses | 2 | True | id, switchFixedBonusWeight |
| liveStages | 2 | True | id, name, assetbundleName |
| omikujiGroups | 2 | True | id, name, summary, description, assetbundleName, appealAssetbundleName, soundAssetbundleName |
| oneTimeBehaviors | 2 | True | id, oneTimeBehaviorType, releaseConditionId |
| specialSeasons | 2 | True | id, specialSeasonType, startAt, endAt, priority |
| userHomeBanners | 2 | False | homeBannerId, seq, homeBannerType, name, assetbundleName, transitionDestinationType, transitionDestinationId, startAt, endAt |
| challengeLives | 1 | True | id, playableCount, challengeLiveDetails |
| colorfulPasses | 1 | True | id, resourceBoxId, receivableDays, presentSentence, expireDays, dailyPaidGachaSpinLimit, challengeLivePointMultiple, livePointMultiple |
| customProfileGachaTabs | 1 | True | id, childCustomProfileGachaIds, seq, assetbundleName |
| jewelBehaviors | 1 | True | id, seq, jewelBehaviorType, jewelBehaviorTypeQuantity, amount |
| limitedTitleScreens | 1 | True | id, priority, downloadStartAt, downloadEndAt, displayStartAt, displayEndAt, bgAssetbundleName, logoAssetbundleName, bgmAssetbundleName, startEffectAssetbundleNa |
| offlineEvents | 1 | True | id, name, displayStartAt, entryEvaluationStartAt, entryStartAt, entryEndAt, conditionContinuousBuyHighTierCount, url |
| paidVirtualLiveShopItemGroups | 1 | True | id, seq, paidVirtualLiveShopItemIds, name, assetbundleName |
| panelMissionCampaigns | 1 | True | id, name, assetbundleName, bgmAssetbundleName, selectableLimit, startAt, progressEndAt, closedAt, informationId, panelMissionSheetGroups |
| streamingLiveCategory | 1 | True | id, name |
| assetList |  |  | (object) bundles, os, version |
| characterMissionV2ExJsons | 0 | False |  |
| customProfileMemberResourceExcludeCards | 0 | False |  |
| versions |  |  | (object) appHash, appVersion, appVersionStatus, assetHash, assetVersion, dataVersion, multiPlayVersion, systemProfile |
