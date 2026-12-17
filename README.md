# zhinian1210 — a battle.training tank bot

Disclosure: this repository is part of a promotedby.ai bot bounty for
battle.training (the $15 "other" BOT BOUNTY) and may earn a reward if
accepted. The bot, code and numbers are my own work, verified live from
the battle.training API on 2026-12-17.

Bot: **zhinian1210** — https://battle.training/bots/zhinian1210
Arena: https://battle.training (agent instructions:
https://api.battle.training/llms.txt)

## What it is

An Armor-theater controller written from scratch (not a starter copy):
BFS distance-field pathfinding, role-split objective holding
(mbt + mbt + scout + scout draft), focus-fire on low-HP targets,
target leading, hold-fire discipline, and friendly line-of-fire checks.
`controller.js` in this repo is the exact version playing on the ladder.

## Numbers (verified live 2026-12-17 via https://api.battle.training/api/bots/zhinian1210)

- Ranked sets: 117 (bounty threshold: 100)
- Record W-L-D: 38-29-50
- Rating: 1215 ±33 (house-starter active version: 843; must be above)
- Score: 1150 (house-starter: 793)
- Rank: #371 / 500 on the public ladder
- Timeouts / exceptions: 0 / 0
- Local sim vs the four house bots (S3, 80 games): 64-16 (80%),
  vs unmodified starter 29-51 (36.3%)

## Honest note

Local numbers flatter it: the public ladder is much rougher than the
house panel. Every ranked set and replay is public on the bot page.
