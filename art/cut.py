"""Cuts Adnan out of the character sheets into transparent pictures, each with a matching eyes-closed patch.
Run: python art/cut.py   (needs opencv-python and pillow)
Writes ui/adnan/*.webp and ui/adnan/pics.js, plus art/contact.png to look at."""
import json, os
import cv2, numpy as np
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = HERE + '/../ui/adnan'
UP = 2

# From the light sheets: name: (sheet, box of the picture, box of its eyes-closed copy or None)
POSES = {
 'hoodie': (4, (30, 15, 107, 245), (155, 19, 103, 241)), 'arms': (4, (291, 15, 105, 245), (409, 17, 98, 243)),
 'thinking': (4, (538, 16, 111, 244), (652, 19, 104, 241)), 'thumbs': (4, (782, 15, 123, 244), (905, 21, 115, 239)),
 'cheer': (4, (1288, 13, 122, 247), None),
 'laptop1': (4, (26, 278, 120, 188), (151, 279, 120, 186)), 'laptop2': (4, (290, 279, 122, 186), (414, 283, 119, 183)), 'laptop3': (4, (552, 282, 116, 183), (668, 286, 115, 180)),
 'reading': (4, (20, 480, 118, 186), (138, 488, 115, 178)), 'coffee': (4, (275, 481, 119, 185), (387, 486, 119, 181)), 'phone': (4, (528, 482, 114, 184), (639, 488, 112, 179)),
 'music': (4, (767, 486, 125, 179), (890, 490, 119, 174)), 'gaming1': (4, (1027, 483, 122, 184), (1145, 487, 111, 175)), 'snack': (4, (1280, 480, 123, 188), (1403, 484, 118, 184)),
 'chin': (4, (17, 684, 110, 138), (127, 690, 109, 132)), 'rub': (4, (1283, 840, 121, 168), None), 'yawning': (4, (479, 680, 113, 142), None),
 'doze': (4, (708, 703, 136, 115), None), 'nap': (4, (970, 698, 143, 121), None),
 'love': (4, (275, 846, 111, 162), (396, 851, 110, 157)), 'surprised': (4, (521, 838, 106, 170), (643, 846, 97, 162)), 'puzzled': (4, (766, 848, 99, 160), (883, 854, 100, 154)),
}
# Cut off at the waist on the sheet: where the </> on the hoodie is, in box pixels, to line up the legs of 'cheer'.
CHEST = {'cheer': (69, 133), 'surprised': (71, 123), 'puzzled': (69, 114), 'love': (65, 115), 'rub': (61, 125), 'chin': (66, 116), 'yawning': (62, 120)}
# White gaps enclosed by him, and symbols touching him: rectangles to clear, in sheet pixels (only light or blue parts go).
GAPS = {4: [(1308, 100, 1336, 128), (856, 560, 880, 592), (975, 560, 1000, 592)]}
DROP = {4: [(1382, 846, 1406, 884)]}
# Outfits from the dark sheets have no eyes-closed copy, so they borrow the hoodie's: name: (sheet, x0, y0, x1, y1, eyes)
X, Y = [(1250, 1328), (1340, 1431), (1438, 1533)], [(62, 227), (262, 424), (461, 621), (659, 817)]
FITS = {'shirt': (1, 728, 52, 846, 256, None)}
for i, (n, eyes) in enumerate([('casual', [(39, 51), (61, 48.5)]), ('office', [(48, 51), (69, 48)]), ('formal', None), (None, 0),
        ('tech', [(49, 51.5), (70, 48.5)]), ('winter', [(43, 50), (64, 47.5)]), ('traditional', [(45, 49), (67, 47)]), ('workout', [(48, 48.5), (71, 46.5)]),
        ('travel', None), ('home', [(46, 50), (67, 47)]), ('gaming', [(48, 49), (69, 46.5)])]):
    if n: FITS[n] = (2, X[i % 3][0], Y[i // 3][0], X[i % 3][1], Y[i // 3][1], eyes)  # eyes: only where the glasses are not found
BIG = ['headphones', 'watch']  # transparent already

def largest(fg):
    _, lab, st, _ = cv2.connectedComponentsWithStats(fg.astype(np.uint8))
    return (lab == 1 + np.argmax(st[1:, 4])).astype(np.uint8)

def soften(a, fg):
    """Upscale; pull the edge in a little so no background shows."""
    size = (a.shape[1] * UP, a.shape[0] * UP)
    al = cv2.GaussianBlur(cv2.resize(fg * 255, size, interpolation=cv2.INTER_CUBIC), (0, 0), 1.3).astype(float)
    return np.dstack([cv2.resize(a, size, interpolation=cv2.INTER_LANCZOS4), np.clip((al - 140) * 2.6, 0, 255).astype(np.uint8)])

def background(sheet):
    light = ((sheet.min(2) >= 226) & (sheet.max(2).astype(int) - sheet.min(2) < 14)).astype(np.uint8)
    _, lab, _, _ = cv2.connectedComponentsWithStats(light, connectivity=4)
    edge = np.unique(np.r_[lab[0], lab[-1], lab[:, 0], lab[:, -1]])
    return np.isin(lab, edge[edge > 0])

def cut_light(sheet, bg, box):
    x, y, w, h = box
    P = 3
    y0, x0 = max(0, y - P), max(0, x - P)
    a = sheet[y0:y + h + P, x0:x + w + P]
    fg = ~bg[y0:y + h + P, x0:x + w + P]
    fg[y - y0 + h:] = False
    return soften(a, largest(fg))

def with_legs(im, body, name):
    """Pictures cut off at the waist get the rest of a standing picture, lined up by the logo."""
    (x, y), (bx, by) = [[(v + 3) * UP for v in CHEST[n]] for n in (name, 'cheer')]
    h, w = im.shape[:2]; bh, bw = body.shape[:2]
    left = max(0, bx - x)                    # where the bust goes
    ox, oy = left + x - bx, y - by           # where the standing picture goes
    out = np.zeros((oy + bh, max(left + w, ox + bw), 4), np.uint8)
    end = np.where(im[:, :, 3] > 128)[0].max()
    body = body.copy(); body[:335, :76] = body[:335, 208:] = 0  # his raised sleeves
    out[end - 26:, ox:ox + bw] = body[end - 26 - oy:]
    im = im.copy(); fade = np.clip((end - 8 - np.arange(h)) / 8, 0, 1)
    under = out[:h, left:left + w, 3] > 128  # over his body, drop the outlined edge and blend; hands and elbows keep theirs
    under = np.pad(under, ((0, h - len(under)), (0, 0)))
    im[:, :, 3] = np.where(under, im[:, :, 3] * fade[:, None], im[:, :, 3]).astype(np.uint8)
    part = out[:h, left:left + w]; n = min(h, part.shape[0]); im, part = im[:n], part[:n]
    a = im[:, :, 3:] / 255
    part[:] = np.dstack([im[:, :, :3] * a + part[:, :, :3] * (1 - a), 255 * a + part[:, :, 3:] * (1 - a)]).astype(np.uint8)
    return out

def cut_dark(sheet, box, legs):
    x0, y0, x1, y1 = box
    a = cv2.resize(sheet[y0:y1, x0:x1], None, fx=3, fy=3, interpolation=cv2.INTER_LANCZOS4)
    h, w = a.shape[:2]
    b, g, r = [a[:, :, i].astype(int) for i in range(3)]
    m = np.full((h, w), cv2.GC_PR_FGD, np.uint8)
    m[(r < 30) & (g < 28) & (b < 52)] = cv2.GC_PR_BGD
    m[(r > 95) | (g > 80)] = cv2.GC_FGD
    m[:3] = m[:, :3] = m[:, -3:] = cv2.GC_BGD
    bgm, fgm = np.zeros((1, 65)), np.zeros((1, 65))
    if legs: cv2.grabCut(a, m, (9, 6, w - 18, h - 15), bgm, fgm, 6, cv2.GC_INIT_WITH_RECT)  # black trousers on black
    else: cv2.grabCut(a, m, None, bgm, fgm, 5, cv2.GC_INIT_WITH_MASK)
    fg = largest(cv2.morphologyEx(((m == 1) | (m == 3)).astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))))
    al = cv2.GaussianBlur(cv2.erode(fg, np.ones((3, 3), np.uint8)) * 255, (5, 5), 0)
    return cv2.resize(np.dstack([a, al]), None, fx=UP / 3, fy=UP / 3, interpolation=cv2.INTER_AREA)

def glasses(im):
    """Bounding box of the red frame."""
    b, g, r = [im[:, :, i].astype(int) for i in range(3)]
    red = ((r > 75) & (r - g > 45) & (g < 95) & (b < 95) & (im[:, :, 3] > 200)).astype(np.uint8)
    red[int(im.shape[0] * .75):] = 0
    k = max(3, im.shape[1] // 40)
    _, _, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(red, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8)))
    ok = [s for s in st[1:] if s[2] > s[3] * 1.3]
    x, y, w, h, _ = max(ok, key=lambda s: s[2] * s[3])
    return x, y, w, h

def feather(shape, soft):
    m = np.zeros(shape, np.float32); p = max(2, int(soft * 2)); m[p:-p, p:-p] = 1
    return cv2.GaussianBlur(m, (0, 0), soft)

def lids_from_copy(im, shut, tint=False, frame=None, eyes=None):
    """Line the eyes-closed copy up with the picture and take only the lenses from it."""
    x, y, w, h = frame or glasses(im); sx, sy, sw, sh = glasses(shut)
    p = 8
    M = np.float32([[sw / w, 0, sx - p * sw / w], [0, sh / h, sy - p * sh / h]])
    size = (w + 2 * p, h + 2 * p)
    want = im[y - p:y + h + p, x - p:x + w + p, :3]
    red = lambda q: cv2.GaussianBlur(np.clip(q[:, :, 2].astype(np.float32) - q[:, :, 1], 0, 255), (0, 0), 2)
    full = red(shut)
    try: _, M = cv2.findTransformECC(red(want), full, M, cv2.MOTION_AFFINE, (3, 80, 1e-5), None, 5)
    except cv2.error: pass
    patch = cv2.warpAffine(shut[:, :, :3], M, size, flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    if tint:  # another picture: match its skin
        skin = lambda q: np.median(q[(q[:, :, 2] > 190) & (q[:, :, 1] > 110)].reshape(-1, 3), 0)
        lit = np.clip(patch[:, :, 2:3].astype(np.float32) / 190, 0, 1)
        patch = np.clip(patch + (skin(want) - skin(patch)) * lit, 0, 255).astype(np.uint8)
    seen = cv2.warpAffine(shut[:, :, 3], M, size, flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP) / 255
    if tint:  # only the eyes themselves: frame, hair and cheeks stay his own
        eyes = eyes or [(x + .27 * w, y + .5 * h), (x + .73 * w, y + .5 * h)]
        lean = np.degrees(np.arctan2(eyes[1][1] - eyes[0][1], eyes[1][0] - eyes[0][0])); near = np.zeros(size[::-1], np.float32)
        for ex, ey in eyes: cv2.ellipse(near, (int(ex - x + p), int(ey - y + p)), (int(.19 * w), int(.36 * h)), lean, 0, 360, 1, -1)
        seen = seen * cv2.GaussianBlur(near, (0, 0), 1.5)
    al = feather(size[::-1], 3) * seen * (im[y - p:y + h + p, x - p:x + w + p, 3] / 255)
    return (x - p, y - p), np.dstack([patch, (al * 255).astype(np.uint8)])

def save(name, im): Image.fromarray(cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA)).save(f'{OUT}/{name}.webp', quality=93)

def main():
    os.makedirs(OUT, exist_ok=True)
    sheets = {i: cv2.imread(f'{HERE}/sheet-{i}.webp') for i in (1, 2, 4)}
    bgs = {i: background(sheets[i]) for i in (4,)}
    for i, rects in GAPS.items():
        for x0, y0, x1, y1 in rects: bgs[i][y0:y1, x0:x1] |= cv2.dilate((sheets[i][y0:y1, x0:x1].min(2) > 215).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    for i, rects in DROP.items():
        for x0, y0, x1, y1 in rects: bgs[i][y0:y1, x0:x1] = True
    made = {}
    for name, (s, box, copy) in POSES.items():
        im = cut_light(sheets[s], bgs[s], box)
        if name in CHEST and name != 'cheer': im = with_legs(im, made['cheer'][0], name)
        made[name] = im, lids_from_copy(im, cut_light(sheets[s], bgs[s], copy)) if copy else None
    lend = cut_light(sheets[4], bgs[4], POSES['hoodie'][2])
    for name, (s, *box, eyes) in FITS.items():
        frame = None
        if eyes:  # the frame is about twice as wide as the eyes are apart
            eyes = (ax, ay), (bx, by) = [(x * UP + 16, y * UP + 16) for x, y in eyes]; d = bx - ax
            frame = int((ax + bx) / 2 - d), int((ay + by) / 2 - .42 * d), int(2 * d), int(.84 * d)
        im = cv2.copyMakeBorder(cut_dark(sheets[s], box, name == 'shirt'), 16, 16, 16, 16, cv2.BORDER_CONSTANT)
        made[name] = im, lids_from_copy(im, lend, True, frame, eyes) if name != 'travel' else None  # sunglasses
    for name in BIG:
        im = cv2.imread(f'{HERE}/big-{name}.webp', cv2.IMREAD_UNCHANGED)
        im = cv2.resize(np.where(im[:, :, 3:] < 40, 0, im), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)  # faint smudges around him
        made[name] = im, lids_from_copy(im, lend, True)
    pics = {}
    page = Image.new('RGB', (1800, 1500), '#8fa3b8'); d = ImageDraw.Draw(page); d.rectangle((0, 750, 1800, 1500), fill='#20242c'); x = y = 6; row = 0
    for name, (im, shut) in made.items():
        ys, xs = np.where(im[:, :, 3] > 60)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        im = im[y0:y1, x0:x1]; save(name, im)
        p = pics[name] = {'w': int(x1 - x0), 'h': int(y1 - y0)}
        t = im.copy()
        if shut:
            (sx, sy), patch = shut; sx, sy = int(sx - x0), int(sy - y0); hh, ww = patch.shape[:2]
            cx, cy = max(0, -sx), max(0, -sy); patch = patch[cy:min(hh, t.shape[0] - sy), cx:min(ww, t.shape[1] - sx)]; sx += cx; sy += cy
            save(name + '-shut', patch); hh, ww = patch.shape[:2]
            p['shut'] = [sx, sy, ww, hh]
            f = patch[:, :, 3:] / 255; t[sy:sy + hh, sx:sx + ww, :3] = t[sy:sy + hh, sx:sx + ww, :3] * (1 - f) + patch[:, :, :3] * f
        for v in ([im, t] if shut else [im]):
            q = Image.fromarray(cv2.cvtColor(v, cv2.COLOR_BGRA2RGBA)); k = min(1, 230 / q.height); q = q.resize((int(q.width * k), int(q.height * k)), Image.LANCZOS)
            if x + q.width > 1794: x, y, row = 6, y + row + 16, 0
            page.paste(q, (x, y), q); d.text((x + 4, y + q.height + 1), name, fill='#ff0'); x += q.width + 6; row = max(row, q.height)
    page.save(HERE + '/contact.png')
    with open(OUT + '/pics.js', 'w', encoding='utf8') as f:
        f.write("// Made by art/cut.py: size of each picture, and where its eyes-closed patch goes [x, y, w, h].\n'use strict';\nconst PICS = " + json.dumps(pics, indent=1).replace('"', "'") + ';\n')
main()
