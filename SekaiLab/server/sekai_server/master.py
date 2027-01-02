"""Read-only access to a master data snapshot (directory of JSON tables from sekai-master-db-diff)."""
from __future__ import annotations

import json
import threading
from functools import cached_property
from pathlib import Path


class MasterData:
    def __init__(self, root: str | Path):
        self.root = Path(root)
        if not (self.root / "versions.json").is_file():
            raise FileNotFoundError(f"not a master data directory: {self.root}")
        self._tables: dict[str, list | dict] = {}
        self._by_id: dict[str, dict] = {}
        self._lock = threading.Lock()

    # ---- generic access -------------------------------------------------
    def tables(self) -> list[str]:
        return sorted(p.stem for p in self.root.glob("*.json"))

    def table(self, name: str):
        if name not in self._tables:
            path = self.root / f"{name}.json"
            if not path.is_file() or path.parent != self.root:
                raise KeyError(name)
            with self._lock:
                if name not in self._tables:
                    self._tables[name] = json.loads(path.read_text(encoding="utf-8"))
        return self._tables[name]

    def get(self, name: str, row_id: int) -> dict | None:
        if name not in self._by_id:
            rows = self.table(name)
            if not isinstance(rows, list):
                raise KeyError(name)
            self._by_id[name] = {r["id"]: r for r in rows if isinstance(r, dict) and "id" in r}
        return self._by_id[name].get(row_id)

    @cached_property
    def versions(self) -> dict:
        return self.table("versions")

    # ---- domain helpers --------------------------------------------------
    @cached_property
    def configs(self) -> dict[str, str]:
        return {r["configKey"]: r["value"] for r in self.table("configs")}

    @cached_property
    def difficulties(self) -> dict[tuple[int, str], dict]:
        return {(d["musicId"], d["musicDifficulty"]): d for d in self.table("musicDifficulties")}

    def total_notes(self, music_id: int, difficulty: str) -> int | None:
        d = self.difficulties.get((music_id, difficulty))
        return d["totalNoteCount"] if d else None

    @cached_property
    def lobbies(self) -> dict[int, dict]:
        return {r["id"]: r for r in self.table("multiLiveLobbies")}

    def technical_scores(self, live_type: str) -> dict[str, int]:
        """Official per-judgement technical score (ingameNoteJudgeTechnicalScores), e.g. live_type='rank_match'."""
        rows = [r for r in self.table("ingameNoteJudgeTechnicalScores") if r["liveType"] == live_type]
        if not rows:
            raise KeyError(live_type)
        return {r["ingameNoteJadgeType"]: r["score"] for r in rows}

    @cached_property
    def ng_words(self) -> list[str]:
        return [r["word"] for r in self.table("ngWords") if r.get("word")]
