# Handoff: Lakshmi character model (MPFB2)

## Goal
A good-looking, realistic character model for **advocate Lakshmi** (main story character), replacing the stand-in
`sfOffice` crowd model. Built in-house with MPFB2 (MakeHuman for Blender, CC0) like the hero, so it plays the hero's
Mixamo clips.

## Look
- Young South Indian woman, ~27, slim, ~1.62 m. Warm light-to-medium brown skin.
- **Sharp, defined features**: slim straight nose, high cheekbones, defined jawline and chin, almond eyes, defined
  brows, natural lips. Attractive but realistic (not cartoonish, not a real person's likeness).
- Long black hair, tied back (bun or low ponytail/braid) — a working lawyer's look.
- Clothes: Tamil Nadu advocate: white or cream top/saree-like outfit or salwar under a **black advocate's coat**
  (blazer); dark trousers or long skirt; dark flats. Use MPFB/MakeHuman system clothes and recolour (MAKESKIN /
  texture tint). Small bindi optional (painted on the face texture).

## Reference implementation (read these, copy the approach)
- `scripts/blender/make_hero_mpfb.py`: builds the hero with HumanService (phenotype, FACE_TARGETS, skin tint,
  separate 2048 head texture, decimation, CLOTH_GAP push-in, exports FBX + textures). Make a sibling
  `scripts/blender/make_lakshmi_mpfb.py` (female phenotype, gender 0, female skin mhmat, female hair/clothes from the
  installed MakeHuman system asset pack — list what's available in the user Blender's MPFB asset dirs first).
- `scripts/build-models.mjs`: `HERO.body` shows how the MPFB FBX goes through `scripts/blender/fit_to_hero_rig.py`
  (`noAim` / `halfAim` options) onto the hero skeleton. Add a pipeline entry that outputs
  `public/models/npc-lakshmi.glb` (no clips: NPCs use the hero's clips like the `sf*` models). Budget: <= 14k tris,
  as few draw calls as practical (atlas like the Sketchfab NPCs if easy; <= 6 materials OK), textures 1024
  (head may stay 1024-2048).
- `src/characters/catalog.ts`: register id **`lakshmi`** (rig 'mixamo', in FEMALE, treated as `realistic` so
  npcs/look.ts doesn't add moustache/bindi/glasses). It must load as `NpcModelId` `'lakshmi'` via the same path
  the `sf*` NPCs use (`characters.npcs.get('lakshmi')`).
- Blender: `BLENDER` env or default Windows path (see build-models.mjs). The MPFB extension is in the user
  Blender (so no `--factory-startup` for the make script). Sources go in `assets-source/mpfb/lakshmi/` (git-ignored).

## Acceptance
- `blender -b --python scripts/blender/make_lakshmi_mpfb.py -- assets-source/mpfb/lakshmi [--preview]` builds it;
  `ONLY='^npc-lakshmi$' npm run models` writes `public/models/npc-lakshmi.glb`.
- Look at it: render front + 3/4 face close-ups and full body (preview images) and iterate until the face is
  clearly sharp-featured and attractive and clothes don't clip (check idle + walk poses, e.g. via the fit output).
- She stands upright (not on tiptoe, not hunched), feet on the ground, ~1.62 m after the game's fit.
- `npm run typecheck` and `npm run build` pass. Add a CREDITS.md row (MPFB2 / MakeHuman CC0, made in-house).
- Do not touch story/cutscene code (another agent is editing src/cutscene/*, src/main.ts). Only touch:
  the new make script, build-models.mjs, catalog.ts, CREDITS.md, public/models/npc-lakshmi.glb, assets-source/.

## Report
Short: files changed, triangle / draw-call / size numbers, paths to 2-3 preview PNGs (absolute), anything left
undone.
