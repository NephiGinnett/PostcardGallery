"""Turn Natural Earth 110m land polygons into a compact equirectangular SVG path set."""
import json, math

W, H = 1000.0, 500.0
LAT_TOP, LAT_BOTTOM = 84.0, -58.0   # drop the empty arctic and Antarctica
MIN_AREA = 1.6                      # square degrees; kills specks
TOLERANCE = 0.45                    # Douglas-Peucker, in degrees


def project(lon, lat):
    return ((lon + 180.0) / 360.0 * W, (90.0 - lat) / 180.0 * H)


def ring_area(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2.0


def perp(p, a, b):
    (px, py), (ax, ay), (bx, by) = p, a, b
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def simplify(pts, tol):
    if len(pts) < 3:
        return pts
    first, last = 0, len(pts) - 1
    keep = {first, last}
    stack = [(first, last)]
    while stack:
        lo, hi = stack.pop()
        worst, wi = 0.0, None
        for i in range(lo + 1, hi):
            d = perp(pts[i], pts[lo], pts[hi])
            if d > worst:
                worst, wi = d, i
        if wi is not None and worst > tol:
            keep.add(wi)
            stack.append((lo, wi))
            stack.append((wi, hi))
    return [pts[i] for i in sorted(keep)]


def to_path(ring):
    out = []
    for i, (lon, lat) in enumerate(ring):
        x, y = project(lon, lat)
        out.append(('M' if i == 0 else 'L') + f'{x:.1f} {y:.1f}')
    return ''.join(out) + 'Z'


data = json.load(open('world.json'))
paths = []
for feature in data['features']:
    # Keep a polygon's rings together in one path so interior rings (the
    # Caspian, say) punch holes under fill-rule: evenodd instead of
    # becoming landmasses of their own.
    subpaths = []
    for ring in feature['geometry']['coordinates']:
        pts = [(lon, lat) for lon, lat in ring
               if LAT_BOTTOM - 8 <= lat <= LAT_TOP + 8]
        if len(pts) < 4 or ring_area(pts) < MIN_AREA:
            continue
        pts = simplify(pts, TOLERANCE)
        if len(pts) < 4:
            continue
        subpaths.append(to_path(pts))
    if subpaths:
        paths.append(''.join(subpaths))

# The visible window: crop the vertical band we actually care about.
top = (90.0 - LAT_TOP) / 180.0 * H
bottom = (90.0 - LAT_BOTTOM) / 180.0 * H
view = f'0 {top:.1f} {W:.0f} {bottom - top:.1f}'

body = ',\n    '.join("'" + p + "'" for p in paths)
js = f"""/* Generated from Natural Earth 1:110m land polygons (public domain),
 * simplified and projected equirectangular. Coarse on purpose — this is a
 * pin map, not an atlas. Regenerate with tools/genmap.py.
 */
window.WorldMap = {{
  width: {W:.0f},
  height: {H:.0f},
  viewBox: '{view}',
  latTop: {LAT_TOP},
  latBottom: {LAT_BOTTOM},
  paths: [
    {body}
  ]
}};
"""
open('/home/user/PostcardGallery/assets/js/worldmap.js', 'w').write(js)
print('rings:', len(paths))
print('bytes:', len(js))
print('viewBox:', view)
