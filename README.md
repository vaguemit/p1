# Mit Parikh: portfolio

A scroll-driven film in ten live 3D chapters: the farm, the chase, liftoff, docking, Saturn, the wormhole, the ocean world, the ice world, the black hole and the Tesseract, which ends in the room. See [JOURNEY.md](JOURNEY.md) for shot links and checks, and [qa/REPORT.md](qa/REPORT.md) for the latest measurements and known limits.

```
bun install
bun run dev      # http://localhost:3210
bun run build && bun run start
```

- **Text:** everything is in `src/content/resume.ts`. The room's text is in `src/stage/beats.tsx`.
- **Email button:** create `.env.local` with `NEXT_PUBLIC_CONTACT_EMAIL=you@example.com`, then rebuild. Without it, the page links to LinkedIn.
- **Scenes:** `src/acts/`. **Scroll order, transitions and speed control:** `src/stage/Journey.tsx`.
- **Sound:** `src/stage/sound.ts` plays the music, `src/stage/foley.ts` makes each place's own sound live. Nothing plays or downloads until the visitor turns sound on.
- **Models:** made by the scripts in `blender/` (`blender/bake_all.sh truck` rebuilds one). `tesseract.glb` is the exception, see below.
- **Testing links:** `?act=water&p=0.4&freeze=1` jumps to a moment, `?tier=low|mid|high` sets quality. If the 3D fails, the page rebuilds the scene, then reloads itself at the same place; `qa/reload.cjs` tests this.

**Before publishing:** the Tesseract model is "Interstellar - Tesseract scene (final)" by fisher007 and has no licence for public use. Get written permission first.

**Supplied models:** the truck, corn, farmhouse, Ranger, TARS, Endurance, Saturn and ice terrain are reduced copies of Mit's own files in `public/models/local/`, made by `blender/supplied.py`, `blender/prepare-orbit.cjs` and `blender/prepare-saturn.cjs`. The scripts never write to the original downloads. The reduced copies are committed to this repository at the owner's request, and rights to publish them were **not** verified. The truck (David_Holiday) and corn (gilles.schaeck) need a visible credit. The farmhouse, Ranger, TARS, Endurance, Saturn and ice terrain need to be bought or cleared with their artists.
