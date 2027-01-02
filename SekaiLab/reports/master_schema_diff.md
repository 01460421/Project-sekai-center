# Master data schema diff 2.8.0 → 6.8.1

- tables: 210 → 419; added 210, removed 1

## Added tables by prefix

- **mysekai** (128): mysekaiBlueprintMysekaiCanvasRelations, mysekaiBlueprintMysekaiMaterialCosts, mysekaiBlueprintShops, mysekaiBlueprintTerms, mysekaiBlueprints, mysekaiCharacterTalkActionPoints, mysekaiCharacterTalkConditionGroups, mysekaiCharacterTalkConditions, mysekaiCharacterTalkFixtureCommonMysekaiFixtureGroups, mysekaiCharacterTalkFixtureCommonTweetGroups, mysekaiCharacterTalkFixtureCommons, mysekaiCharacterTalkFixtureTimelines, mysekaiCharacterTalkFixtureTogetherCommunications, mysekaiCharacterTalkMotions, mysekaiCharacterTalkNoTalkMysekaiFixtureActions, mysekaiCharacterTalkPreActions, mysekaiCharacterTalkSoloActions, mysekaiCharacterTalkSomeCharacterTalks, mysekaiCharacterTalkTerms, mysekaiCharacterTalkTogetherCommunications, mysekaiCharacterTalkTweetAfterEditHousingLayouts, mysekaiCharacterTalkTweetGreetingConditions, mysekaiCharacterTalkTweetGreetings, mysekaiCharacterTalkTweetHousingRoomSiteEntries, mysekaiCharacterTalkTweetWithoutRelatedTalks, mysekaiCharacterTalkTweets, mysekaiCharacterTalks, mysekaiColorfulPass, mysekaiConvertFixtureLevelReleases, mysekaiConvertFixtureLevels, mysekaiConvertFixtureSlot, mysekaiConvertItemObtainMysekaiBlueprintChoices, mysekaiConvertItemObtainMysekaiBlueprints, mysekaiConvertItemObtainMysekaiMusicRecords, mysekaiConvertItemTabs, mysekaiConvertItems, mysekaiCustomFixtures, mysekaiCutScenes, mysekaiFixtureCharacter2ds, mysekaiFixtureDisassembleResources, mysekaiFixtureFootsteps, mysekaiFixtureGameCharacterGroupPerformanceBonuses, mysekaiFixtureGameCharacterGroups, mysekaiFixtureGameCharacterPerformanceBonusLimit, mysekaiFixtureIdleTimelines, mysekaiFixtureLabels, mysekaiFixtureMainGenres, mysekaiFixtureMysekaiFixtureLabelRelations, mysekaiFixtureOnlyDisassembleMaterials, mysekaiFixturePlants, mysekaiFixturePlayerTimelines, mysekaiFixturePossessions, mysekaiFixturePutLimitLevels, mysekaiFixturePutSounds, mysekaiFixtureSubGenres, mysekaiFixtureTabViews, mysekaiFixtureTags, mysekaiFixtures, mysekaiGameCharacterUnitGroups, mysekaiGateCharacterLotteries, mysekaiGateCharacterVisitCountRates, mysekaiGateCommonSkins, mysekaiGateLevels, mysekaiGateMaterialGroups, mysekaiGateRefreshSchedules, mysekaiGateSkins, mysekaiGateUnitSkins, mysekaiGates, mysekaiHousingCompetitionLotteryHours, mysekaiHousingCompetitionReviewRanks, mysekaiHousingCompetitions, mysekaiHousingExhibitions, mysekaiItemTabs, mysekaiItems, mysekaiLimitedBlueprints, mysekaiLiveMissionRewardGameCharacters, mysekaiLiveMissionRewardMysekaiFixtures, mysekaiMaterialGameCharacterRelations, mysekaiMaterialPossessions, mysekaiMaterialTabs, mysekaiMaterials, mysekaiMissionMysekaiFixtureGroups, mysekaiMissionPasses, mysekaiMusicRecordCategories, mysekaiMusicRecords, mysekaiNormalMissionRewardMysekaiRankObtainedExps, mysekaiNormalMissionRewards, mysekaiNormalMissionSheets, mysekaiNormalMissions, mysekaiPhenomenaBackgroundColors, mysekaiPhenomenaBgms, mysekaiPhenomenaGroups, mysekaiPhenomenaTimePeriodTypeIntValues, mysekaiPhenomenas, mysekaiPhotoDecorations, mysekaiPhotoEffects, mysekaiPhotoGameCharacterUnitCalls, mysekaiRankObtainedExps, mysekaiRankReleases, mysekaiRanks, mysekaiRecycleResources, mysekaiRefreshTimePeriods, mysekaiReleaseConditionIcons, mysekaiReleaseElements, mysekaiSiteBgms, mysekaiSiteFootsteps, mysekaiSiteGroups, mysekaiSiteHarvestFixtures, mysekaiSiteHarvestUnavailableSpots, mysekaiSiteHousingLayoutUnavailableZones, mysekaiSiteHousingPreset, mysekaiSiteHousingPresetGroups, mysekaiSiteLayouts, mysekaiSiteLevels, mysekaiSiteMysekaiPhenomenaSounds, mysekaiSites, mysekaiStaminaRecovery, mysekaiStaminas, mysekaiSystemFixtureTypeIcons, mysekaiSystemFixtures, mysekaiToolTabs, mysekaiTools, mysekaiTutorialCutScenes, mysekaiTutorialMysekaiCharacterTalkFixtureUniques, mysekaiTutorialMysekaiSiteHarvestFixtureGroups, mysekaiTutorialMysekaiStaminaLimits, mysekaiTutorialTalks, mysekaiTutorialUseResources
- **custom** (9): customMusicScoreDifficultyPlayLevels, customMusicScoreOfficialCreatorProfiles, customMusicScoreOfficialCreators, customMusicScoreTags, customProfileCharacterIconResources, customProfileCollectionResourceUnits, customProfileGachaShops, customProfileMaterialResources, customProfileUserInterfaceIconResources
- **event** (9): eventBreakTimeMysekaiStaminas, eventBreakTimes, eventCardBonusLimits, eventHonorBonuses, eventMissionSelectableRewards, eventMysekaiFixtureGameCharacterPerformanceBonusLimits, eventShuffleUnitBonuses, eventSkillScoreUpLimits, eventTotalPowerLimits
- **birthday** (7): birthdayParties, birthdayPartyDeliveryPointBonuses, birthdayPartyDeliveryRewards, birthdayPartyDeliveryTotalRewards, birthdayPartyMysekaiFixtures, birthdayPartyMysekaiSiteHarvestFixtureRepeatRefreshes, birthdayPartyScenarios
- **world** (6): worldBloomChapterRankingRewardRanges, worldBloomCostume2ds, worldBloomDifferentAttributeBonuses, worldBloomSupportDeckBonuses, worldBloomSupportDeckUnitEventLimitedBonuses, worldBlooms
- **music** (5): musicArtists, musicCategories, musicNewlyWrittenInstrumentals, musicSoundTrackCategories, musicSoundTracks
- **virtual** (5): virtualItemRelations, virtualLiveCheerMessageRelations, virtualLiveGroups, virtualLiveTransitionItems, virtualShopItemFirstPurchaseBonuses
- **card** (4): cardExtras, cardMysekaiCanvasBonuses, cardSupplies, cardSupplyGroups
- **character** (4): characterArchiveMysekaiCharacterTalkGroupTags, characterArchiveMysekaiCharacterTalkGroups, characterArchiveVoiceTags, characterArchiveVoices
- **gacha** (3): gachaBonusItemReceivableRewards, gachaBonusRewardItemGroups, gachaFreebieGroups
- **player** (3): playerFrameGroups, playerFrameParts, playerFrames
- **area** (2): areaDecorations, areaSpiritWorldTrees
- **billing** (2): billingShopTabChildren, billingShopTabParents
- **costume** (2): costume3dModelDefaultHairs, costume3dModelNotAvailablePatterns
- **serial** (2): serialCodeCampaigns, serialCodeItems
- **sub** (2): subGameCharacterPenlightColors, subGameCharacters
- **action** (1): actionSetLotteryConditions
- **ad** (1): adRewards
- **another** (1): another3dmvCutIns
- **beginner** (1): beginnerMissionV2s
- **collaboration** (1): collaborationModes
- **collection** (1): collectionShopTabs
- **google** (1): googleAchievements
- **home** (1): homeExchangeButtons
- **honor** (1): honorMissionTypeOrders
- **limited** (1): limitedTimeMusics
- **live** (1): liveClearVoices
- **material** (1): materialAutoExchangeMusicVocals
- **penlight** (1): penlightUnits
- **rate** (1): rateChoiceGachaWishes
- **release** (1): releaseConditionLogicalExpressions
- **story** (1): storyMissions
- **unit** (1): unitAssets

## Removed tables

assetList

## Field changes in common tables

| table | rows old→new | added fields | removed fields |
|---|---|---|---|
| actionSets | 1738→2883 | isExtraLottery, isNextGrade |  |
| areaPlaylists | 6→18 | assetbundleName2, bgmName2 |  |
| areas | 15→27 | additionalAreaType, displayTimelineType, evolveReleaseConditionId1, evolveReleaseConditionId2, groupId, isBaseArea, name2, releaseConditionId2, subName |  |
| billingShopItemGroups | 24→68 | billingShopItemType, mysekaiLiveMissionRewardGameCharacterGroupId |  |
| bondsHonors | 388→975 | pronunciation |  |
| cardCostume3ds | 997→2354 | isInitialObtainHair |  |
| cardSkillCosts | 2→66 | characterId, unit |  |
| cards | 701→1452 | cardSupplyId, initialSpecialTrainingStatus, specialTrainingRewardResourceBoxId, specialTrainingSkillId, specialTrainingSkillName |  |
| character2ds | 271→579 | characterIconAssetbundleName, isEnabledFlipDisplay, isNextGrade |  |
| characterMissionV2ExJsons | 0→2 | characterMissionExType, characterMissionType, id, resourceType |  |
| colorfulPassV2s | 3→3 | virtualItemRelationGroupId, virtualLiveCheerMessageRelationGroupId |  |
| customProfileCollectionResources | 334→1135 | pronunciation |  |
| customProfileEtcResources | 7→13 | pronunciation |  |
| customProfileGachas | 14→82 | customProfileGachaCategory |  |
| customProfileGeneralBackgroundResources | 5→10 | pronunciation |  |
| customProfilePlayerInfoResources | 14→14 | pronunciation |  |
| customProfileShapeResources | 6→11 | pronunciation |  |
| customProfileStoryBackgroundResources | 17→46 | pronunciation |  |
| eventCards | 537→1141 | isDisplayCardStory, leaderBonusRate |  |
| eventItems | 107→296 | gameCharacterId |  |
| eventMissions | 216→1104 | eventMissionSelectableRewardGroupId |  |
| events | 107→218 | eventBreakTimeId, eventOnlyComponentDisplayEndAt, eventOnlyComponentDisplayStartAt, isCountLeaderCharacterPlay, standbyScreenDisplayStartAt |  |
| gachaExtras | 21→77 | gachaExtraResourceDisplayType |  |
| gachas | 376→1011 | gachaBonusItemReceivableRewardGroupId, gachaCharacterBonusGroupId, gachaFreebieGroupId, isSelectCharacter, rateChoiceGachaWishGroupId |  |
| gameCharacters | 26→26 | firstNameEnglish, givenNameEnglish |  |
| honorGroups | 299→661 | frameName, pronunciation |  |
| ingameCutinCharacters | 4519→16046 | firstCharacterArchiveVoiceId, isLotteryTarget, secondCharacterArchiveVoiceId |  |
| limitedLoginBonuses | 76→224 | additionalAssetbundleName |  |
| materialExchangeSummaries | 11→63 | materialExchangeDisplayResourceGroupId, materialExchangeDisplayResourceGroups, materialExchangeFreebieGroupJson, materialExchangeFreebies |  |
| materialExchanges | 1018→3118 | displayName, isDisplayQuantity, materialExchangeRelationParents, thumbnailAssetbundleName |  |
| materials | 58→281 | canUse, changeFlavorTextAt, flavorText2 |  |
| musicVideoCharacters | 438→872 |  | priority |
| musics | 349→721 | creatorArtistId, isAvailableForMusicScoreMaker, isFullLength, isNewlyWrittenMusic, releasedAt, secForMusicScoreMaker | creator |
| oneTimeBehaviors | 2→8 | releaseConditionId2 |  |
| paidVirtualLives | 115→238 | isTheater |  |
| panelMissionCampaigns | 1→16 | distributionEndAt, panelMissionSelectionType |  |
| penlights | 92→119 | pronunciation |  |
| practiceTickets | 3→81 | characterId |  |
| rankMatchSeasons | 7→19 | demotionFlag |  |
| releaseConditions | 4146→8044 | releaseConditionTypeId2 |  |
| skillPracticeTickets | 3→82 | characterId |  |
| stamps | 612→1152 | characterId2 |  |
| unitProfiles | 6→6 | unitProfileName |  |
| userHomeBanners | 2→5 | url |  |
| virtualItems | 113→214 | subGameCharacterId | cheerPoint |
| virtualLiveCheerMessages | 40→50 |  | fromCostVirtualCoin, toCostVirtualCoin |
| virtualLiveTickets | 11→29 | virtualLiveScheduleId |  |
| virtualLives | 259→492 | subGameCharacterPenlightColorGroupId, virtualLiveGroupId | virtualLiveTicketId |
| virtualShops | 221→322 | virtualShopDisplayType |  |
