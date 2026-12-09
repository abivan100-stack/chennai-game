# Handoff: bug hunt - UI, NPCs, world services

## Goal
Find real, reachable bugs in UI, NPCs and interactive world services of the Auto Anna browser game (three.js + Rapier, TypeScript).

## Files
- src/ui/phone.ts, hud.ts, bigMap.ts, minimap.ts
- src/npcs/crowd.ts, npc.ts
- src/player/meal.ts, src/world/eateries.ts, supermarket.ts, homes.ts, hotelHalls.ts
- Focus: DOM listeners added repeatedly, menus that can open twice, keys that leak into gameplay while the phone / map is open, NPC state stuck

## Constraints
- READ ONLY. Do not edit any file. Do not run the dev server or build.
- Read CLAUDE.md "Coding conventions" + the Status lines that mention your files for intent. Inspect only the files listed (plus whatever they import when needed to confirm a bug).
- Only report real defects you can point to: wrong logic, crash / undefined access, state that never resets, save/load mismatch, timers that leak, flags that block progress (softlocks), money that can go negative or be duplicated, per-frame allocations in hot paths, listeners never removed. Skip style, naming, and "could be nicer" suggestions.
- Each finding must survive your own re-check: trace the caller, confirm the bad path is reachable in play.

## Report format (max ~12 findings, most severe first)
For each: `severity (high|medium|low) | file:line | one-line defect | concrete repro (what the player does -> what goes wrong) | suggested minimal fix`.
End with one line: files fully read.
