"""Packs the 3D character's rendered parts (Blender scripts, not in this repository) into ui/adnan/3d/ with their places in parts.js.
python art/parts3d.py <folder with the rendered pictures>"""
import json, pathlib, sys
import numpy as np
from PIL import Image

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / 'ui/adnan/3d'
WIDE, HIGH = Image.open(src / 'rest.png').size
PX = HIGH / 15.36                       # pixels per Blender unit; the camera looks at x -.04, z -4.18
RIG = 190 / 14.65 / PX                  # from soles to hair he is 14.65 Blender units, and as tall as the other Adnan
FEET = HIGH / 2 + (11.45 - 4.18) * PX
BOX = {'eyes': (-1.95, .42), 'lips': (-1.75, -.70)}  # left and top of each patch, as rendered
out.mkdir(parents=True, exist_ok=True)
parts = {}
for f in sorted(src.glob('*.png')):
    im, name, kind = Image.open(f).convert('RGBA'), f.stem, f.stem.partition('-')[2][:4]
    left = top = 0
    if kind:
        x, z = BOX[kind]
        left, top = round(WIDE / 2 + (x + .04) * PX), HIGH - round(HIGH / 2 + (z + 4.18) * PX)
        a = np.asarray(im).astype(float); h, w = a.shape[:2]  # soft edges, so no seam shows
        edge = lambda n: np.clip((np.minimum(np.arange(n), np.arange(n)[::-1]) + 1) / 6, 0, 1)
        a[..., 3] *= edge(h)[:, None] * edge(w)[None]
        im = Image.fromarray(a.round().astype('u1'))
    b = im.getchannel('A').point(lambda v: 255 * (v > 3)).getbbox()
    im.crop(b).save(out / f'{name}.webp', quality=88, method=6)
    parts[name] = [round(v * RIG, 2) for v in (left + b[0] - WIDE / 2, top + b[1] - FEET, b[2] - b[0], b[3] - b[1])]
assert len(parts) == 1 + 9 + 8 + 7 + 9 + 9 + 7 * 7, len(parts)
rows = ',\n'.join(f' {json.dumps(k)}: {json.dumps(v)}' for k, v in parts.items())
(out / 'parts.js').write_text(f"// Made by art/parts3d.py: place and size of each part in rig units [x, y, w, h].\n'use strict';\nconst PARTS = {{\n{rows},\n}};\n", encoding='utf8', newline='\n')
