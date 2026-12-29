# Mit Parikh: portfolio

Ten scroll chapters follow the farmhouse, cornfield, launch, Endurance, wormhole, water, ice, black hole, Tesseract and bedroom. See [JOURNEY.md](JOURNEY.md) for shot links and QA checks.

```
bun install
bun run dev      # http://localhost:3210
bun run build && bun run start
```

- **Text:** everything is in `src/content/resume.ts`. The room's text is in `src/stage/beats.tsx`.
- **Email button:** create `.env.local` with `NEXT_PUBLIC_CONTACT_EMAIL=you@example.com`, then rebuild. Without it, the page links to LinkedIn.
- **Scenes:** `src/acts/`. **Scroll order, curtain and speed control:** `src/stage/Journey.tsx`.
- **Models:** made by the scripts in `blender/` (`blender/bake_all.sh truck` rebuilds one). `tesseract.glb` is the exception, see below.
- **Testing links:** `?act=water&p=0.4&freeze=1` jumps to a moment, `?tier=low|mid|high` sets quality, `?still=1` shows the no-motion version.

**Before publishing:** the Tesseract model is "Interstellar - Tesseract scene (final)" by fisher007 and has no licence for public use. Get written permission first.

**Supplied models:** the truck, corn, farmhouse, Ranger, TARS, Endurance and ice terrain are shrunk copies of Mit's own files, made by `blender/supplied.py` into `public/models/local/`. That folder is not in git. The live scenes use the original probe on both planets and the supplied Endurance in orbit and as the black hole overlay. Without local files, built-in models and procedural terrain provide the fallbacks. Before putting the supplied ones online: the truck (David_Holiday) and corn (gilles.schaeck) need a visible credit, and the farmhouse, Ranger, TARS, Endurance and ice terrain need to be bought or cleared with their artists.
