"""User data containers. Field names follow the game's user data naming used by sekai-calculator."""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class UserCardEpisode:
    cardEpisodeId: int
    scenarioStatus: str  # 'already_read' | 'unreleased' | ...


@dataclass
class UserCard:
    cardId: int
    level: int
    skillLevel: int = 1
    masterRank: int = 0
    specialTrainingStatus: str = "not_doing"   # 'done' when trained
    episodes: list[UserCardEpisode] = field(default_factory=list)


@dataclass
class UserData:
    """Everything that influences deck power and skills."""
    cards: dict[int, UserCard] = field(default_factory=dict)
    character_ranks: dict[int, int] = field(default_factory=dict)        # characterId -> characterRank
    area_items: dict[int, int] = field(default_factory=dict)             # areaItemId -> level
    honors: dict[int, int] = field(default_factory=dict)                 # honorId -> level (equipped honors)
    mysekai_canvas_cards: set[int] = field(default_factory=set)          # cardIds with a canvas
    mysekai_gates: dict[int, int] = field(default_factory=dict)          # mysekaiGateId -> level
    mysekai_fixture_bonus: dict[int, int] = field(default_factory=dict)  # gameCharacterId -> totalBonusRate (0.1% units)
