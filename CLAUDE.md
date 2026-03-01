# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Muggins — a 2-team math board game built as a pure frontend web app (no server needed).
Open `index.html` directly in a browser or via `python -m http.server 8080`.

## Game Rules (Summary)

- 2 teams (Team 1 = Red ●, Team 2 = Blue ■) take turns rolling 3 dice.
- Each turn: use all 3 dice with arithmetic (+, −, ×, ÷, parentheses) to produce a result 1–36.
- Place a token on that cell of the ring board.
- **Scoring**: consecutive own tokens on the ring (circular: 1↔36) score points:
  - 2 consecutive = 3 pts, 3 = 5 pts, 4+ = 10 pts; isolated = 0 pts.
- **Goal**: first team to 20 points wins. If board fills (36 cells), higher score wins.
- **10-second turn timer**: expires → auto-pass (no Muggins triggered).
- **Muggins**: after a token is placed, opponent gets 10 s to declare Muggins using the same dice to claim a different valid cell.

## Architecture

### Files

| File | Role |
|------|------|
| `index.html` | HTML structure: setup modal, header (scores + timer), SVG ring board, formula builder, Muggins button, game-over modal |
| `style.css` | Dark theme; CSS variables for team colors (`--t1`, `--t2`); responsive at 700px |
| `game.js` | All game logic — no external dependencies |
| `PRD.md` | Full product requirements document (v6.0) |

### Key Patterns in `game.js`

**State object `G`**: single source of truth — `board` (36-cell array, `null|0|1`), `scores`, `current` team, `dice`, `phase`, timer state, formula tokens.

**Phases**: `roll → formula → muggins → [muggins-formula] → roll` (cycle).

**Ring arithmetic** (circular wrap for consecutive scoring):
```js
left  = (cellIdx - 1 + 36) % 36;
right = (cellIdx + 1) % 36;
```

**Formula evaluation**: token-based builder (`G.tokens`, `G.diceUsed[3]`). `evalTokens()` builds a string from tokens, validates it contains only safe characters, then uses `Function('"use strict";return(expr)')()`. Each die button tracks its index so duplicates (e.g., two dice showing 3) are handled correctly.

**Auto-pass detection** (`getValidCells`): enumerates all 6 permutations × 4² operator combinations × 2 parenthesisation patterns before the formula phase; if no unoccupied cell is reachable → immediate auto-pass, no Muggins timer.

**`calcScore(cellIdx, team)`**: expands left and right along the ring, capped at `BOARD_SIZE` to prevent infinite loop on full-board edge case.

### CSS Variables

```css
--t1 / --t1-light   /* Team 1 red  */
--t2 / --t2-light   /* Team 2 blue */
--gold              /* Timer / turn indicator accent */
--green / --red     /* Valid / invalid formula feedback */
```

SVG cell classes: `.cell-empty`, `.cell-team0`, `.cell-team1`, `.cell-highlight` (flash on placement).

## Development Notes

- No build step required — edit and refresh browser.
- Formula safety: `evalTokens()` regex-guards input to `[\d\s+\-*/().]` before `Function()` eval.
- Muggins phase uses the same formula builder UI; `G.phase === 'muggins-formula'` distinguishes it. The place button's `onclick` is swapped to `confirmMuggins()` during this phase and restored on exit.
- `showStatus()` uses `el._timeout` to auto-clear messages without competing timers.
