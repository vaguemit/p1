"""Step 1 of supplied.py: small copies of the supplied textures. python shrink_textures.py <models folder> <out folder>"""
import json, os, sys, glob
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
SETS = {"house": ("01- Ranch*", 1024), "ring": ("01- The.End*", 1024), "ranger": ("Ranger", 1024), "tars": ("01- TARS*", 1024), "ice": ("Ice*", 1024)}
only = sys.argv[3:] or SETS
for tag in only:
    pat, res = SETS[tag]
    f = glob.glob(os.path.join(src, pat, "*_Textured.gltf"))[0]
    d = json.load(open(f, encoding="utf-8"))
    for i, m in enumerate(d["materials"]):
        for kind, t in (("c", m.get("pbrMetallicRoughness", {}).get("baseColorTexture")), ("n", m.get("normalTexture"))):
            to = os.path.join(out, f"{tag}_{i}_{kind}.png")
            if t is None or os.path.exists(to):
                continue
            u = d["images"][d["textures"][t["index"]]["source"]]["uri"]
            im = Image.open(os.path.join(os.path.dirname(f), u))
            im = im.convert("RGBA" if kind == "c" and "A" in im.getbands() else "RGB")
            im.thumbnail((res, res), Image.BOX if im.width > 4 * res else Image.LANCZOS)
            im.convert("RGB").save(to)
    print(tag, "ok")
