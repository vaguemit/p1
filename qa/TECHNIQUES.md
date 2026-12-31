# Techniques: what is live, baked, approximated or missing

Written 31 December from the code, not from the brief. "Tier" is the quality level: high for separate graphics cards, mid for graphics built into the processor, low for phones and slow machines.

**Real-time** means worked out for every frame. **Baked** means computed beforehand in Blender or once at load. **Approximated** means a cheaper stand-in for the physical effect.

## Materials and geometry

| Technique | How | Where |
| --- | --- | --- |
| Procedural modelling | Built in code or by the scripts in `blender/` | Rocket, pad, drone, yard, headland, bluffs |
| Physically based materials, with albedo, roughness, metalness and normal maps | Real-time | All solid models |
| Ambient occlusion maps | Not used. Occlusion comes from the picture itself, see below | |
| Subsurface scattering | Approximated: wrapped, colour-shifted light | Leaves with the sun behind them, snow and ice, thin wave crest |
| Anisotropic shading, clearcoat | Real-time | Rocket skin, truck chrome. Not on low |
| Parallax occlusion | Real-time, short steps, near the camera only | Ice crust. Not on low |
| Micro-displacement | Approximated by tilting the surface normal | Paint flakes, tyre tread, frost |
| Procedural wear, rust, dirt, tread | Real-time patterns. Mid and low read the pattern from a table made at load | Truck, house, rocket, spacecraft |
| Scorch decals | Projected geometry | Docking and separation. Not on low |
| Frost, condensation, wetness | Real-time, following scroll | Rocket tanks, cabin glass, hulls on Miller's and Mann's planets |
| Alpha-cut foliage | Real-time | Corn and grass |

## Animation and simulation

| Technique | How | Where |
| --- | --- | --- |
| Instancing and scattering | Real-time | Corn, grass, debris, spray, ring grains |
| Rigging and inverse kinematics | Real-time two-bone solution on the legs only. No general system | Ranger landing gear |
| Forward kinematics | Real-time | TARS slabs, harvester, drone, wheels |
| Springs and secondary motion | Real-time, a function of scroll | Suspension, landing legs, docking collar, aerial, wheel of the Endurance after release |
| Soft body | Approximated: the collar shortens and swells | Docking |
| Cloth | Baked in Blender, played from numbers | Washing on the line |
| Cables | Fixed curves, no live rope simulation | Farmyard, rocket |
| Rigid-body fracture | Baked in Blender, one row of positions a frame | Ice breaking under the landing gear |
| Smoke and fire | Baked in Blender, played as a flipbook and lit live | Launch, dust, spray |
| Live fluid or smoke simulation | **Not available** at 60 fps in a browser on the target machine | |
| Multi-stage particles | Real-time | Launch, landings, separation |

Everything that moves with the story is a function of scroll position, so it runs backwards exactly. It is not a general physics engine.

## Lighting and atmosphere

| Technique | How | Where |
| --- | --- | --- |
| Physical sky with Rayleigh, Mie and ozone | Worked out once into a small map | The Pursuit |
| Other skies | Painted in shaders | Homestead, Liftoff, both planets |
| Image-based lighting | Baked at load from each scene's own sky and lamps. No photographed HDRI | All |
| Volumetric fog and dust, with shafts between the rows | Real-time ray march, half size on mid | The Pursuit |
| Volumetric clouds | Approximated: layered cards and shader sheets | Liftoff, planets |
| Global illumination, bounce light | Approximated in the picture, from what is on screen. No path tracing | High and mid. First thing dropped when a machine falls behind |
| Ambient occlusion, contact shadows | Approximated in the picture, plus soft shadow planes | High and mid |
| Soft shadows | Real-time shadow maps | High |
| Refraction | Real-time, one bend | Shallow water, cracks in ice |
| Planar reflections | Real-time second view from below the water | Miller's Planet |
| Hardware ray tracing | **Not available.** WebGL has no access to it | |

## Gargantua and The Crossing

The black hole's own renderer traces bent light in real time and was not changed. It draws at 90% of full size a side on graphics built into the processor. The spacecraft in front of it are ordinary models: their stretching, reddening and dimming are approximated. The wormhole's lens and the bending of the Endurance inside it are approximated too. The small Gargantua at the end of The Crossing is painted.

## Camera and finish

| Technique | How |
| --- | --- |
| Motion blur from real movement | Real-time, high and mid. Dropped when a machine falls behind |
| Depth of field | Real-time, high only |
| Camera shake | Real-time, tied to engines, ground and impacts |
| Lens length changes | Real-time, along the camera path |
| ACES tone curve, bloom, halation, lens ghosts, slight colour fringing, lens bow, vignette, grain | Real-time in one pass, high and mid. Low has the tone curve only |
| Multisampling | 4 samples on high, 2 on mid, the browser's own on low |
