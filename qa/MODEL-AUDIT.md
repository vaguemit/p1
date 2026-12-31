# Model audit

Checked on 31 December against the supplied originals in `Downloads/3D Models`. Triangle counts are real triangles read from the files: strips opened, zero-area joining triangles left out.

"Supplied" means the owner provided the file. The files themselves name no maker or licence. What is known about makers and rights is in [README.md](../README.md), and it is not settled for any of them. The site's copies are in `public/models/local`, which git ignores by default. They were added deliberately, at the owner's request.

| Model | Original source | Currently used | Modifications | Required improvements |
| --- | --- | --- | --- | --- |
| RAM pickup | Supplied Dodge Ram 3500 single cab, 210,124 triangles | Yes, Homestead and The Pursuit. `truck.glb`, 134,961 triangles, 1.1 MB | Rebuilt from the original with its own normals (the earlier site copy had 44,234 and showed flat facets). Aged paint, rust, dust, tyres and lamps are shaded in code. Wheels and suspension move. Pipe rack added, not in the original | Four-door body if the film's truck is wanted, which needs a different model. Number plate and whip aerial |
| Farmhouse | Supplied ranch house, 51,902 | Yes, Homestead. `house.glb`, 35,993 | Hidden and tiny parts reduced, textures reduced. Weathered boards and shingles shaded in code. Fence, yard, washing line and porch objects added around it | None outstanding |
| Harvester | Supplied combine, 20,490 | Yes, The Pursuit. `combine.glb`, 20,490 | Geometry unchanged. Tinted red, wheels and reel turn on their own axles | None outstanding |
| Drone | **No supplied file** | Yes, The Pursuit. `drone.glb`, 18,052 | Built for this project by `blender/drone.py`, after the reference pictures | Replace if a drone model is supplied |
| Rocket | **No supplied file** | Yes, Liftoff and the opening of Endurance | Built in code in `src/acts/launch.ts`. Ribs, cable tunnels, stage collar, engine bells and red ENDURANCE lettering added | Replace if a rocket model is supplied |
| Endurance | Supplied, 102,421 including two parts used elsewhere: a Lander and a Ranger | Yes, Endurance, Saturn, The Crossing and Gargantua. `ring.glb`, 46,022 | Ring exported on its own and reduced. Finish shaded in code. File not changed in this work | None outstanding |
| Ranger | Supplied, 58,270 | Yes, Liftoff, Endurance, The Crossing, Miller’s Planet, Mann’s Planet and Gargantua. `ranger.glb`, 27,584 for the hull, and `gear.glb`, 10,120 for the legs | Hull reduced. Legs cut from the original at full detail and given joints, so they fold. The original has no folded pose: that pose, the bay doors and the dark bays are this project's | None outstanding |
| Lander | Supplied only as a part inside the Endurance file | **No** | None. An earlier project-made lander was replaced by the supplied Ranger in the docking shot | Not needed by the present story |
| Astronaut | Supplied, 966,698, and a second suit, 25,453 | **No**. The docking astronaut was removed at the owner's request | A walking copy of 153,541 is kept but never loaded by a visitor | None unless an astronaut returns |
| TARS / CASE | Supplied TARS, 272 | Yes, Miller's Planet and Mann's Planet. `tars.glb`, 272 | Geometry unchanged. Split into its four slabs, so it can walk | None outstanding |

## Other supplied models

| Model | Original | On the site | Modifications |
| --- | ---: | ---: | --- |
| Saturn | 1,104,544 triangles, 235 MB | 35,680 and up to 90,000 ring grains, 1.1 MB | Planet, ring sheet and two moons keep their geometry. 283,229 separate ring grains became points |
| Ice planet | 188,286 | 73,728 | Terrain only. Its own Ranger and animation are not used |
| Docking system (IDSS) | 28,904 | 28,904 | Geometry unchanged |
| Maize | 3,108 | 432, 203 and 87 by distance | Three levels of detail, drawn thousands of times |

## Substitutions

Only the drone and the rocket stand in for models that were not supplied. No supplied model was replaced by a generated one.

Small additions made by this project: the truck's pipe rack, the Ranger's four lift jets and corner attitude jets, its folded gear pose and bays, and the painted distant Gargantua at the end of The Crossing.
