# Draws the "diff attribution" sketches as SVG: python3 diff-attribution.py <out dir>
# Whose change is it: ways to draw a diff by person, the awkward cases, how it ties to the History panel,
# and the same thing further out. Follows history-panel.py (the sentences, the track, the people's colours).
import html, random, sys, textwrap
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
W = 1600
GROUND, SURFACE, FIELD = "#efede6", "#ffffff", "#faf9f6"
INK, SECOND, MUTED, FAINT = "#1f1e1d", "#5f5e5a", "#8a8883", "#b9b6ae"
EDGE, HOVER, PRESSED = "#e2dfd7", "#edebe5", "#e3e0d8"
NOTE = "#c2410c"
GOOD, BAD = "#2f7d4f", "#b42318"
ADD_BG, DEL_BG, DEL_MARK = "#dcfce7", "#fee2e2", "#ef4444"   # as the diff extension has them now
SANS = "'PT Sans', 'Fira Sans', 'Segoe UI', system-ui, -apple-system, Helvetica, Arial, sans-serif"
MONO = "'PT Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace"

P, C, M = "paul", "chee", "mimi"
PEOPLE = {P: ("P", "#b8860b", "Paul"), C: ("C", "#1f9d76", "Chee"), M: ("M", "#c2378a", "Mimi"),
          "unknown": ("?", MUTED, "Someone")}

class S:
    def __init__(s, h): s.o = []; s.h = h
    def add(s, x): s.o.append(x)
    def rect(s, x, y, w, h, fill="none", stroke="none", rx=0, sw=1, op=None, dash=None):
        o = f' opacity="{op}"' if op else ""
        if dash: o += f' stroke-dasharray="{dash}"'
        s.add(f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{o}/>')
    def line(s, x1, y1, x2, y2, stroke=EDGE, sw=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        s.add(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def circle(s, x, y, r, fill="none", stroke="none", sw=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        s.add(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def text(s, x, y, t, size=13, fill=INK, weight=400, anchor="start", italic=False):
        a = ' font-style="italic"' if italic else ""
        s.add(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}"{a}>{html.escape(t)}</text>')
    def path(s, d, stroke=INK, fill="none", sw=1.2, dash=None):
        da = f' stroke-dasharray="{dash}"' if dash else ""
        s.add(f'<path d="{d}" stroke="{stroke}" fill="{fill}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"{da}/>')
    def out(s):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {s.h}" width="{W}" height="{s.h}" font-family="{SANS}">'
                + "".join(s.o) + "</svg>")

def tw(t, size): return len(t) * size * 0.52

def marker(s, n, x, y):
    s.circle(x, y, 10, fill=NOTE, stroke="#fff", sw=1.5)
    s.text(x, y + 4, str(n), 11.5, "#fff", 700, "middle")

def page(h, title, sub):
    s = S(h)
    s.rect(0, 0, W, h, fill=GROUND)
    s.text(32, 46, title, 21, INK, 700)
    s.text(32, 70, sub, 13.5, SECOND)
    return s

def notes(s, y, items, x=24, width=W - 48):
    colw = width / len(items)
    for i, (n, t) in enumerate(items):
        nx = x + i * colw
        marker(s, n, nx + 10, y)
        for j, ln in enumerate(textwrap.wrap(t, int((colw - 56) / 6.4))):
            s.text(nx + 30, y + 4 + j * 18, ln, 13, INK)

def para(s, x, y, t, chars, size=12.5, fill=SECOND, lh=17):
    lines = textwrap.wrap(t, chars)
    for j, ln in enumerate(lines):
        s.text(x, y + j * lh, ln, size, fill)
    return y + len(lines) * lh

def disc(s, x, y, initial, color, r=8):
    s.circle(x, y, r + 1.5, fill=SURFACE)
    s.circle(x, y, r, fill=color)
    s.text(x, y + r * 0.42, initial, r * 1.15, "#fff", 700, "middle")

def face(s, x, y, who, r=8, faint=False):
    initial, color, _ = PEOPLE[who]
    disc(s, x, y, initial, FAINT if faint else color, r)

def faces(s, left, y, whos, r=7):
    step = r * 1.45
    for i, who in enumerate(whos):
        face(s, left + r + i * step, y, who, r)
    return r * 2 + step * (len(whos) - 1)

def frame(s, x, y, w, h, caption, heading=None, fill=FIELD):
    if caption: s.text(x + 2, y - 12, caption, 13, SECOND, 700)
    s.rect(x, y, w, h, fill=fill, stroke=EDGE, rx=10)
    if heading: s.text(x + 16, y + 28, heading, 13, INK, 700)

def proscons(s, xs, y0, items, chars=50):
    for i, points in enumerate(items):
        y = y0
        for sign, t in points:
            s.text(xs[i] + 4, y, sign, 13, GOOD if sign == "+" else BAD, 700)
            y = para(s, xs[i] + 20, y, t, chars, 12.5, INK, 17) + 4

def pointer(s, x, y):
    """The mouse."""
    s.path(f"M{x},{y} l0,15 l4,-3.6 l2.6,5.8 l2.2,-1 l-2.6,-5.6 l5.4,0 Z", stroke=SURFACE, fill=INK, sw=1.2)

def popcard(s, x, y, w, rows, foot=None):
    """What a hover or a click brings up: a face and a line each, and maybe a link under them."""
    h = 14 + 34 * len(rows) + (24 if foot else 0)
    s.rect(x + 2, y + 3, w, h, fill=INK, rx=8, op=0.10)
    s.rect(x, y, w, h, fill=SURFACE, stroke=FAINT, rx=8)
    for i, (who, strong, rest) in enumerate(rows):
        ry = y + 26 + i * 34
        face(s, x + 20, ry - 3, who, 8, faint=i > 0)
        s.text(x + 36, ry - 4, strong, 12, INK if i == 0 else SECOND, 700 if i == 0 else 400)
        s.text(x + 36, ry + 11, rest, 10.5, MUTED)
    if foot:
        fy = y + h - 14
        s.line(x + 10, fy - 15, x + w - 10, fy - 15, EDGE)
        s.text(x + 14, fy, foot, 11, SECOND, 700)
    return h

# ------------------------------------------------------------------ a document, and a diff of it
CS, CW, LH = 11, 6.6, 20          # the document's type: size, a character's width, a line's height
PAD = 36                          # line numbers and the gutter, before the text

def mono(s, x, y, t, fill=INK, size=CS, weight=400):
    if not t: return
    s.add(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" font-weight="{weight}" font-family="{MONO}" '
          f'xml:space="preserve" textLength="{len(t) * size * 0.6:.1f}" lengthAdjust="spacingAndGlyphs">{html.escape(t)}</text>')

# analysis.py across the picked range. A line is its pieces: (text, " " | "+" | "-", who).
# For a removal, who can be (who removed it, who wrote it), and who removed it can be two people.
DOC = [
    [("def split(visits, config):", " ", None)],
    [('    """Hold out the last weeks."""', "+", M)],
    [('    cutoff = config["', " ", None), ("cutoff", "-", C), ("test_start", "+", C), ('"]', " ", None)],
    [("    visits = visits[visits.arrival.notna()]", "+", P)],
    [("    train = visits[visits.arrival < cutoff]", " ", None)],
    [("    test = visits[visits.arrival >= cutoff]", " ", None)],
    [("    print(len(train), len(test))", "-", (P, M))],
    [("    return train, test", " ", None)],
    [],
    [("def beds_in_ed(visits", " ", None), (', freq="', "+", P), ("1h", "+", C), ('"', "+", P), ("):", " ", None)],
    [("    counts = visits.resample(", " ", None), ('"1h"', "-", P), ("freq", "+", P), (").size()", " ", None)],
    [("    return counts", " ", None), (".rolling(4).mean()", "+", M)],
]
COUNTS = [(P, 4), (C, 2), (M, 2)]
# Which of those pieces each history sentence made.
TODAY = {(2, 1), (2, 2), (9, 1), (9, 2), (9, 3), (10, 1), (10, 2)}
YESTERDAY = {(1, 0), (3, 0), (6, 0), (11, 1)}

def color_of(who):
    return PEOPLE[who][1] if who in PEOPLE else MUTED

def code(s, x, y, lines, mode="tint", dim=None, numbers=True, start=1):
    """A document with its changes marked. mode: now (green, and a red mark), tint (the person's colour),
    under (green and red, underlined by person), gutter (green and red, a bar per person per line).
    dim(i, j, who): is this piece somebody else's just now, and drawn grey. Returns where each piece is."""
    pos = {}
    for i, segs in enumerate(lines):
        ly = y + i * LH
        base = ly + 14
        if numbers: mono(s, x + 18 - len(str(start + i)) * 5.7, base, str(start + i), FAINT, 9.5)
        cx = x + (PAD if numbers else 0)
        line_who = []
        for j, seg in enumerate(segs):
            t, kind, who = seg[:3]
            op = seg[3] if len(seg) > 3 else None
            by = who[0] if isinstance(who, tuple) else who
            by = by if isinstance(by, tuple) else (by,)
            w = len(t) * CW
            grey = bool(dim and kind != " " and dim(i, j, by[0]))
            cols = [FAINT if grey else color_of(b) for b in by]
            if kind != " ":
                for b in by:
                    if b not in line_who: line_who.append(b)
            if kind == " ":
                mono(s, cx, base, t)
            elif mode == "now":
                if kind == "+":
                    s.rect(cx, ly + 2, w, LH - 4, fill=ADD_BG, rx=2)
                    mono(s, cx, base, t)
                else:
                    s.rect(cx + 1.5, ly + 4, 6, 12, fill="#fef2f2", stroke=DEL_MARK, rx=2)
                    w = 9
            elif mode == "tint":
                if kind == "+":
                    s.rect(cx, ly + 2, w, LH - 4, fill=cols[0], rx=2, op=op or (0.16 if grey else 0.26))
                    mono(s, cx, base, t)
                else:
                    s.rect(cx, ly + 2, w, LH - 4, fill=cols[0], rx=2, op=0.07)
                    mono(s, cx, base, t, MUTED)
                    if len(cols) == 1: s.line(cx, base - 3.5, cx + w, base - 3.5, cols[0], 1.6)
                    else:
                        s.line(cx, base - 6, cx + w, base - 6, cols[0], 1.6)
                        s.line(cx, base - 1.5, cx + w, base - 1.5, cols[1], 1.6)
            else:
                s.rect(cx, ly + 2, w, LH - 4, fill=ADD_BG if kind == "+" else DEL_BG, rx=2)
                mono(s, cx, base, t, INK if kind == "+" else MUTED)
                if kind == "-": s.line(cx, base - 3.5, cx + w, base - 3.5, DEL_MARK, 1)
                if mode == "under": s.rect(cx + 0.5, ly + LH - 3.5, w - 1, 2.5, fill=cols[0], rx=1)
            pos[(i, j)] = (cx, cx + w, ly)
            cx += w
        if mode == "gutter":
            for k, b in enumerate(line_who):
                s.rect(x + 23 + k * 5, ly + 1, 3.5, LH - 2, fill=color_of(b), rx=1.5)
    return pos

def ring(s, pos, keys):
    for k in keys:
        x0, x1, ly = pos[k]
        s.rect(x0 - 1.5, ly + 0.5, x1 - x0 + 3, LH - 1, stroke=INK, rx=3, sw=1.3)

def chips(s, right, y, items, solo=None):
    """The key, and the filter: a face, a name and a count each, ending at `right`. Returns where each is."""
    ws = [44 + tw(f"{PEOPLE[w][2]}{n}", 11.5) for w, n in items]
    x = right - sum(ws) - 6 * (len(items) - 1)
    at = {}
    for (who, n), w in zip(items, ws):
        on, off = solo == who, bool(solo) and solo != who
        s.rect(x, y - 11, w, 22, fill=PRESSED if on else SURFACE, stroke=INK if on else EDGE, rx=11, sw=1.4 if on else 1)
        face(s, x + 12, y, who, 6.5, faint=off)
        name = PEOPLE[who][2]
        s.add(f'<text x="{x + 23:.1f}" y="{y + 4}" font-size="11.5" fill="{FAINT if off else INK}" font-weight="{700 if on else 400}">'
              f'{name}<tspan dx="5" font-weight="400" fill="{FAINT if off else MUTED}">{n}</tspan></text>')
        at[who] = (x, w)
        x += w + 6
    return at

# ------------------------------------------------------------------ 1: four ways
def ways():
    H = 700
    s = page(H, "Whose change is it: the diff as it is, and three ways to draw it by person",
             "analysis.py, compared across a range in which Paul, Chee and Mimi all changed it. The same diff in each.")
    PW, PH, PY = 366, 306, 124
    xs = [32 + i * (PW + 24) for i in range(4)]
    panels = [("Now · Added and removed, nobody’s", "now"), ("A · The colour is who", "tint"),
              ("B · The colour is what, the underline is who", "under"), ("C · The colour is what, the gutter is who", "gutter")]
    for x, (caption, mode) in zip(xs, panels):
        frame(s, x, PY, PW, PH, caption, "analysis.py", SURFACE)
        s.line(x + 1, PY + 44, x + PW - 1, PY + 44, EDGE)
        if mode == "now":
            mono(s, x + PW - 16 - 5 * 6.6, PY + 28, "+5 −3", MUTED)
        else:
            chips(s, x + PW - 12, PY + 23, COUNTS)
        pos = code(s, x + 4, PY + 54, DOC, mode)
        if mode == "now": marker(s, 1, pos[(6, 0)][1] + 16, pos[(6, 0)][2] + 10)
        if mode == "tint": marker(s, 2, pos[(6, 0)][1] + 16, pos[(6, 0)][2] + 10)
        if mode == "under": marker(s, 3, pos[(9, 4)][1] + 16, pos[(9, 4)][2] + 10)
        if mode == "gutter": marker(s, 4, x + 4, pos[(9, 0)][2] + 10)
    proscons(s, xs, PY + PH + 30, [
        [("+", "Added and removed read at a glance."), ("−", "Nothing says who."),
         ("−", "A removal is a mark: its text only shows on hover.")],
        [("+", "Who is the first thing you see, down to the word."),
         ("−", "Added or removed is carried by the strike alone."),
         ("−", "People’s colours have to keep clear of green, red, and the two versions’ blue and purple.")],
        [("+", "Green and red stay: nothing to relearn."), ("+", "Still exact within a line."),
         ("−", "Two colours on every change. Busy where a paragraph was heavily worked.")],
        [("+", "The quietest: the text is drawn as now, and the gutter reads like blame."),
         ("−", "A line is as fine as it gets. Which words in it are whose is lost.")],
    ])
    notes(s, 596, [
        (1, "Today a diff knows added from removed and nothing more. Here Paul removed a line Mimi wrote; all there is to see is a red mark."),
        (2, "Each change in its person’s colour: filled where they added, struck through where they removed. The faces along the top are the key, with how many changes each made."),
        (3, "Line 10 has two people in it: Paul added the parameter, Chee changed its value. Under the green, two underlines."),
        (4, "The same line in the gutter is two bars. It says both of them touched the line, and no more than that."),
    ])
    return s.out()

# ------------------------------------------------------------------ 2: the awkward cases
def cases():
    H = 840
    s = page(H, "The awkward cases, drawn with colour as who (A)",
             "Where “whose change is it” has more than one answer, or none. Each is something the diff has to carry before the UI can draw it.")
    CWD, CH, CY = 496, 268, 112
    xs = [32 + i * (CWD + 24) for i in range(3)]
    PRINT = "    print(len(train), len(test))"

    def card(i, title, body):
        x, y = xs[i % 3], CY + (i // 3) * (CH + 20)
        s.rect(x, y, CWD, CH, fill=SURFACE, stroke=EDGE, rx=10)
        marker(s, i + 1, x + 24, y + 26)
        s.text(x + 44, y + 31, title, 14.5, INK, 700)
        lines = textwrap.wrap(body, 74)
        para(s, x + 20, y + CH - 14 - 17 * (len(lines) - 1), body, 74, 12.5, SECOND, 17)
        return x + 20, y + 52

    x, y = card(0, "A removal has two people",
                "The strike is in the remover’s colour: it’s their change. Who wrote what’s gone is a second fact, kept for the hover. A review wants both: “Paul cut Mimi’s line”.")
    pos = code(s, x, y, [[(PRINT, "-", (P, M))]], numbers=False)
    pointer(s, pos[(0, 0)][0] + 120, y + 12)
    popcard(s, x + 110, y + 34, 250, [(P, "Paul removed this", "today, 14:31"), (M, "Mimi wrote it", "Tuesday, 10:14")])

    x, y = card(1, "Two people removed the same thing",
                "On two drafts, Paul and Chee each deleted this line. Merged, it’s one removal with two people: two strikes, and both faces on the hover. Neither of them is “the” remover.")
    pos = code(s, x, y, [[(PRINT, "-", ((P, C), M))]], numbers=False)
    fw = faces(s, pos[(0, 0)][1] + 14, y + 10, [P, C], 7)
    s.text(pos[(0, 0)][1] + 14 + fw + 8, y + 14, "both removed it", 11.5, MUTED)
    by = y + 44
    for k, (who, label) in enumerate(((P, "Main"), (C, "Hold-out split"))):
        ry = by + k * 30
        face(s, x + 8, ry + 10, who, 7)
        s.text(x + 22, ry + 14, f"on {label}", 11.5, SECOND)
        code(s, x + 130, ry, [[(PRINT.strip(), "-", (who, M))]], numbers=False)

    x, y = card(2, "Changed again inside the range",
                "The diff shows what survived: the parameter is Paul’s, its value is Chee’s. Paul’s “15min” was in neither version, so it’s nowhere, until the entry is opened finer in the History panel.")
    code(s, x, y, [DOC[9]], numbers=False)
    for k, (who, when, what, piece) in enumerate(((P, "14:05", "Paul adds", ', freq="15min"'), (C, "14:22", "Chee makes it", '"1h"'))):
        ry = y + 40 + k * 26
        face(s, x + 8, ry + 10, who, 7)
        s.text(x + 22, ry + 14, f"{when}  {what}", 11.5, SECOND)
        cx = x + 22 + tw(f"{when}  {what}", 11.5) + 10
        s.rect(cx - 3, ry + 1, len(piece) * CW + 6, 18, fill=color_of(who), rx=2, op=0.2)
        mono(s, cx, ry + 14, piece)

    x, y = card(3, "Nobody we can name",
                "Changes from before authors were recorded, from a device that never signed in, or from a script or an import. Grey, and named by what is known, so it never looks like one of the people.")
    code(s, x, y, [[("    visits = load(config[\"path\"])", "+", "unknown")], [("    visits = visits.sort_values(\"arrival\")", "+", "unknown")]], numbers=False)
    for k, (initial, label) in enumerate((("?", "Someone, not signed in"), ("i", "pushwork import, 12 Nov"))):
        disc(s, x + 8, y + 62 + k * 24, initial, MUTED, 7)
        s.text(x + 22, y + 66 + k * 24, label, 11.5, SECOND)

    x, y = card(4, "More people than colours",
                "Colours go to whoever changed most in this diff. Everyone else shares grey until picked, and then takes a colour. Past five or six, colours stop being tellable apart beside green, red, blue and purple.")
    code(s, x, y, [[("    weeks = config[\"test_weeks\"]", "+", P)], [("    assert weeks > 0", "+", "other")],
                   [("    cutoff = last - weeks * WEEK", "+", C)], [("    log.info(\"cutoff %s\", cutoff)", "+", "other")]], numbers=False)
    fx = x + 300
    for k, who in enumerate((P, C, M)): face(s, fx + k * 20, y + 12, who, 8)
    for k, initial in enumerate("AJKR"): disc(s, fx + 60 + k * 20, y + 12, initial, FAINT, 8)
    s.text(fx - 8, y + 40, "three in colour, four in grey", 11, MUTED, italic=True)

    x, y = card(5, "Moved text looks like the mover wrote it",
                "Automerge has no move. Cut and paste is Paul removing Chee’s line, and Paul adding one. Chee’s authorship ends at the cut. Saying “moved by Paul” means matching what was removed against what was added.")
    line = '    cutoff = config["test_start"]'
    pos = code(s, x + 6, y, [[(line, "-", (P, C))], [("    visits = visits[visits.arrival.notna()]", " ", None)], [(line, "+", P)]], numbers=False)
    s.text(pos[(0, 0)][1] + 12, y + 14, "Chee wrote this", 11.5, MUTED, italic=True)
    s.text(pos[(2, 0)][1] + 12, y + 54, "the same words, now Paul’s", 11.5, MUTED, italic=True)
    ax = x + 12
    s.path(f"M{ax + 14},{y + 10} H{ax} V{y + 50} H{ax + 14} M{ax + 9},{y + 46} L{ax + 14},{y + 50} L{ax + 9},{y + 54}", stroke=MUTED, sw=1.3, dash="3 3")

    # what the diff has to carry
    FY = CY + 2 * CH + 20 + 34
    s.text(32, FY, "What the diff has to carry for these", 15, INK, 700)
    s.text(32, FY + 22, "All three are in the document already: every piece of text and every removal is an operation with its actor. Automerge’s diff drops them as it builds patches.", 12.5, SECOND)
    items = [("Who made each change", "the operation’s actor, and the author that actor belongs to (1, 2, 4, 5)"),
             ("For a removal, who wrote what went", "the removed operation’s own actor (1, 6)"),
             ("Which change it was part of", "so a mark in the document can point at its sentence in the History panel (3)")]
    for i, (t, sub) in enumerate(items):
        x = 32 + i * (CWD + 24)
        s.rect(x, FY + 40, CWD, 58, fill=FIELD, stroke=EDGE, rx=8)
        s.text(x + 16, FY + 63, t, 13, INK, 700)
        s.text(x + 16, FY + 82, sub, 12, SECOND)
    return s.out()

# ------------------------------------------------------------------ 3: with the History panel
def sentence_list(s, x, y, w, rows):
    """history-panel.py's sentences (design D), as far as these sheets need them."""
    tops = []
    for r in rows:
        tops.append(y)
        muted = r.get("muted")
        if r.get("k") == "day":
            s.text(x + 16, y + 14, r["t"].upper(), 10.5, FAINT if muted else MUTED, 700)
            y += 22
            continue
        lines = textwrap.wrap(r["t"], r.get("wrap", 32), break_long_words=False)
        h = 20 + 17 * len(lines)
        if r.get("sel"): s.rect(x + 6, y, w - 12, h, fill=PRESSED, rx=6)
        elif r.get("hover"): s.rect(x + 6, y, w - 12, h, fill=HOVER, rx=6)
        if r.get("edge"): s.rect(x + 8, y + 4, 3.5, h - 8, fill=r["edge"], rx=1.75)
        who, fx = r["who"], x + 18
        if len(who) == 1: face(s, fx + 10, y + 19, who[0], 10, muted)
        else:
            face(s, fx + 7, y + 15, who[0], 8, muted or who[0] in r.get("faint", ()))
            face(s, fx + 15, y + 24, who[1], 8, muted or who[1] in r.get("faint", ()))
        for j, ln in enumerate(lines):
            s.text(x + 48, y + 22 + j * 17, ln, 12.5, FAINT if muted else INK)
        s.text(x + w - 16, y + 22, r["time"], 10.5, FAINT if muted else MUTED, 400, "end")
        y += h + 4
    return y, tops

def track(s, x, top, bottom, right, labels):
    """The picked range, as history-panel.py sheet 5 has it: dark between two small dots, each with its time."""
    s.line(x, top, x, bottom, INK, 2.5)
    for y, label in zip((top, bottom), labels):
        s.line(x, y, x + 30, y, INK, 1.4)
        s.line(x + 30, y, right - tw(label, 10.5) - 12, y, FAINT, 1, "2 3")
        s.rect(right - tw(label, 10.5) - 8, y - 8, tw(label, 10.5) + 8, 16, fill=FIELD)
        s.text(right, y + 4, label, 10.5, SECOND, 700, "end")
        s.circle(x, y, 4, fill=INK, stroke=FIELD, sw=1.5)

def together():
    H = 1040
    s = page(H, "With the History panel: the people, the sentences and the changes all point at each other",
             "The range picked in the panel is what the document’s diff shows. Colour is who (A). A face filters by person, a sentence by stretch of work, and a change leads back to its sentence.")
    FW, FH, HW = 756, 356, 330
    spots = [(32, 124), (32 + FW + 24, 124), (32, 124 + FH + 50), (32 + FW + 24, 124 + FH + 50)]

    def state(i, caption, solo=None, hover=None, clicked=None):
        x, y = spots[i]
        s.text(x + 2, y - 12, caption, 13, SECOND, 700)
        s.rect(x, y, FW, FH, fill=FIELD, stroke=EDGE, rx=10)
        s.add(f'<path d="M{x + HW},{y + 0.5} H{x + FW - 10} a10,10 0 0 1 10,10 V{y + FH - 10.5} a10,10 0 0 1 -10,10 H{x + HW} Z" fill="{SURFACE}" stroke="{EDGE}"/>')
        s.text(x + 16, y + 28, "History", 13, INK, 700)
        gone = lambda whos: bool(solo) and solo not in whos
        rows = [
            dict(k="day", t="Today"),
            dict(t="Paul changed analysis.py", who=[P], time="now", muted=gone([P])),
            dict(t="Paul and Chee changed analysis.py and config.yaml", who=[P, C], time="14:02", muted=gone([P, C]),
                 faint=[P] if solo == C else [], sel=clicked == "today", edge=color_of(C) if clicked == "today" else None),
            dict(t="Mimi changed beds_in_ed.png and make_figures.py", who=[M], time="11:10", muted=True),
            dict(k="day", t="Yesterday"),
            dict(t="Paul changed config.yaml", who=[P], time="17:05", muted=True),
            dict(t="Paul and Mimi changed analysis.py, make_figures.py +2", who=[P, M], time="15:00", muted=gone([P, M]),
                 hover=hover == "yesterday"),
        ]
        mark = len(s.o)
        end, tops = sentence_list(s, x + 14, y + 44, HW - 14, rows)
        s.o.insert(mark, f'<line x1="{x + 14}" y1="{y + 60}" x2="{x + 14}" y2="{y + FH - 16}" stroke="{EDGE}" stroke-width="2"/>')
        track(s, x + 14, tops[2] - 2, end - 2, x + HW - 14, ("14:40", "15:00"))
        dx = x + HW
        s.text(dx + 16, y + 28, "analysis.py", 13, INK, 700)
        s.line(dx, y + 44, x + FW, y + 44, EDGE)
        at = chips(s, x + FW - 12, y + 23, COUNTS, solo)
        dim = None
        if solo: dim = lambda i_, j, who: who != solo
        if hover == "yesterday": dim = lambda i_, j, who: (i_, j) not in YESTERDAY
        pos = code(s, dx + 4, y + 54, DOC, "tint", dim)
        return x, y, tops, pos, at, dx

    x, y, tops, pos, at, dx = state(0, "1 · Everyone")
    marker(s, 1, x + HW, tops[3] + 30)

    x, y, tops, pos, at, dx = state(1, "2 · A face picked: only Chee’s", solo=C)
    cx, cw = at[C]
    pointer(s, cx + cw - 16, y + 26)
    marker(s, 2, x + FW, y + 23)

    x, y, tops, pos, at, dx = state(2, "3 · A sentence hovered: only what it did", hover="yesterday")
    pointer(s, x + 250, tops[6] + 30)
    ring(s, pos, YESTERDAY)
    marker(s, 3, x + HW + 2, tops[6] + 28)

    x, y, tops, pos, at, dx = state(3, "4 · A change clicked: who, when, and its sentence", clicked="today")
    ring(s, pos, [(9, 2)])
    x0, x1, ly = pos[(9, 2)]
    pointer(s, x1 - 4, ly + 12)
    popcard(s, x0 - 150, ly + 30, 310, [(C, "Chee changed this", "today, 14:22 · part of “Paul and Chee changed…”")], "Show just this edit  →")
    marker(s, 4, x0 + 160, ly + 30)

    notes(s, 940, [
        (1, "Looking at one document, the sentences that didn’t touch it fade. The faces over it are the key: who changed it in this range, and how many changes each."),
        (2, "Picking a face keeps that person’s changes in colour and greys everyone else’s. They’re still changes, just not theirs. The history fades to match."),
        (3, "Hovering a sentence does the same by stretch of work: what Paul and Mimi did yesterday afternoon lights up, in both their colours."),
        (4, "The other way round: clicking a change says who and when, and marks the sentence it belongs to. From there, down to the one edit (History sheet 3)."),
    ])
    return s.out()

# ------------------------------------------------------------------ 4: further out
def further():
    H = 810
    s = page(H, "Further out: the same attribution before you read a line",
             "Four places it could show up besides the text itself. They aren’t alternatives: each answers a different question.")
    PW, PH, PY = 366, 400, 124
    xs = [32 + i * (PW + 24) for i in range(4)]

    # A: the scrollbar
    x = xs[0]
    frame(s, x, PY, PW, PH, "A · Marks down the scrollbar", "analysis.py", SURFACE)
    s.line(x + 1, PY + 44, x + PW - 1, PY + 44, EDGE)
    chips(s, x + PW - 12, PY + 23, COUNTS)
    rnd = random.Random(7)
    total, shown = 96, 24
    changed = {2: M, 4: C, 5: P, 11: P, 12: P, 17: C, 21: M, 30: P, 31: P, 44: M, 45: M, 46: M, 58: C, 70: P, 83: C, 84: P}
    for i in range(shown):
        ly = PY + 58 + i * 13.6
        indent = rnd.choice([0, 20, 20, 40])
        w = 0 if i in (8, 15) else rnd.randint(70, 230)
        if i in changed:
            s.rect(x + 20 + indent, ly, w, 7, fill=color_of(changed[i]), rx=2, op=0.5)
        elif w: s.rect(x + 20 + indent, ly, w, 7, fill=EDGE, rx=2)
    tx, ty0, ty1 = x + PW - 16, PY + 54, PY + PH - 12
    s.rect(tx - 5, ty0, 10, ty1 - ty0, fill=FIELD, rx=5)
    s.rect(tx - 5, ty0, 10, (ty1 - ty0) * shown / total, fill=PRESSED, stroke=FAINT, rx=5)
    for i, who in changed.items():
        s.rect(tx - 4, ty0 + (ty1 - ty0) * i / total, 8, 3, fill=color_of(who), rx=1)
    marker(s, 1, tx - 22, ty0 + (ty1 - ty0) * 45 / total)

    # B: a folder's review
    x = xs[1]
    frame(s, x, PY, PW, PH, "B · A folder’s review, before any document is open", "4 documents")
    chips(s, x + PW - 12, PY + 23, [(P, 21), (C, 9), (M, 14)])
    docs = [("analysis.py", "+18 −6", [(P, 14), (C, 6), (M, 4)]), ("config.yaml", "+3", [(C, 3)]),
            ("make_figures.py", "+12 −2", [(M, 10), (P, 4)]), ("README.md", "+3", [(P, 3)])]
    dy = PY + 56
    for k, (name, delta, parts) in enumerate(docs):
        s.rect(x + 10, dy, PW - 20, 62, fill=SURFACE, stroke=INK if k == 0 else EDGE, rx=8, sw=1.5 if k == 0 else 1)
        s.text(x + 24, dy + 24, name, 12.5, INK, 700)
        mono(s, x + PW - 24 - len(delta) * 6.6, dy + 24, delta, MUTED)
        bx, bw = x + 24, PW - 120
        for who, n in parts:
            w = bw * n / 24
            s.rect(bx, dy + 38, w, 7, fill=color_of(who), rx=3)
            bx += w + 2
        whos = [w for w, _ in parts]
        faces(s, x + PW - 24 - (14 + 10.15 * (len(whos) - 1)), dy + 42, whos, 7)
        dy += 72
    marker(s, 2, x + PW - 2, PY + 86)

    # C: authors, not changes
    x = xs[2]
    frame(s, x, PY, PW, PH, "C · Not what changed: whose it is", "analysis.py", SURFACE)
    s.line(x + 1, PY + 44, x + PW - 1, PY + 44, EDGE)
    sx = x + PW - 12 - 148
    s.rect(sx, PY + 12, 148, 22, fill=HOVER, rx=11)
    s.rect(sx + 74, PY + 13.5, 72.5, 19, fill=SURFACE, stroke=FAINT, rx=9.5)
    s.text(sx + 37, PY + 27, "Changes", 11.5, MUTED, 400, "middle")
    s.text(sx + 111, PY + 27, "Authors", 11.5, INK, 700, "middle")
    whole = []
    for i, segs in enumerate(DOC):
        base = C if i < 8 else P
        whole.append([(t, "+", who if kind == "+" else base, 0.3 if kind == "+" else 0.1)
                      for t, kind, who in segs if kind != "-"])
    code(s, x + 4, PY + 54, whole, "tint")
    ly = PY + 54 + len(DOC) * LH + 22
    s.text(x + 20, ly, "Everything has a colour: the person who last wrote it.", 11.5, MUTED, italic=True)
    s.text(x + 20, ly + 16, "Strong is this range; pale is older.", 11.5, MUTED, italic=True)
    for k, (label, op) in enumerate((("in this range", 0.3), ("before it", 0.1))):
        kx = x + 20 + k * 130
        s.rect(kx, ly + 30, 22, 12, fill=color_of(C), rx=2, op=op)
        s.text(kx + 28, ly + 40, label, 11, SECOND)
    marker(s, 3, x + PW - 30, PY + 54 + 5 * LH)

    # D: in words
    x = xs[3]
    frame(s, x, PY, PW, PH, "D · In words, over the diff", "analysis.py", SURFACE)
    s.line(x + 1, PY + 44, x + PW - 1, PY + 44, EDGE)
    said = [(P, "dropped visits with no arrival time, and made the bed count’s frequency a parameter"),
            (C, "renamed cutoff to test_start, and set the count to hourly"),
            (M, "added a docstring and a rolling mean")]
    y = PY + 58
    s.rect(x + 10, y - 4, PW - 20, 172, fill=FIELD, stroke=EDGE, rx=8)
    for k, (who, t) in enumerate(said):
        if k == 1: s.rect(x + 14, y, PW - 28, 44, fill=HOVER, rx=6)
        face(s, x + 30, y + 16, who, 9)
        name = PEOPLE[who][2]
        lines = textwrap.wrap(f"{name} {t}", 46)
        s.add(f'<text x="{x + 46}" y="{y + 20}" font-size="12.5" fill="{INK}"><tspan font-weight="700">{name}</tspan>{html.escape(lines[0][len(name):])}</text>')
        for j, ln in enumerate(lines[1:], 1):
            s.text(x + 46, y + 20 + j * 17, ln, 12.5, INK)
        y += 22 + 17 * max(2, len(lines)) - (0 if len(lines) > 1 else 6)
    pointer(s, x + PW - 60, PY + 58 + 62 + 26)
    code(s, x + 4, PY + 240, DOC[:7], "tint", lambda i, j, who: who != C)
    marker(s, 4, x + PW - 2, PY + 150)

    proscons(s, xs, PY + PH + 30, [
        [("+", "Every change in the document at once, and who’s where."),
         ("−", "Says where, not what. Three colours of tick in a few pixels are hard to tell apart.")],
        [("+", "“Who did how much, and to what” before opening anything."),
         ("−", "It counts lines. A changed threshold weighs the same as a fixed typo.")],
        [("+", "A different question, and often the real one: who do I ask about this?"),
         ("−", "Needs an author on every operation back to the start. Old text is “Someone”."),
         ("−", "A second mode to learn.")],
        [("+", "Reads without reading the code. Each line is a filter, like a face."),
         ("−", "Somebody has to write the words: a model, or the names people give their ranges.")],
    ])
    notes(s, 700, [
        (1, "The scrollbar is the whole document. Each mark is a changed line in its person’s colour; the block is what’s on screen."),
        (2, "Per document: how much changed, split by whose it was. The bar is the same one the History panel draws when an entry is opened by document."),
        (3, "A switch from Changes to Authors. No added or removed: all of the text, tinted by whoever last wrote it. This is blame, down to the word."),
        (4, "One line per person, saying what they did. Hovering Chee’s line greys the others’ changes below, the same as picking Chee’s face."),
    ])
    return s.out()

for name, fn in (("1-ways", ways), ("2-cases", cases), ("3-with-history", together), ("4-further", further)):
    open(f"{OUT}/diff-attribution-{name}.svg", "w").write(fn())
    print(name)
