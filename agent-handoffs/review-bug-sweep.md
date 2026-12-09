# Handoff: review - bug sweep PR #76

## Goal
Independent correctness review of branch `bug-sweep` (PR #76) against `main` in the Auto Anna game (three.js + Rapier, TypeScript).
The PR fixes issues #55-#75 (read them with `gh issue view <n>` if needed). The fixes must not introduce new bugs.

## What to check
- Run `git diff main...bug-sweep` and read each hunk plus enough surrounding code to judge it.
- For every fix: does it really fix the issue's repro, and can it break another path? Especially:
  map / phone auto-close (main.ts, `cinema || locked()`), `introOver` save gate, `skipTo(h, laterOnly)`,
  Kaala trigger near Selvam, Economy `collect` / `overdue`, traffic `inLane` method + `waitsForObstacle` stall rule,
  reused arrays (`police.blips()`, obstacles pool, crowd / traffic `byDist`), phone message save / restore,
  `victimSpot` on resume, `disposeDriver`, police / melee mute, siren LFO.
- Read only the relevant files. READ ONLY: do not edit, do not build or run the game.

## Report format
Findings, most severe first: `severity (high|medium|low) | file:line | defect | repro | minimal fix`.
Say "no findings" for a fix you checked and found correct (one line each). End with the files you read.
