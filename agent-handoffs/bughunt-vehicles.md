# Handoff: bug hunt - vehicles and driving

## Goal
Find real, reachable bugs in vehicles, traffic and driving of the Auto Anna browser game (three.js + Rapier, TypeScript).

## Files
- src/vehicles/auto.ts, traffic.ts, rush.ts, imported.ts (logic only, skip mesh building), src/player/ride.ts, src/player/camera.ts
- vehicle enter / exit / steal / push / owned-vehicle parts of src/main.ts (grep ride., traffic., steal, owned, push)

## Constraints
- READ ONLY. Do not edit any file. Do not run the dev server or build.
- Read CLAUDE.md "Coding conventions" + the Status lines that mention your files for intent. Inspect only the files listed (plus whatever they import when needed to confirm a bug).
- Only report real defects you can point to: wrong logic, crash / undefined access, state that never resets, save/load mismatch, timers that leak, flags that block progress (softlocks), money that can go negative or be duplicated, per-frame allocations in hot paths, listeners never removed. Skip style, naming, and "could be nicer" suggestions.
- Each finding must survive your own re-check: trace the caller, confirm the bad path is reachable in play.

## Report format (max ~12 findings, most severe first)
For each: `severity (high|medium|low) | file:line | one-line defect | concrete repro (what the player does -> what goes wrong) | suggested minimal fix`.
End with one line: files fully read.
