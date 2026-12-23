"""Sheet format JPS1: payload, layout and HTML rendering. One layout function serves printing and reading."""
import struct, html as _html, segno

# ---------- geometry, millimetres on A4 ----------
PAGE_W, PAGE_H = 210.0, 297.0
MARK_D, MARK_HOLE, MARK_PIP = 6.0, 3.4, 1.4   # ring target: black disc, white ring, black centre
MARKS = [(9.0, 9.0), (201.0, 9.0), (201.0, 144.5), (201.0, 280.0), (9.0, 280.0), (9.0, 144.5)]  # TL, TR, MR, BR, BL, ML
QR_X, QR_Y, QR_S = 169.0, 13.0, 28.0
HEAD_RULE_Y = 43.5
COLS = [(13.0, 100.5), (109.5, 197.0)]
TOP_Y, BOTTOM_Y = 47.0, 279.0
PITCH = 8.0          # one row slot
HEAD_SLOT = 9.0      # a group heading: 3 mm air + 6 mm text
BOX = 4.5            # outer edge of a tick box
BOX_BORDER = 0.45
PERSON_PITCH = 17.5
LABEL_GAP = 2.4

FORMAT = 0xA1
T_HEAD, T_BREAK, T_WRITE = 0xF0, 0xF1, 0xF2


def encode(sheet):
    """sheet: {trip:bytes6, rev:bytes3, day:int, page:int, pages:int, id_len:int, tokens:[...]}
    token: ('h',) | ('br',) | ('w',) | ('r', [(id_bytes, qty), ...])"""
    out = bytearray([FORMAT, 1])
    out += sheet['trip'] + sheet['rev'] + struct.pack('>H', sheet['day'])
    out.append((sheet['page'] << 4) | sheet['pages'])
    out.append(sheet['id_len'])
    for t in sheet['tokens']:
        if t[0] == 'h': out.append(T_HEAD)
        elif t[0] == 'br': out.append(T_BREAK)
        elif t[0] == 'w': out.append(T_WRITE)
        else:
            boxes = t[1]
            has_q = any(q != 1 for _, q in boxes)
            out.append((0x10 if has_q else 0) | (0x20 if t[2] else 0) | len(boxes))
            for bid, q in boxes:
                out += bid
                if has_q: out.append(q)
    return bytes(out)


def decode(data):
    if len(data) < 14 or data[0] != FORMAT or data[1] != 1:
        raise ValueError('not a JPS1 code')
    s = {'trip': data[2:8], 'rev': data[8:11], 'day': struct.unpack('>H', data[11:13])[0],
         'page': data[13] >> 4, 'pages': data[13] & 15, 'id_len': data[14], 'tokens': []}
    i, n = 15, s['id_len']
    while i < len(data):
        b = data[i]; i += 1
        if b == T_HEAD: s['tokens'].append(('h',))
        elif b == T_BREAK: s['tokens'].append(('br',))
        elif b == T_WRITE: s['tokens'].append(('w',))
        else:
            k, has_q, person = b & 15, bool(b & 0x10), bool(b & 0x20)
            if k == 0 or b & 0xC0: raise ValueError('bad token')
            boxes = []
            for _ in range(k):
                bid = data[i:i + n]; i += n
                q = 1
                if has_q: q = data[i]; i += 1
                if len(bid) != n: raise ValueError('truncated')
                boxes.append((bid, q))
            s['tokens'].append(('r', boxes, person))
    return s


def layout(tokens):
    """tokens -> elements with positions in mm. The reader calls this with the decoded tokens."""
    els, col, y, row_no, write_no = [], 0, TOP_Y, 0, 0
    for t in tokens:
        if t[0] == 'br':
            col, y = col + 1, TOP_Y
            continue
        x0, x1 = COLS[col]
        if t[0] == 'h':
            els.append({'kind': 'head', 'x': x0, 'y': y, 'w': x1 - x0}); y += HEAD_SLOT
            continue
        yb = y + (PITCH - BOX) / 2
        if t[0] == 'w':
            els.append({'kind': 'write', 'n': write_no, 'x0': x0, 'x1': x1, 'y': y,
                        'boxes': [{'x': x0, 'y': yb, 'id': None, 'q': 1}]})
            write_no += 1
        else:
            boxes = t[1]
            if not t[2]:
                bx = [{'x': x0, 'y': yb, 'id': boxes[0][0], 'q': boxes[0][1]}]
                kind = 'single'
            else:
                k = len(boxes)
                bx = [{'x': x1 - (k - i) * PERSON_PITCH, 'y': yb, 'id': b[0], 'q': b[1]} for i, b in enumerate(boxes)]
                kind = 'multi'
            els.append({'kind': kind, 'row': row_no, 'x0': x0, 'x1': x1, 'y': y, 'boxes': bx})
            row_no += 1
        y += PITCH
    return els


def fits(tokens):
    y, col = TOP_Y, 0
    for t in tokens:
        if t[0] == 'br': col, y = col + 1, TOP_Y; continue
        y += HEAD_SLOT if t[0] == 'h' else PITCH
        if y > BOTTOM_Y + 1e-6 or col > 1: return False
    return True


def qr_svg(payload):
    qr = segno.make(payload, error='m', micro=False, boost_error=False, mode='byte')
    m = [list(r) for r in qr.matrix]
    n = len(m)
    d = ''.join(f'M{x} {y}h1v1h-1z' for y in range(n) for x in range(n) if m[y][x])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}" shape-rendering="crispEdges" '
            f'style="position:absolute;left:{QR_X}mm;top:{QR_Y}mm;width:{QR_S}mm;height:{QR_S}mm"><path d="{d}" fill="#000"/></svg>'), qr.version, n


CSS = """
@page{size:A4;margin:0}html,body{margin:0;padding:0;background:#fff}
.page{position:relative;width:210mm;height:297mm;overflow:hidden;background:#fff;color:#1e2427;font:400 3.9mm/1.3 'Hanken Grotesk',sans-serif;page-break-after:always}
.page *{box-sizing:border-box}
.mk{position:absolute;width:6mm;height:6mm}
.b{position:absolute;width:4.5mm;height:4.5mm;border:.45mm solid #1e2427;border-radius:.8mm}
.t{position:absolute;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:8mm;height:8mm}
.t small{font-size:.85em;color:#334044}
.rule{position:absolute;border-bottom:.15mm solid #b8b9b0;height:0}
.gh{position:absolute;font-weight:700;font-size:4.3mm;line-height:6mm;height:6mm}
.ttl{position:absolute;left:13mm;top:12mm;font:600 8mm/1.1 'Fraunces',serif;white-space:nowrap}
.sub{position:absolute;left:13mm;top:22mm;font-size:3.4mm;color:#334044;white-space:nowrap}
.leg{position:absolute;left:13mm;top:29mm;width:150mm;font-size:2.9mm;line-height:1.38;color:#334044}
.leg b{color:#1e2427}
.hr{position:absolute;left:13mm;width:184mm;border-bottom:.4mm solid #1e2427}
.foot{position:absolute;left:20mm;top:283mm;width:170mm;text-align:center;font-size:2.8mm;color:#334044}
"""
LEGEND = ('<b>Dieses Blatt kann fotografiert werden.</b> Haken oder Kreuz ins Kästchen: eingepackt. '
          'Kästchen ganz ausgemalt: gilt nicht. Name durchgestrichen: brauchen wir nicht. '
          'Erst ein Teil drin: Zahl links vor das Kästchen. Neues unten bei «Noch dazu» aufschreiben. '
          'Die sechs Ringe am Rand und das Muster rechts müssen auf dem Foto sein.')


def page_html(sheet, names, title, sub, fonts_css):
    """names: parallel to tokens: None | heading text | (row name, [person labels]) ; returns (html body fragment, info)"""
    payload = encode(sheet)
    svg, version, modules = qr_svg(payload)
    e = _html.escape
    h = [f'<div class="page">']
    for x, y in MARKS:
        h.append(f'<svg class="mk" viewBox="-3 -3 6 6" style="left:{x - MARK_D / 2}mm;top:{y - MARK_D / 2}mm"><circle r="3" fill="#000"/><circle r="{MARK_HOLE / 2}" fill="#fff"/><circle r="{MARK_PIP / 2}" fill="#000"/></svg>')
    h.append(f'<div class="ttl">{e(title)}</div><div class="sub">{e(sub)}</div><div class="leg">{LEGEND}</div>{svg}')
    h.append(f'<div class="hr" style="top:{HEAD_RULE_Y}mm"></div>')
    els = layout(sheet['tokens'])
    nm = [n for t, n in zip(sheet['tokens'], names) if t[0] != 'br']
    for el, n in zip(els, nm):
        y = el['y']
        if el['kind'] == 'head':
            h.append(f'<div class="gh" style="left:{el["x"]}mm;top:{y + 3}mm">{e(n)}</div>')
            continue
        x0, x1 = el['x0'], el['x1']
        h.append(f'<div class="rule" style="left:{x0}mm;width:{x1 - x0}mm;top:{y + PITCH}mm"></div>')
        for b in el['boxes']:
            h.append(f'<i class="b" style="left:{b["x"]}mm;top:{b["y"]}mm"></i>')
        if el['kind'] == 'single':
            q = el['boxes'][0]['q']
            lab = (f'{q} × ' if q > 1 else '') + e(n[0]) + (f' <small>{e(n[2])}</small>' if len(n) > 2 and n[2] else '')
            lx = x0 + BOX + LABEL_GAP
            h.append(f'<div class="t" style="left:{lx}mm;top:{y}mm;width:{x1 - lx}mm">{lab}</div>')
        elif el['kind'] == 'multi':
            first = el['boxes'][0]['x']
            q = el['boxes'][0]['q']
            lab = (f'{q} × ' if q > 1 else '') + e(n[0])
            h.append(f'<div class="t" style="left:{x0}mm;top:{y}mm;width:{first - 5 - x0}mm">{lab}</div>')
            for b, p in zip(el['boxes'], n[1]):
                lx = b['x'] + BOX + 1.0
                h.append(f'<div class="t" style="left:{lx}mm;top:{y}mm;width:{PERSON_PITCH - BOX - 1.4}mm;font-size:3.6mm">{e(p)}</div>')
    h.append(f'<div class="foot">Seite {sheet["page"]} von {sheet["pages"]}</div></div>')
    return '\n'.join(h), {'bytes': len(payload), 'qr_version': version, 'modules': modules}


def document(bodies, fonts_css):
    return f'<!doctype html><html lang="de"><head><meta charset="utf-8"><style>{fonts_css}{CSS}</style></head><body>' + '\n'.join(bodies) + '</body></html>'
