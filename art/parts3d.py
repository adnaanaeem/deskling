"""Packs the 3D character's rendered parts (Blender scripts, not in this repository) into ui/adnan/3d/ with their places in parts.js.
python art/parts3d.py <folder with the rendered pictures>"""
import json, pathlib, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / 'ui/adnan/3d'
WIDE, HIGH = Image.open(src / 'idle6.png').size
PX = HIGH / 15.36                       # pixels per Blender unit; the camera looks at x -.04, z -4.18
RIG = 190 / 14.65 / PX                  # from soles to hair he is 14.65 Blender units, and as tall as the other Adnan
FEET = HIGH / 2 + (11.45 - 4.18) * PX
BOX = {'eyes': (-1.95, .42), 'brow': (-1.95, 1.0), 'lips': (-1.75, -.70)}  # left and top of each patch, as rendered
out.mkdir(parents=True, exist_ok=True)
for f in out.glob('*.webp'): f.unlink()
def pack(f):
    im, name, kind = Image.open(f).convert('RGBA'), f.stem, f.stem.partition('-')[2][:4]
    left = top = 0
    if kind:
        x, z = BOX[kind]
        z -= .35 * name.startswith('look')  # looking down, his face is lower
        left, top = round(WIDE / 2 + (x + .04) * PX), HIGH - round(HIGH / 2 + (z + 4.18) * PX)
        a = np.asarray(im).astype(float); h, w = a.shape[:2]  # soft edges, so no seam shows
        edge = lambda n: np.clip((np.minimum(np.arange(n), np.arange(n)[::-1]) + 1) / 6, 0, 1)
        a[..., 3] *= edge(h)[:, None] * edge(w)[None]
        im = Image.fromarray(a.round().astype('u1'))
    if name.startswith(('doze', 'nap')):
        im.paste((0, 0, 0, 0), (0, round(FEET), im.width, im.height))  # nothing below the floor
    b = im.getchannel('A').point(lambda v: 255 * (v > 3)).getbbox()
    im.crop(b).save(out / f'{name}.webp', quality=88, method=6)
    return name, [round(v * RIG, 2) for v in (left + b[0] - WIDE / 2, top + b[1] - FEET, b[2] - b[0], b[3] - b[1])]
with ThreadPoolExecutor(6) as pool: parts = dict(pool.map(pack, sorted(src.glob('*.png'))))
necks = {k: [round(dx * PX * RIG, 2), round(-dz * PX * RIG, 2), round(np.radians(r), 4)] for k, (dx, dz, r) in json.loads((src / 'anchors.json').read_text()).items()}
assert all(n in parts for n in necks), [n for n in necks if n not in parts]
rows = lambda d: ',\n'.join(f' {json.dumps(k)}: {json.dumps(v)}' for k, v in d.items())
(out / 'parts.js').write_text(f"""// Made by art/parts3d.py, in rig units. PARTS: place and size of each part [x, y, w, h]. NECKS: how far a body moves the neck, and its lean.
'use strict';
const PARTS = {{
{rows(parts)},
}};
const NECKS = {{
{rows(necks)},
}};
""", encoding='utf8', newline='\n')
print(len(parts), 'parts,', sum(f.stat().st_size for f in out.glob('*.webp')) // 1024, 'KB')
