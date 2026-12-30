# Journey frame review

> These sequences predate the current shots. For the current ones, see [before and after](before-after.jpg) and [the report](../REPORT.md).

Chrome at 640 × 310, medium quality. Each chapter was sampled at 60 successive scroll positions. Eight images from each pass appear below without navigation or text overlays. The interval between captures includes GPU readback time and is unsuitable for measuring playback FPS.

[Full measurements](metrics.json) · [Separate playback check](../preview-results.txt)

A flag means the mean absolute RGB difference between two sampled frames exceeded 45 out of 255. It can indicate a fast camera move or a lighting transition. The test does not establish that every possible scroll speed is free of clipping or jitter.

## Farmhouse

The camera stays clear of the leaves while passing the parked pickup.

![Farmhouse frame sequence](01-home.jpg)

No large changes flagged.

## Cornfield

The camera follows the truck from above and descends behind it. The field uses instanced maize and procedural shading throughout, with no projected photograph. The drone banks out over the fields. The farmhouse is excluded from this chapter.

![Cornfield frame sequence](02-earth.jpg)

No large changes flagged.

## Launch

The white multistage rocket clears the retractable service arms. The camera follows ignition and ascent.

![Launch frame sequence](03-launch.jpg)

No large changes flagged.

## Endurance

The ring rotates over the atmospheric limb.

![Endurance frame sequence](04-orbit.jpg)

No large changes flagged.

## Wormhole

The spherical reflection changes with viewing angle. Light arcs tighten as the far galaxy expands across the screen.

![Wormhole frame sequence](05-wormhole.jpg)

No large changes flagged.

## Water

The distant ridges look stationary until the water begins to move after the midpoint. TARS passes the original lander as the crests break. The bright change at frames 57 and 59 is the cloud crossing.

![Water frame sequence](06-water.jpg)

Flagged frames include 57, 59.

## Ice

The original lander settles onto its pads. The sky darkens during departure at frames 58 and 59.

![Ice frame sequence](07-ice.jpg)

Flagged frames include 58, 59.

## Black hole

The supplied Endurance is a separate foreground layer. The underlying simulation controls the final plunge. Low tier omits the overlay.

![Black hole frame sequence](08-blackhole.jpg)

Flagged frames include 56.

## Tesseract

The lens travels from the corridor through the shelf opening.

![Tesseract frame sequence](09-tesseract.jpg)

No large changes flagged.

## Room

Fast changes during turns toward the shelves and the bed are flagged below. Inspect in motion at normal scroll speed.

![Room frame sequence](10-room.jpg)

Flagged frames include 25, 26, 29, 44, 45, 46 and 47.
