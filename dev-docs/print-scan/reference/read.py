"""Method (a): no model. Code + corner dots + known box places, ink measured on the straightened page."""
import time, math, itertools
import numpy as np, cv2, zxingcpp
import sheet as S

PX = 10.0  # px per mm of the straightened page
P = dict(  # thresholds; tuned on the tuning set (seed 1), frozen before the evaluation set
    ink=0.11,          # darkness (1 - grey/paper) that counts as ink
    empty_max=0.012,   # inner ink share up to which a box is empty
    tick_min=0.10,     # inner ink share from which a box is marked
    pen_rel=float(__import__('os').environ.get('PEN_REL', '0.5')),  # ink counts as stroke body from this share of the darkest ink in the box
    pen_dark=0.6,      # only ink this dark is a bold pen; a pale pencil scribble keeps all its ink
    void_min=0.85,     # solid ink share (strokes removed) from which a box is blacked out
    void_maybe=0.12,   # solid ink share from which a mark is no longer a clean tick
    tick_extent=2.0,   # mm a mark must span inside the box to be a tick; a dot does not
    frame_min=0.80,    # template score below which the printed frame was not found
    side_ink=0.02,     # ink share in the zone left of a box that flags it
    strike_len=20.0,   # mm of straight line through a name that is a strike-through
    strike_maybe=15.0,
    strike_rel=float(__import__('os').environ.get('STRIKE_REL', '0.55')),  # ink counts for a strike from this share of the print's darkness
    write_ink=0.004,   # ink share on a write-in line that means handwriting
    sharp_min=0.85,    # median frame score below which the whole picture is refused
    qr_err=2.0,        # mm the code may sit off its place before the picture is refused
    marks_min=5,       # ring targets needed: five over-determine the page, so a false one shows
    mark_err=2.0,      # mm a ring may sit off the fitted page before the picture is refused
    core_min=0.08,     # ink share in the middle of the box a tick needs
    flat_min=0.85,     # share of boxes whose frame must be found where printed, else the sheet is not lying flat
    cover_min=0.80,    # share of the frame line that must be dark where the neighbours place it
    near_n=4, near_mm=60.0, near_spread=0.6,  # neighbours that agree within near_spread mm place a box whose frame a mark hides
    frame_off=1.8,     # mm a box may sit off its printed place before it is unsure
)


def _frame_template():
    n, pad, b = int(S.BOX * PX), 5, int(round(S.BOX_BORDER * PX))
    t = np.zeros((n + 2 * pad, n + 2 * pad), np.float32)
    t[pad:pad + n, pad:pad + n] = 1
    t[pad + b:pad + n - b, pad + b:pad + n - b] = 0
    m = np.ones_like(t)
    m[pad + b + 2:pad + n - b - 2, pad + b + 2:pad + n - b - 2] = 0  # the inside is not judged: a tick must not hide the frame
    return cv2.GaussianBlur(t, (0, 0), 1.0), m, pad
FRAME, FRAME_MASK, FRAME_PAD = _frame_template()


def find_code(gray):
    for img in (gray, cv2.resize(gray, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_AREA)):
        f = gray.shape[0] / img.shape[0]
        for binz in (zxingcpp.Binarizer.LocalAverage, zxingcpp.Binarizer.GlobalHistogram):
            for r in zxingcpp.read_barcodes(img, formats=zxingcpp.BarcodeFormat.QRCode, try_rotate=True, try_downscale=True, binarizer=binz):
                if r.valid and r.bytes[:1] == bytes([S.FORMAT]):
                    p = r.position
                    pts = np.array([[p.top_left.x, p.top_left.y], [p.top_right.x, p.top_right.y], [p.bottom_right.x, p.bottom_right.y], [p.bottom_left.x, p.bottom_left.y]], np.float32) * f
                    return bytes(r.bytes), pts
    return None, None


def find_marks(gray, d_px):
    """ring targets of about d_px diameter -> list of centres (full-resolution px). A blob only counts with its white ring and centre."""
    f = min(1.0, 26.0 / d_px)
    small = cv2.resize(gray, None, fx=f, fy=f, interpolation=cv2.INTER_AREA) if f < 1 else gray
    bw = cv2.adaptiveThreshold(small, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 105, 14)
    n, lab, stats, cent = cv2.connectedComponentsWithStats(bw, 8)
    e = d_px * f
    out = []
    for i in range(1, n):
        x, y, w, h, a = stats[i]
        if not (0.6 * e < w < 1.7 * e and 0.6 * e < h < 1.7 * e): continue
        if not (0.6 < w / h < 1.67): continue
        cx, cy, ax, ay = (x + w / 2) / f, (y + h / 2) / f, w / 2 / f, h / 2 / f
        x0, y0 = max(0, int(cx - 1.7 * ax)), max(0, int(cy - 1.7 * ay))
        x1, y1 = min(gray.shape[1], int(cx + 1.7 * ax)), min(gray.shape[0], int(cy + 1.7 * ay))
        p = gray[y0:y1, x0:x1].astype(np.float32)
        yy, xx = np.mgrid[y0:y1, x0:x1]
        r = np.sqrt(((xx - cx) / ax) ** 2 + ((yy - cy) / ay) ** 2)
        pip, ring, disc, paper = p[r < 0.14], p[(r > 0.32) & (r < 0.48)], p[(r > 0.68) & (r < 0.9)], p[(r > 1.25) & (r < 1.6)]
        if min(len(pip), len(ring), len(disc)) == 0 or len(paper) < 40: continue
        pip, ring, disc, paper = pip.mean(), ring.mean(), disc.mean(), np.median(paper)
        if paper < 1: continue
        if (ring - pip) / paper < 0.25 or (ring - disc) / paper < 0.25 or (paper - disc) / paper < 0.3 or abs(ring - paper) / paper > 0.35: continue
        m = (p < (disc + ring) / 2) & (r < 1.15)
        if m.sum() == 0: continue
        out.append((x0 + xx[m].mean() - x0, y0 + yy[m].mean() - y0))
    return [(float(a_), float(b_)) for a_, b_ in out]


def straighten(gray, qr_px):
    """-> (H mm->px, marks used, worst mark residual mm, code offset mm) or a refusal string"""
    s = S.QR_S
    qr_mm = np.array([[S.QR_X, S.QR_Y], [S.QR_X + s, S.QR_Y], [S.QR_X + s, S.QR_Y + s], [S.QR_X, S.QR_Y + s]], np.float32)
    A, _ = cv2.estimateAffinePartial2D(qr_mm, qr_px)  # similarity: only to tell the marks apart
    if A is None: return 'no_marks'
    scale = math.hypot(A[0, 0], A[1, 0])
    found = [d for d in find_marks(gray, S.MARK_D * scale) if cv2.pointPolygonTest(qr_px.reshape(-1, 1, 2), d, True) < -1.5 * scale]  # the code's own eyes are not marks
    pred = [A @ np.array([x, y, 1.0]) for x, y in S.MARKS]
    pairs = {}
    for d in found:
        dist = [math.hypot(d[0] - p[0], d[1] - p[1]) for p in pred]
        k = int(np.argmin(dist))
        if dist[k] < 50 * scale and (k not in pairs or dist[k] < pairs[k][0]): pairs[k] = (dist[k], d)
    def fit(keys):
        mm = np.array([S.MARKS[k] for k in keys], np.float32); px = np.array([pairs[k][1] for k in keys], np.float32)
        H, _ = cv2.findHomography(mm, px, 0)
        if H is None: return None
        back = cv2.perspectiveTransform(px.reshape(-1, 1, 2), np.linalg.inv(H)).reshape(-1, 2)
        return H, float(np.hypot(*(back - mm).T).max())
    keys = sorted(pairs)
    if len(keys) < P['marks_min']: return 'no_marks'
    best = fit(keys)
    if best is None: return 'no_marks'
    if best[1] > P['mark_err'] and len(keys) > P['marks_min']:  # one wrong ring among six: drop the one that does not fit
        for k in keys:
            alt = fit([j for j in keys if j != k])
            if alt and alt[1] < best[1]: best, used = alt, [j for j in keys if j != k]
        keys = used if best[1] <= P['mark_err'] else keys
    if best[1] > P['mark_err']: return 'warped'
    H = best[0]
    back = cv2.perspectiveTransform(qr_px.reshape(-1, 1, 2), np.linalg.inv(H)).reshape(-1, 2)
    return H, len(keys), best[1], float(np.abs(back - qr_mm).max())


def long_lines(ink):
    """straight lines of 45 mm and more, lying along or across the page: folds, printed rules. Half size, a few slopes."""
    h = cv2.resize(ink, None, fx=0.5, fy=0.5, interpolation=cv2.INTER_NEAREST)
    out = np.zeros_like(h)
    L = int(45 * PX / 2)
    for img, back in ((h, lambda m: m), (h.T.copy(), lambda m: m.T)):
        hh, ww = img.shape
        acc = np.zeros_like(img)
        for sl in (-0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03):
            A = np.float32([[1, 0, 0], [sl, 1, -sl * ww / 2]])
            s = cv2.warpAffine(img, A, (ww, hh), flags=cv2.INTER_NEAREST)
            s = cv2.dilate(s, np.ones((3, 1), np.uint8))
            o = cv2.morphologyEx(s, cv2.MORPH_OPEN, np.ones((1, L), np.uint8))
            if o.any():
                o = cv2.dilate(o, np.ones((5, 1), np.uint8))
                acc |= cv2.warpAffine(o, A, (ww, hh), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP)
        out |= back(acc)
    return cv2.resize(out, (ink.shape[1], ink.shape[0]), interpolation=cv2.INTER_NEAREST)


def read(img_bgr, debug=False):
    t0 = time.perf_counter()
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    res = {'status': 'ok', 'boxes': [], 'rows': [], 'writes': [], 'notes': []}
    payload, qr_px = find_code(gray)
    res['t_code'] = time.perf_counter() - t0
    if payload is None:
        res['status'] = 'no_code'; res['ms'] = (time.perf_counter() - t0) * 1000; return res
    try: sh = S.decode(payload)
    except ValueError:
        res['status'] = 'bad_code'; res['ms'] = (time.perf_counter() - t0) * 1000; return res
    res['sheet'] = {'trip': sh['trip'].hex(), 'rev': sh['rev'].hex(), 'page': sh['page'], 'pages': sh['pages'], 'day': sh['day']}
    st = straighten(gray, qr_px)
    if isinstance(st, str):
        res['status'] = st; res['ms'] = (time.perf_counter() - t0) * 1000; return res
    H, ndots, merr, qerr = st
    res['dots'], res['code_off_mm'], res['mark_err_mm'] = ndots, round(qerr, 2), round(merr, 2)
    if qerr > P['qr_err']:
        res['status'] = 'warped'; res['ms'] = (time.perf_counter() - t0) * 1000; return res
    W, Hh = int(S.PAGE_W * PX), int(S.PAGE_H * PX)
    M = H @ np.diag([1 / PX, 1 / PX, 1.0])
    flat = cv2.warpPerspective(gray, M, (W, Hh), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=0)
    seen = cv2.warpPerspective(np.full(gray.shape, 255, np.uint8), M, (W, Hh), flags=cv2.INTER_NEAREST | cv2.WARP_INVERSE_MAP, borderValue=0)
    # paper white: closing wider than any mark, at quarter size
    q = cv2.resize(flat, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    white = cv2.morphologyEx(q, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (21, 21)))
    white = cv2.resize(cv2.GaussianBlur(white, (0, 0), 5), (W, Hh), interpolation=cv2.INTER_LINEAR).astype(np.float32)
    dark = np.clip(1 - flat.astype(np.float32) / np.maximum(white, 1), 0, 1)
    res['paper'] = float(np.median(white[seen > 0]))
    noise = float(np.median(dark[::4, ::4])) * 1.48 + 1e-3
    ink_t = max(P['ink'], 6 * noise)
    ink = (dark > ink_t).astype(np.uint8)
    for mx, my in S.MARKS:  # nobody writes on a ring; it must not count as ink beside a box
        cv2.circle(ink, (int(mx * PX), int(my * PX)), int((S.MARK_D / 2 + 0.9) * PX), 0, -1)
    lines = long_lines(ink)
    ink = ink & (1 - lines)  # folds and the printed rules are not marks
    res['ink_t'] = round(ink_t, 3)
    if ink_t > 0.2 or res['paper'] < 70:
        res['status'] = 'dark'; res['ms'] = (time.perf_counter() - t0) * 1000; return res
    els = S.layout(sh['tokens'])
    scores = []

    def share(x0, y0, x1, y1):
        a, b, c, d = int(round(x0 * PX)), int(round(y0 * PX)), int(round(x1 * PX)), int(round(y1 * PX))
        if a < 0 or b < 0 or c > W or d > Hh or c <= a or d <= b: return None
        if seen[b:d, a:c].min() == 0: return None
        return float(ink[b:d, a:c].mean())

    def one_box(b, multi, at=None):
        win = int(2.0 * PX)
        x, y = int(round(b['x'] * PX)) - FRAME_PAD, int(round(b['y'] * PX)) - FRAME_PAD
        th, tw = FRAME.shape
        if x - win < 0 or y - win < 0 or x + tw + win > W or y + th + win > Hh or seen[y - win:y + th + win, x - win:x + tw + win].min() == 0:
            return {'state': 'unsure', 'why': 'cut', 'fill': None}
        patch = dark[y - win:y + th + win, x - win:x + tw + win]
        r = cv2.matchTemplate(patch, FRAME, cv2.TM_CCORR_NORMED, mask=FRAME_MASK)
        r[~np.isfinite(r)] = 0
        _, sc, _, loc = cv2.minMaxLoc(r)
        dx, dy = (loc[0] - win) / PX, (loc[1] - win) / PX
        if at is None: scores.append(sc)
        else:  # a bold mark crosses the frame: place the box by its neighbours, then ask that the frame line is dark all round
            dx, dy = at
            i, k = int(round(dy * PX)) + win, int(round(dx * PX)) + win
            line = patch[i:i + th, k:k + tw][FRAME > 0.6]
            cover = float((line > ink_t * 0.6).mean())
            if cover < P['cover_min']: return {'state': 'unsure', 'why': 'frame', 'fill': None, 'score': round(float(sc), 2), 'cover': round(cover, 2)}
        if at is not None: pass
        elif sc < P['frame_min'] or abs(loc[0] - win) >= win - 1 or abs(loc[1] - win) >= win - 1:
            return {'state': 'unsure', 'why': 'frame', 'fill': None, 'score': round(float(sc), 2)}
        if at is None and max(abs(dx), abs(dy)) > P['frame_off']:
            return {'state': 'unsure', 'why': 'frame', 'fill': None, 'score': round(float(sc), 2)}
        bx, by = b['x'] + dx, b['y'] + dy
        ins = S.BOX_BORDER + 0.45
        a, b_, c_, d = [int(round(v * PX)) for v in (bx + ins, by + ins, bx + S.BOX - ins, by + S.BOX - ins)]
        inner = ink[b_:d, a:c_]
        fill = float(inner.mean())
        dk = dark[b_:d, a:c_]
        top = float(np.percentile(dk, 98))
        pen = (dk > max(ink_t, P['pen_rel'] * top if top >= P['pen_dark'] else 0)).astype(np.uint8) & inner  # a bold pen's pale rim must not close the gaps between two strokes
        solid = float(cv2.morphologyEx(pen, cv2.MORPH_OPEN, np.ones((17, 17), np.uint8)).mean())  # what is left once strokes are removed
        core = float(inner[5:-5, 5:-5].mean())  # a frame edge that slipped in hugs the rim; a tick crosses the middle
        ys, xs = np.nonzero(inner)
        extent = 0.0 if len(xs) == 0 else max(np.ptp(xs), np.ptp(ys)) / PX  # mm the ink spans inside the box
        left = None if multi else share(bx - 6.0, by - 0.8, bx - 0.7, by + S.BOX + 0.8)
        above = share(bx + 0.3, by - 1.5, bx + S.BOX - 0.3, by - 0.6)
        below = share(bx + 0.3, by + S.BOX + 0.6, bx + S.BOX - 0.3, by + S.BOX + 1.4)
        beside = max(v for v in (left or 0, (above or 0) / 3, (below or 0) / 3))
        o = {'fill': round(fill, 3), 'solid': round(solid, 3), 'extent': round(extent, 2), 'left': None if left is None else round(left, 3), 'beside': round(beside, 3),
             'score': round(float(sc), 2), 'at': (round(bx, 2), round(by, 2)), 'core': round(core, 3), 'top': round(top, 2), 'off': (round(dx, 2), round(dy, 2))}
        if left is not None and left > P['side_ink'] and fill > P['empty_max']: o.update(state='unsure', why='beside')  # writing that runs into the box is not a tick
        elif solid >= P['void_min']: o.update(state='void', why='blacked out')
        elif fill >= P['tick_min'] and extent >= P['tick_extent'] and solid < P['void_maybe'] and fill < 0.85 and core >= P['core_min']: o.update(state='ticked', why='')
        elif fill > P['empty_max']: o.update(state='unsure', why='faint' if solid < P['void_maybe'] else 'scribble')
        elif beside > P['side_ink']: o.update(state='unsure', why='beside')
        else: o.update(state='empty', why='')
        return o

    def written(x0, y0, x1, y1):
        a, b, c, d = int(round(x0 * PX)), int(round(y0 * PX)), int(round(x1 * PX)), int(round(y1 * PX))
        if a < 0 or b < 0 or c > W or d > Hh or seen[b:d, a:c].min() == 0: return None
        z = ink[b:d, a:c]
        rule = cv2.morphologyEx(z, cv2.MORPH_OPEN, np.ones((1, 200), np.uint8))  # the printed line, if the page is not flat
        return float((z & (1 - cv2.dilate(rule, np.ones((5, 1), np.uint8)))).mean())

    def strike(x0, x1, yc):
        a, c = int(x0 * PX), int(x1 * PX)
        b, d = int((yc - 1.7) * PX), int((yc + 1.7) * PX)
        if a < 0 or c > W or b < 0 or d > Hh or c - a < 30: return 0.0
        bd = dark[b:d, a:c] * (1 - lines[b:d, a:c])
        # only ink about as dark as the print counts: blur smears letters into each other, but the smear stays pale
        band = (bd > max(ink_t, P['strike_rel'] * float(np.percentile(bd, 98)))).astype(np.uint8) * 255
        best = 0
        for sl in (-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12):
            Msh = np.float32([[1, 0, 0], [sl, 1, -sl * (c - a) / 2]])
            sb = cv2.warpAffine(band, Msh, (c - a, d - b), flags=cv2.INTER_NEAREST)
            sb = cv2.dilate(sb, np.ones((3, 1), np.uint8))
            op = cv2.morphologyEx(sb, cv2.MORPH_OPEN, np.ones((1, 60), np.uint8))
            cols = op.max(axis=0) > 0
            run = cur = 0
            for v in cols:
                cur = cur + 1 if v else 0
                run = max(run, cur)
            best = max(best, run)
        return best / PX

    for el in els:
        if el['kind'] == 'head': continue
        multi = el['kind'] == 'multi'
        bs = [one_box(b, multi) for b in el['boxes']]
        if el['kind'] == 'write':
            b = el['boxes'][0]
            w = written(b['x'] + S.BOX + 1.5, el['y'] + 0.9, el['x1'], el['y'] + 7.1)
            res['writes'].append({'n': el['n'], 'ink': None if w is None else round(w, 4), 'written': None if w is None else w > P['write_ink'], 'box': bs[0],
                                  'crop': (b['x'] - 1, el['y'] - 1.5, el['x1'], el['y'] + 9.5)})
            continue
        if multi: sx0, sx1 = el['x0'], el['boxes'][0]['x'] - 5
        else: sx0, sx1 = el['boxes'][0]['x'] + S.BOX + S.LABEL_GAP - 1, el['x1']
        sl = strike(sx0, sx1, el['y'] + 4.0)
        skind = 'yes' if sl >= P['strike_len'] else 'maybe' if sl >= P['strike_maybe'] else 'no'
        res['rows'].append({'row': el['row'], 'boxes': bs, 'strike': skind, 'strike_mm': round(sl, 1), 'ids': [b['id'].hex() for b in el['boxes']], 'q': [b['q'] for b in el['boxes']],
                            'crop': (el['x0'] - 7, el['y'] - 1.5, el['x1'] + 1, el['y'] + 9.5)})
    slots = [(r['boxes'], i, b, el['kind'] == 'multi') for r, el in zip(res['rows'], [e for e in els if e['kind'] not in ('head', 'write')]) for i, b in enumerate(el['boxes'])]
    good = [(b['x'], b['y'], *l[i]['off']) for l, i, b, _ in slots if l[i].get('off')]
    res['rescued'] = 0
    for l, i, b, multi in slots:
        if l[i].get('why') != 'frame': continue
        near = sorted(good, key=lambda g: math.hypot(g[0] - b['x'], g[1] - b['y']))[:P['near_n']]
        if len(near) < P['near_n'] or math.hypot(near[-1][0] - b['x'], near[-1][1] - b['y']) > P['near_mm']: continue
        if max(np.ptp([g[2] for g in near]), np.ptp([g[3] for g in near])) > P['near_spread']: continue
        l[i] = one_box(b, multi, (float(np.median([g[2] for g in near])), float(np.median([g[3] for g in near]))))
        res['rescued'] += l[i].get('why') != 'frame'
    sharp = float(np.median(scores)) if scores else 0.0
    res['sharp'] = round(sharp, 2)
    allb = [b for r in res['rows'] for b in r['boxes']] + [w['box'] for w in res['writes']]
    lost = sum(b.get('why') == 'frame' for b in allb)
    res['frames_lost'] = lost
    if sharp < P['sharp_min']: res['status'] = 'blurred'
    elif allb and 1 - lost / len(allb) < P['flat_min']: res['status'] = 'not_flat'
    res['ms'] = (time.perf_counter() - t0) * 1000
    if debug: res['_flat'], res['_dark'] = flat, dark
    return res
