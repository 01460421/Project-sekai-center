# SekaiLab room protocol (WebSocket `/ws/rooms/{room_id}`)

1. Client connects, then sends `{"type":"auth","token":"<account token>"}` within 10 s (tokens never go in URLs).
2. Server joins the player (needs an active deck; its power is the deck power computed by `calc`).

## Client → server
| type | fields | rule |
|---|---|---|
| ready | ready (bool, default true) | only while `waiting` |
| select | music_id, difficulty | host only; chart must exist in master `musicDifficulties`; resets ready |
| start | – | host only; everyone ready → state `playing`, broadcast `start` |
| progress | perfect, great, good, bad, miss, combo | relayed to others; sum ≤ totalNoteCount |
| finish | perfect, great, good, bad, miss, max_combo | sum = totalNoteCount; max_combo ≤ total and ≤ perfect+great+good |
| chat | text (≤100) | master `ngWords` masked with `*` |

## Server → client
`room_state`, `start {start_at, music_id, difficulty, total_notes}`, `progress {user_id,...}`, `member_finished`,
`member_left {room}` (host migrates), `result {ranking}`, `chat`, `error {error}`.

Ranking uses the official technical score from master `ingameNoteJudgeTechnicalScores` (rank_match: perfect 3 / great 2 / good 1).
`score` is `null`: the per-note live score needs the SUS→`ingameNotes` type mapping, which is not yet sourced (UNKNOWN.md).
