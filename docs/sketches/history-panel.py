# Draws the "history panel" sketches as SVG: python3 history-panel.py <out dir>
# Who made what, entries as stretches rather than dots, opening one up, and where grouping lives.
import html, sys, textwrap
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
W = 1600
GROUND, SURFACE, FIELD = "#efede6", "#ffffff", "#faf9f6"
INK, SECOND, MUTED, FAINT = "#1f1e1d", "#5f5e5a", "#8a8883", "#b9b6ae"
EDGE, HOVER, PRESSED = "#e2dfd7", "#edebe5", "#e3e0d8"
NOTE = "#c2410c"
GOOD, BAD = "#2f7d4f", "#b42318"
SANS = "'PT Sans', 'Fira Sans', 'Segoe UI', system-ui, -apple-system, Helvetica, Arial, sans-serif"
MONO = "'PT Mono', ui-monospace, 'SF Mono', Menlo, Consolas, 'DejaVu Sans Mono', monospace"

# People keep clear of the two versions' colours (A blue, B purple, as the panel has them).
VER_A, VER_B = "#3b7dd8", "#9b5de5"
PEOPLE = {"paul": ("P", "#b8860b", "Paul"), "chee": ("C", "#1f9d76", "Chee"), "mimi": ("M", "#c2378a", "Mimi")}

LUCIDE = {
    "right": ["m9 18 6-6-6-6"], "down": ["m6 9 6 6 6-6"],
    "x": ["M18 6 6 18", "m6 6 12 12"],
    "eye": ["M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
}

class S:
    def __init__(s, h): s.o = []; s.h = h
    def add(s, x): s.o.append(x)
    def rect(s, x, y, w, h, fill="none", stroke="none", rx=0, sw=1, op=None, dash=None):
        o = f' opacity="{op}"' if op else ""
        if dash: o += f' stroke-dasharray="{dash}"'
        s.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{o}/>')
    def line(s, x1, y1, x2, y2, stroke=EDGE, sw=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        s.add(f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def circle(s, x, y, r, fill="none", stroke="none", sw=1, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        s.add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{d}/>')
    def text(s, x, y, t, size=13, fill=INK, weight=400, anchor="start", italic=False, mono=False):
        a = ' font-style="italic"' if italic else ""
        if mono: a += f' font-family="{MONO}" xml:space="preserve"'
        s.add(f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}"{a}>{html.escape(t)}</text>')
    def path(s, d, stroke=INK, fill="none", sw=1.2, dash=None):
        da = f' stroke-dasharray="{dash}"' if dash else ""
        s.add(f'<path d="{d}" stroke="{stroke}" fill="{fill}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"{da}/>')
    def icon(s, name, x, y, size=16, stroke=SECOND, sw=1.75):
        k = size / 24
        s.add(f'<g transform="translate({x},{y}) scale({k:.4f})" fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">'
              + "".join(f'<path d="{d}"/>' for d in LUCIDE[name]) + "</g>")
    def out(s):
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {s.h}" width="{W}" height="{s.h}" font-family="{SANS}">'
                + "".join(s.o) + "</svg>")

def tw(t, size, mono=False): return len(t) * size * (0.6 if mono else 0.52)
def fit(t, width, size):
    if tw(t, size) <= width: return t
    return t[: max(1, int(width / (size * 0.52)) - 1)].rstrip() + "…"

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

def face(s, x, y, who, r=8, faint=False):
    initial, color, _ = PEOPLE[who]
    s.circle(x, y, r + 1.5, fill=SURFACE)
    s.circle(x, y, r, fill=FAINT if faint else color)
    s.text(x, y + r * 0.42, initial, r * 1.15, "#fff", 700, "middle")

def faces(s, left, y, whos, r=7):
    """Overlapping faces from `left`. Returns their width."""
    step = r * 1.45
    for i, who in enumerate(whos):
        face(s, left + r + i * step, y, who, r)
    return r * 2 + step * (len(whos) - 1)

def names(whos):
    n = [PEOPLE[w][2] for w in whos]
    return n[0] if len(n) == 1 else ", ".join(n[:-1]) + " and " + n[-1]

def frame(s, x, y, w, h, caption, heading="History"):
    if caption: s.text(x + 2, y - 12, caption, 13, SECOND, 700)
    s.rect(x, y, w, h, fill=FIELD, stroke=EDGE, rx=10)
    if heading: s.text(x + 16, y + 28, heading, 13, INK, 700)

def box(s, x, y, w, h, title, path=None, lines=(), fill=SURFACE, stroke=EDGE):
    s.rect(x, y, w, h, fill=fill, stroke=stroke, rx=8)
    s.text(x + 14, y + 24, title, 13.5, INK, 700)
    if path: s.text(x + w - 14, y + 24, path, 11, MUTED, 400, "end", mono=True)
    for i, (ln, c) in enumerate(lines):
        s.text(x + 14, y + 48 + i * 17, ln, 11.5, c, mono=True)

def arrow(s, x1, y1, x2, y2, label=None):
    s.line(x1, y1, x2, y2, SECOND, 1.4)
    import math
    a = math.atan2(y2 - y1, x2 - x1)
    for d in (0.45, -0.45):
        s.line(x2, y2, x2 - 9 * math.cos(a + d), y2 - 9 * math.sin(a + d), SECOND, 1.4)
    if label: s.text((x1 + x2) / 2 + 8, (y1 + y2) / 2 + 4, label, 11, MUTED, italic=True)

# The same afternoon's history in every sketch, newest first.
ENTRIES = [
    dict(t="analysis.py, config.yaml", who=["paul", "chee"], when="2h", span="14:02–14:40", edits=46, dur=38, day="Today"),
    dict(t="beds_in_ed.png, make_figures.py", who=["mimi"], when="5h", span="11:10–11:25", edits=12, dur=15, day="Today"),
    dict(t="patientflow_sample_analysis.ipynb", who=["chee"], when="7h", span="09:30–10:45", edits=80, dur=75, day="Today"),
    dict(t="config.yaml", who=["paul"], when="1d", span="17:05–17:08", edits=3, dur=3, day="Yesterday"),
    dict(t="analysis.py, make_figures.py +2", who=["paul", "mimi"], when="1d", span="15:00–16:20", edits=120, dur=80, day="Yesterday"),
    dict(t="README.md", who=["chee"], when="2d", span="10:12–10:20", edits=8, dur=8, day="Tuesday"),
]

# ------------------------------------------------------------------ 1: today
def today():
    H = 900
    s = page(H, "History today: what’s drawn, and where it comes from",
             "Every edit made here is a record in a journal. The records are grouped into bursts by ten-minute pauses, and each burst is drawn as a dot.")
    # the panel as it is
    PX, PY, PW, PH = 32, 124, 380, 400
    frame(s, PX, PY, PW, PH, "The History panel now", None)
    ROW = 34
    rows = [("Working copy", "now", True)] + [(e["t"], e["when"], False) for e in ENTRIES]
    y0 = PY + 24
    s.line(PX + 24, y0 + ROW / 2, PX + 24, y0 + ROW / 2 + ROW, INK, 1.5, "3 3")
    s.line(PX + 24, y0 + ROW / 2 + ROW, PX + 24, y0 + ROW / 2 + ROW * (len(rows) - 1), INK, 1.8)
    for i, (t, when, head) in enumerate(rows):
        yy = y0 + ROW / 2 + i * ROW
        if i == 1: s.rect(PX + 6, yy - ROW / 2 + 2, PW - 12, ROW - 4, fill=PRESSED, rx=6)
        if head: s.circle(PX + 24, yy, 5, fill=FIELD, stroke=INK, sw=1.5)
        else: s.circle(PX + 24, yy, 3.4, fill=INK)
        s.text(PX + 48, yy + 4, fit(t, PW - 110, 13), 13, INK)
        s.text(PX + PW - 16, yy + 4, when, 11, MUTED, 400, "end")
    marker(s, 1, PX + 24, y0 + ROW / 2 + ROW * 3 - 22)
    marker(s, 2, PX + PW - 50, y0 + ROW / 2 + ROW)
    s.text(PX + 18, PY + PH - 112, "The dot is a burst: this person’s records with no", 11.5, MUTED, italic=True)
    s.text(PX + 18, PY + PH - 96, "pause over ten minutes, joined with anyone else’s", 11.5, MUTED, italic=True)
    s.text(PX + 18, PY + PH - 80, "that overlap. Clicking one shows the whole project", 11.5, MUTED, italic=True)
    s.text(PX + 18, PY + PH - 64, "as it was after its last edit; shift-click another to", 11.5, MUTED, italic=True)
    s.text(PX + 18, PY + PH - 48, "compare the two. A burst less than ten minutes old", 11.5, MUTED, italic=True)
    s.text(PX + 18, PY + PH - 32, "isn’t listed: it’s still the working copy.", 11.5, MUTED, italic=True)
    marker(s, 3, PX + PW - 20, PY + PH - 100)

    # where it comes from
    X = 470
    s.text(X, PY - 12, "Where it comes from", 13, SECOND, 700)
    box(s, X, PY, 330, 104, "An edit", None, [
        ("this client’s own change to a member,", SECOND),
        ("in the checked-out draft (or main).", SECOND),
        ("Synced-in edits, and looking, write nothing.", MUTED)])
    arrow(s, X + 330, PY + 52, X + 390, PY + 52)
    box(s, X + 390, PY, 410, 104, "HistoryRecorder", "providers/history-recorder.ts", [
        ("one record per change event, written by", SECOND),
        ("the client that made the edit (writeRecord)", SECOND),
        ("into both documents, in the same moment", SECOND)])
    # journal + groups
    JY = PY + 150
    box(s, X, JY, 520, 196, "JournalDoc", "drafts/src/journal.ts", [
        ("one Automerge change per record:", MUTED),
        ("  members[url].heads   every member, at its heads", INK),
        ("  change time          when the edit was made", INK),
        ("  change message       { draft }", INK),
        ("  authors[actor]       → contact: who", INK),
        ("", INK),
        ("a record’s hash is a point: the whole root then", MUTED),
        ("(metasOf reads every record’s time and actor)", MUTED)])
    box(s, X + 560, JY, 508, 196, "HistoryGroupsDoc", "beside it, per draft", [
        ("groups[`${actor}:${first}`]  one person’s burst:", MUTED),
        ("  actor, author        whose", INK),
        ("  draft                where", INK),
        ("  start, end           records ≤ 10 min apart", INK),
        ("  first, last          last is the point it reaches", INK),
        ("  members, changes     what, and how many", INK),
        ("", INK),
        ("a record extends its actor’s latest group, or starts one", MUTED)])
    arrow(s, X + 560, PY + 104, X + 300, JY)
    arrow(s, X + 640, PY + 104, X + 800, JY)
    # read side
    RY = JY + 246
    box(s, X + 560, RY, 508, 128, "entriesOf, on every read", "overlay:history", [
        ("sort groups by start; join any that starts ≤ 10 min", INK),
        ("after the row before it, whoever’s it is", INK),
        ("→ HistoryEntry { id: its newest record, start, time,", INK),
        ("                 actors, members }", INK)])
    arrow(s, X + 814, JY + 196, X + 814, RY)
    box(s, X, RY, 520, 128, "HistoryPanel", "projects/src/history.tsx", [
        ("a dot per entry, titled by the documents it changed", INK),
        ("click: the version at its end", INK),
        ("shift-click: compare two of those", INK),
        ("entry.actors arrives here, and isn’t drawn", NOTE)])
    arrow(s, X + 560, RY + 64, X + 520, RY + 64)
    marker(s, 4, X + 1068, JY + 20)
    marker(s, 5, X + 520, JY + 20)

    notes(s, 712, [
        (1, "A dot reads as a commit: something someone made, and meant. It’s a ten-minute pause, decided by the clock."),
        (2, "Who did it is known all the way to the panel (entry.actors, from the journal’s authors), and never shown."),
        (3, "An entry is a stretch of time, but all you can pick is its end. There’s no way to ask “what did this one do?”"),
        (4, "The grouping is decided as each edit is written, by whoever made it, and stored. Joining people’s groups happens on every read."),
        (5, "Finer than a burst, the journal has every record, each one a point in history. Nothing reads them for the panel."),
    ])
    return s.out()

# ------------------------------------------------------------------ 2: instead of dots
def stretches():
    H = 900
    s = page(H, "Instead of dots: four ways to draw an entry as a stretch of work, with who did it",
             "The same history in each. An entry is something you pick to see what it changed. The versions are between entries, not on them.")
    PW, PH, PY = 366, 560, 124
    xs = [32 + i * (PW + 24) for i in range(4)]

    def day(x, y, label):
        s.text(x, y, label.upper(), 10.5, MUTED, 700)

    # A: blocks
    x = xs[0]
    frame(s, x, PY, PW, PH, "A · Blocks, no line")
    y = PY + 46
    s.rect(x + 12, y, PW - 24, 32, fill=FIELD, stroke=FAINT, rx=8, dash="3 3")
    s.text(x + 26, y + 21, "Working copy", 12.5, INK)
    face(s, x + PW - 56, y + 16, "paul", 7)
    s.text(x + PW - 26, y + 20, "now", 10.5, MUTED, 400, "end")
    y += 44
    last_day = None
    for i, e in enumerate(ENTRIES[:5]):
        if e["day"] != last_day:
            if last_day: y += 6
            day(x + 14, y + 10, e["day"]); y += 18; last_day = e["day"]
        sel = i == 0
        s.rect(x + 12, y, PW - 24, 54, fill=SURFACE, stroke=INK if sel else EDGE, rx=8, sw=1.6 if sel else 1)
        s.text(x + 26, y + 21, fit(e["t"], PW - 110, 12.5), 12.5, INK, 700)
        s.text(x + PW - 26, y + 21, e["when"], 10.5, MUTED, 400, "end")
        fw = faces(s, x + 26, y + 38, e["who"], 7)
        s.text(x + 26 + fw + 8, y + 42, f"{names(e['who'])} · {e['edits']} edits", 11.5, MUTED)
        s.text(x + PW - 26, y + 42, e["span"], 10.5, MUTED, 400, "end")
        if i == 0:
            # a hovered gap: the version between two entries
            gy = y + 54 + 11
            s.line(x + 40, gy, x + PW - 40, gy, NOTE, 1.2, "3 3")
            s.circle(x + 40, gy, 3.5, fill=FIELD, stroke=NOTE, sw=1.4)
            s.rect(x + PW / 2 - 70, gy - 9, 140, 18, fill=FIELD)
            s.icon("eye", x + PW / 2 - 62, gy - 6, 12, NOTE, 2)
            s.text(x + PW / 2 - 46, gy + 4, "the version here", 11, NOTE, 700)
            y += 12
        y += 64
    marker(s, 1, x + PW - 14, PY + 112)

    # B: stretches on the line
    x = xs[1]
    frame(s, x, PY, PW, PH, "B · Stretches on the line")
    rail = x + 26
    y = PY + 56
    s.circle(rail, y, 5, fill=FIELD, stroke=INK, sw=1.5, dash="2.4 2.2")
    s.text(x + 48, y + 4, "Working copy", 12.5, INK)
    s.text(x + PW - 16, y + 4, "now", 10.5, MUTED, 400, "end")
    top = y + 6
    y += 22
    segs = []
    for i, e in enumerate(ENTRIES):
        hgt = max(14, min(44, e["dur"] * 0.55))
        row = max(hgt + 16, 50)
        cy = y + row / 2
        segs.append((cy - hgt / 2, cy + hgt / 2, e, cy, row, y))
        y += row
    s.line(rail, top, rail, segs[0][0], INK, 1.5, "3 3")
    for k, (a, b, e, cy, row, ry) in enumerate(segs):
        if k == 0: s.rect(x + 6, ry + 2, PW - 12, row - 4, fill=PRESSED, rx=6)
        if k + 1 < len(segs):
            s.line(rail, b, rail, segs[k + 1][0], INK, 1.2)
            s.circle(rail, (b + segs[k + 1][0]) / 2, 2.4, fill=FIELD, stroke=INK, sw=1.2)
        n = len(e["who"])
        for j, who in enumerate(e["who"]):
            sa = a + (b - a) * j / n
            sb = a + (b - a) * (j + 1) / n
            s.rect(rail - 4, sa, 8, sb - sa, fill=PEOPLE[who][1], rx=0)
        s.rect(rail - 4, a, 8, b - a, fill="none", stroke=FIELD, rx=4, sw=1.5)
        s.text(x + 48, cy - 3, fit(e["t"], PW - 110, 12.5), 12.5, INK, 700 if k == 0 else 400)
        s.text(x + PW - 16, cy - 3, e["when"], 10.5, MUTED, 400, "end")
        fw = faces(s, x + 48, cy + 12, e["who"], 6)
        s.text(x + 48 + fw + 6, cy + 16, f"{names(e['who'])} · {e['span']}", 11, MUTED)
    marker(s, 2, x + 8, segs[0][3])

    # C: a lane per person
    x = xs[2]
    frame(s, x, PY, PW, PH, "C · A lane per person", None)
    lanes = {"paul": x + 24, "chee": x + 46, "mimi": x + 68}
    for who, lx in lanes.items():
        face(s, lx, PY + 24, who, 8)
    s.text(x + 92, PY + 28, "History", 13, INK, 700)
    ytop = PY + 44
    s.line(x + 12, ytop, x + PW - 12, ytop, EDGE)
    y = ytop + 8
    for who, lx in lanes.items():
        s.line(lx, ytop + 4, lx, PY + PH - 16, EDGE, 1, "1 3")
    last_day = None
    rows = []
    for i, e in enumerate(ENTRIES):
        if e["day"] != last_day:
            s.rect(x + 86, y + 2, tw(e["day"].upper(), 10.5) + 8, 14, fill=FIELD)
            day(x + 90, y + 13, e["day"]); y += 20; last_day = e["day"]
        row = 52
        hgt = max(12, min(34, e["dur"] * 0.42))
        cy = y + row / 2
        if i == 0:
            s.rect(x + 6, y + 2, PW - 12, row - 4, fill=PRESSED, rx=6)
            c_marker = (x + 46, cy - 26)
        for who in e["who"]:
            s.rect(lanes[who] - 5, cy - hgt / 2, 10, hgt, fill=PEOPLE[who][1], rx=5)
        if len(e["who"]) > 1:
            xs_ = [lanes[w] for w in e["who"]]
            s.line(min(xs_) + 5, cy, max(xs_) - 5, cy, FAINT, 1.2)
        s.text(x + 90, cy - 3, fit(e["t"], PW - 140, 12.5), 12.5, INK, 700 if i == 0 else 400)
        s.text(x + PW - 16, cy - 3, e["when"], 10.5, MUTED, 400, "end")
        s.text(x + 90, cy + 14, f"{e['span']} · {e['edits']} edits", 11, MUTED)
        y += row
    marker(s, 3, *c_marker)

    # D: sentences
    x = xs[3]
    frame(s, x, PY, PW, PH, "D · Sentences, by day")
    y = PY + 52
    last_day = None
    for i, e in enumerate(ENTRIES):
        if e["day"] != last_day:
            y += 6
            day(x + 16, y + 6, e["day"]); y += 16; last_day = e["day"]
        verb = "changed"
        sentence = f"{names(e['who'])} {verb} {e['t'].replace(', ', ' and ', 1) if '+' not in e['t'] else e['t']}"
        lines = textwrap.wrap(sentence, 36)
        row = 20 + 17 * len(lines)
        if i == 0: s.rect(x + 6, y, PW - 12, row, fill=PRESSED, rx=6)
        fx = x + 16
        if len(e["who"]) == 1: face(s, fx + 10, y + 19, e["who"][0], 10)
        else:
            face(s, fx + 7, y + 15, e["who"][0], 8)
            face(s, fx + 15, y + 24, e["who"][1], 8)
        for j, ln in enumerate(lines):
            s.text(x + 48, y + 22 + j * 17, ln, 12.5, INK)
        s.text(x + PW - 16, y + 22, e["span"].split("–")[0], 10.5, MUTED, 400, "end")
        y += row + 4
    marker(s, 4, x + PW - 58, PY + 98)

    # under each: what it's good and bad at
    pros = [
        ([("+", "Each entry is plainly a thing to pick, with who and how long.")],
         [("−", "Tall: five entries fill the panel."), ("−", "Versions only show up on hovering a gap.")]),
        ([("+", "Keeps the line, so comparing two drafts in two lanes still works."), ("+", "Length says how much; colour says who.")],
         [("−", "Colour alone for who: faces needed too.")]),
        ([("+", "Who worked when, and alongside whom, at a glance.")],
         [("−", "A lane per person doesn’t fit two drafts side by side."), ("−", "Many people, many lanes.")]),
        ([("+", "Reads like an activity feed: no line, no symbols to learn.")],
         [("−", "Nothing says where the versions are."), ("−", "Long names make tall rows.")]),
    ]
    for i, (good, bad) in enumerate(pros):
        y = PY + PH + 30
        for sign, t in good + bad:
            c = GOOD if sign == "+" else BAD
            s.text(xs[i] + 4, y, sign, 13, c, 700)
            y = para(s, xs[i] + 20, y, t, 50, 12.5, INK, 17) + 4
    notes(s, 820, [
        (1, "Hovering between two blocks offers the version there: the project as it was after the one below."),
        (2, "Each stretch is as long as the work took, in its people’s colours. The small rings between them are the versions."),
        (3, "Two people at once show as two blocks on one row. The joined entry is still one thing to pick."),
        (4, "Picking a sentence shows what it changed: the version before it compared with the version after."),
    ])
    return s.out()

# ------------------------------------------------------------------ 3: opening one
def opening():
    H = 900
    s = page(H, "Opening an entry: finer and finer, down to every edit",
             "Drawn as blocks (A), but the same goes for any of the four. Each level down is worked out when it’s opened, from the journal’s records.")
    PW, PH, PY = 366, 600, 124
    xs = [32 + i * (PW + 24) for i in range(4)]
    E0 = ENTRIES[0]
    SUBS = [("paul", "analysis.py", "14:31–14:40", 12), ("chee", "config.yaml", "14:20–14:28", 9),
            ("paul", "analysis.py, config.yaml", "14:02–14:15", 25)]

    def entry_card(x, y, e, sel=False, open_=False, h=54):
        s.rect(x + 12, y, PW - 24, h, fill=SURFACE, stroke=INK if sel else EDGE, rx=8, sw=1.6 if sel else 1)
        s.icon("down" if open_ else "right", x + 20, y + 10, 13, SECOND, 2)
        s.text(x + 38, y + 21, fit(e["t"], PW - 120, 12.5), 12.5, INK, 700)
        s.text(x + PW - 26, y + 21, e["when"], 10.5, MUTED, 400, "end")
        fw = faces(s, x + 38, y + 38, e["who"], 7)
        s.text(x + 38 + fw + 8, y + 42, f"{names(e['who'])} · {e['edits']} edits", 11.5, MUTED)
        s.text(x + PW - 26, y + 42, e["span"], 10.5, MUTED, 400, "end")

    def rest(x, y, upto=4):
        for e in ENTRIES[1:upto]:
            entry_card(x, y, e)
            y += 64
        return y

    def head(x):
        y = PY + 46
        s.rect(x + 12, y, PW - 24, 32, fill=FIELD, stroke=FAINT, rx=8, dash="3 3")
        s.text(x + 26, y + 21, "Working copy", 12.5, INK)
        s.text(x + PW - 26, y + 20, "now", 10.5, MUTED, 400, "end")
        return y + 44

    def sub(x, y, who, t, span, n, sel=False, open_=False):
        if sel: s.rect(x + 22, y, PW - 44, 40, fill=PRESSED, rx=6)
        s.icon("down" if open_ else "right", x + 28, y + 13, 12, SECOND, 2)
        face(s, x + 52, y + 20, who, 7)
        s.text(x + 66, y + 17, fit(t, PW - 160, 12), 12, INK)
        s.text(x + 66, y + 32, f"{span} · {n} edits", 10.5, MUTED)
        return y + 42

    # 1: closed
    x = xs[0]
    frame(s, x, PY, PW, PH, "1 · Closed: a session")
    y = head(x)
    entry_card(x, y, E0, sel=True)
    rest(x, y + 64, 6)
    marker(s, 1, x + PW - 14, y + 4)

    # 2: open: by person, by shorter pauses
    x = xs[1]
    frame(s, x, PY, PW, PH, "2 · Open: who did what, in shorter stretches")
    y = head(x)
    hh = 54 + 3 * 42 + 22
    entry_card(x, y, E0, sel=False, open_=True, h=hh)
    sy = y + 58
    for k, (who, t, span, n) in enumerate(SUBS):
        sy = sub(x, sy, who, t, span, n, sel=k == 0)
    s.text(x + PW / 2, sy + 12, "split where anyone paused 2 min or more", 10.5, MUTED, 400, "middle", italic=True)
    rest(x, y + hh + 10, 4)
    marker(s, 2, x + PW - 14, y + 70)

    # 3: all the way: every edit, on a scrubber
    x = xs[2]
    frame(s, x, PY, PW, PH, "3 · All the way: every edit")
    y = head(x)
    hh = 54 + 42 + 150 + 2 * 42 + 6
    entry_card(x, y, E0, open_=True, h=hh)
    sy = sub(x, y + 58, *SUBS[0], open_=True)
    # scrubber
    tx0, tx1 = x + 40, x + PW - 40
    ty = sy + 30
    s.text(tx0, sy + 12, "12 edits to analysis.py, by Paul", 11, SECOND, 700)
    s.line(tx0, ty, tx1, ty, EDGE, 3)
    times = [0, 0.04, 0.09, 0.13, 0.3, 0.34, 0.37, 0.55, 0.62, 0.66, 0.9, 1.0]
    for k, t in enumerate(times):
        px = tx0 + (tx1 - tx0) * t
        s.line(px, ty - 8, px, ty + 8, PEOPLE["paul"][1], 2)
    pick = tx0 + (tx1 - tx0) * times[7]
    s.rect(tx0, ty - 2, pick - tx0, 4, fill=PEOPLE["paul"][1], op=0.35)
    s.circle(pick, ty, 8, fill=SURFACE, stroke=INK, sw=2)
    s.text(tx0, ty + 26, "14:31", 10.5, MUTED)
    s.text(tx1, ty + 26, "14:40", 10.5, MUTED, 400, "end")
    # the picked edit
    cy = ty + 44
    s.rect(x + 30, cy, PW - 60, 70, fill=FIELD, stroke=EDGE, rx=6)
    s.text(x + 42, cy + 20, "Edit 8 of 12 · 14:36", 12, INK, 700)
    s.text(x + 42, cy + 38, "analysis.py  +2 −1, in split()", 11.5, SECOND, mono=False)
    s.text(x + 42, cy + 58, "← → steps one edit at a time", 11, MUTED, italic=True)
    sy = cy + 82
    for who, t, span, n in SUBS[1:]:
        sy = sub(x, sy, who, t, span, n)
    rest(x, y + hh + 10, 3)
    marker(s, 3, pick, ty + 24)

    # 4: or open by document
    x = xs[3]
    frame(s, x, PY, PW, PH, "4 · Or: open by document")
    y = head(x)
    docs = [("analysis.py", "+18 −6", ["paul", "chee"], [14, 4]), ("config.yaml", "+3", ["chee"], [3]),
            ("make_figures.py", "+1 −1", ["paul"], [2])]
    hh = 54 + len(docs) * 46 + 12
    entry_card(x, y, E0, open_=True, h=hh)
    dy = y + 60
    for k, (doc, delta, whos, parts) in enumerate(docs):
        if k == 0: s.rect(x + 22, dy - 2, PW - 44, 44, fill=PRESSED, rx=6)
        s.text(x + 34, dy + 16, doc, 12.5, INK, 700 if k == 0 else 400)
        s.text(x + PW - 34, dy + 16, delta, 11.5, MUTED, 400, "end", mono=True)
        total = sum(parts)
        bx = x + 34
        bw = PW - 160
        for who, n in zip(whos, parts):
            w = bw * n / 18
            s.rect(bx, dy + 26, w, 6, fill=PEOPLE[who][1], rx=3)
            bx += w + 2
        faces(s, x + PW - 34 - (14 + 10 * (len(whos) - 1)), dy + 29, whos, 6)
        dy += 46
    rest(x, y + hh + 10, 4)
    marker(s, 4, x + PW - 14, y + 74)

    notes(s, PY + PH + 44, [
        (1, "Closed, an entry is a session: one or more people working, with no pause over ten minutes. Picking it shows what the session changed."),
        (2, "One level down: each person’s stretches, split by shorter pauses. Each is its own thing to pick, and shows only what that person did then."),
        (3, "At the bottom every edit is a version. A scrubber rather than a list: a session can have hundreds. Each step shows that edit’s change."),
        (4, "Or open it by document: what each one gained and lost, and whose that was. Picking one shows its diff across the session, coloured by who wrote each line."),
    ])
    return s.out()

# ------------------------------------------------------------------ 4: where grouping lives
def architecture():
    H = 860
    s = page(H, "Where the grouping could live",
             "Grouping is a view over the journal’s records. The question is which levels are stored as edits are made, and which are worked out when they’re looked at.")
    CW, CY, CH = 492, 124, 380
    xs = [32 + i * (CW + 24) for i in range(3)]
    opts = [
        ("A · Stored, as now", None,
         "Each client writes its own ten-minute groups as it records. The panel reads only those.",
         [("+", "The list is cheap: one entry per session, however many edits."),
          ("−", "One gap, baked in. Changing the rule doesn’t change old history."),
          ("−", "Nothing finer to open into.")],
         ["groups"]),
        ("B · Worked out on read, at any level", None,
         "No groups document. Read every record’s time and actor (metasOf already does, to view a point) and group them with whatever gap is asked for.",
         [("+", "Any level, and the rule can change any time."),
          ("+", "Nothing to keep in step with the journal, or to merge."),
          ("−", "Every read walks every record, and there’s a record per edit.")],
         []),
        ("C · Sessions stored, finer on opening", "suggested",
         "Keep the groups as an index of sessions. Opening one reads only its own records, from first to last, and groups those finer.",
         [("+", "The list stays as cheap as now."),
          ("+", "Opening costs one session’s records."),
          ("−", "The session rule is still stored; changing it means rebuilding the index from the journal (which it can be).")],
         ["groups", "open"]),
    ]
    for i, (title, tag, body, points, parts) in enumerate(opts):
        x = xs[i]
        s.rect(x, CY, CW, CH, fill=SURFACE, stroke=INK if tag else EDGE, rx=10, sw=1.5 if tag else 1)
        s.text(x + 18, CY + 30, fit(title, CW - 110, 15), 15, INK, 700)
        if tag:
            s.rect(x + CW - 18 - tw(tag, 11) - 14, CY + 16, tw(tag, 11) + 14, 20, fill=HOVER, rx=10)
            s.text(x + CW - 18 - tw(tag, 11) - 7, CY + 30, tag, 11, SECOND, 700)
        yy = para(s, x + 18, CY + 56, body, 72, 12.5, SECOND, 17)
        # diagram: records, then what's stored, then what's read
        dy = CY + 136
        s.text(x + 18, dy + 4, "records", 11, MUTED)
        rx0, rx1 = x + 110, x + CW - 20
        import random
        rnd = random.Random(3)
        clusters = [(0.0, 0.18), (0.3, 0.38), (0.48, 0.7), (0.82, 0.86), (0.92, 1.0)]
        for a, b in clusters:
            p = a
            while p <= b:
                px = rx0 + (rx1 - rx0) * p
                s.line(px, dy - 6, px, dy + 6, SECOND, 1)
                p += rnd.choice([0.008, 0.012, 0.016])
        gy = dy + 34
        s.text(x + 18, gy + 4, "stored", 11, MUTED)
        if "groups" in parts:
            for a, b in clusters:
                s.rect(rx0 + (rx1 - rx0) * a - 3, gy - 8, (rx1 - rx0) * (b - a) + 6, 16, fill="#d9d5cc", rx=8)
        else:
            s.text(rx0, gy + 4, "nothing beside the journal", 11, MUTED, italic=True)
        ry = gy + 34
        s.text(x + 18, ry + 4, "read", 11, MUTED)
        if i == 0:
            for a, b in clusters:
                s.rect(rx0 + (rx1 - rx0) * a - 3, ry - 8, (rx1 - rx0) * (b - a) + 6, 16, fill=SURFACE, stroke=INK, rx=8)
        elif i == 1:
            s.rect(rx0 - 3, ry - 9, rx1 - rx0 + 6, 18, fill="none", stroke=NOTE, rx=9, dash="3 3")
            s.text((rx0 + rx1) / 2, ry + 26, "all of them, every time", 11, NOTE, 400, "middle", italic=True)
        else:
            a, b = clusters[2]
            for a_, b_ in clusters:
                s.rect(rx0 + (rx1 - rx0) * a_ - 3, ry - 8, (rx1 - rx0) * (b_ - a_) + 6, 16, fill=SURFACE, stroke=INK, rx=8)
            s.rect(rx0 + (rx1 - rx0) * a - 3, ry - 9, (rx1 - rx0) * (b - a) + 6, 18, fill="none", stroke=NOTE, rx=9, sw=1.6)
            s.text(rx0 + (rx1 - rx0) * (a + b) / 2, ry + 26, "one session’s, when opened", 11, NOTE, 400, "middle", italic=True)
        py = CY + 268
        for sign, t in points:
            s.text(x + 18, py, sign, 13, GOOD if sign == "+" else BAD, 700)
            py = para(s, x + 34, py, t, 68, 12.5, INK, 17) + 4

    # who, at each level
    TY = 560
    s.text(32, TY, "Who, at each level", 15, INK, 700)
    s.text(32, TY + 22, "Attribution comes from the same records. What’s there, and the one thing missing.", 12.5, SECOND)
    rows = [
        ("A session", "its groups’ author: the contact the recorder was signed in as", "there now", GOOD),
        ("A stretch, an edit", "each record’s actor, and the journal’s authors[actor] → contact", "there now", GOOD),
        ("A line in a document", "the document’s own changes. Automerge 3.5 can stamp an author on them (once per actor,\n"
                                 "kept through merge, save and load), but nothing here sets one: automerge-repo doesn’t\n"
                                 "pass it, and Automerge only takes it at init and clone, not on load.", "not set yet", BAD),
    ]
    y = TY + 50
    s.rect(32, y - 4, W - 64, 24, fill=HOVER, rx=4)
    for x, h in ((44, "Level"), (260, "Who comes from"), (W - 160, "")):
        s.text(x, y + 12, h, 11.5, SECOND, 700)
    y += 34
    for lvl, src, state, c in rows:
        s.text(44, y + 4, lvl, 13, INK, 700)
        lines = src.split("\n")
        for j, ln in enumerate(lines):
            s.text(260, y + 4 + j * 18, ln, 12.5, INK)
        s.rect(W - 160, y - 10, tw(state, 11.5) + 16, 20, fill=c, op=0.12, rx=10)
        s.text(W - 152, y + 4, state, 11.5, c, 700)
        y += 18 * len(lines) + 16
        s.line(32, y - 10, W - 32, y - 10, EDGE)
    return s.out()

# ------------------------------------------------------------------ 5: comparing, in sentences (D)
def badge(s, x, y, letter, color, r=8):
    s.circle(x, y, r, fill=SURFACE, stroke=color, sw=1.6)
    s.text(x, y + r * 0.45, letter, r * 1.2, color, 700, "middle")

def sentences(s, x, y, w, rows):
    """Design D's list. rows: dicts with k (day / head / row / rule / section / summary) and what each needs.
    Returns the y it ends at, and each row's top."""
    tops = []
    for r in rows:
        k = r.get("k", "row")
        tops.append(y)
        muted = r.get("muted")
        if k == "day":
            s.text(x + 16, y + 14, r["t"].upper(), 10.5, FAINT if muted else MUTED, 700)
            y += 22
        elif k == "head":
            s.circle(x + 26, y + 16, 7, fill=FIELD, stroke=FAINT if muted else INK, sw=1.4, dash="2.4 2.2")
            s.text(x + 48, y + 20, r["t"], 12.5, FAINT if muted else INK)
            s.text(x + w - 16, y + 20, "now", 10.5, FAINT if muted else MUTED, 400, "end")
            y += 32
        elif k == "rule":
            c = r["color"]
            s.line(x + 12, y + 12, x + w - 12, y + 12, c, 1.3)
            label = r["t"]
            s.rect(x + 14, y + 2, tw(label, 11) + 34, 20, fill=FIELD)
            badge(s, x + 26, y + 12, r["letter"], c, 7.5)
            s.text(x + 40, y + 16, label, 11, c, 700)
            y += 26
        elif k == "split":
            y += 22
        elif k == "parted":
            s.line(x + 12, y + 12, x + w - 12, y + 12, FAINT, 1.2, "3 3")
            s.rect(x + 18, y + 3, tw(r["t"], 11) + 12, 18, fill=FIELD)
            s.text(x + 24, y + 16, r["t"], 11, MUTED, 400, italic=True)
            y += 26
        elif k == "section":
            c = r["color"]
            s.rect(x + 8, y, w - 16, 40, fill=c, op=0.08, rx=8)
            badge(s, x + 26, y + 20, r["letter"], c, 9)
            s.text(x + 44, y + 17, r["t"], 13, INK, 700)
            s.text(x + 44, y + 33, r["sub"], 11, MUTED)
            s.text(x + w - 18, y + 17, "now", 10.5, MUTED, 400, "end")
            y += 46
        elif k == "summary":
            s.rect(x + 8, y, w - 16, 58, fill=SURFACE, stroke=EDGE, rx=8)
            bx = x + 22
            badge(s, bx, y + 18, "A", VER_A, 7.5)
            s.text(bx + 12, y + 22, r["a"], 11.5, INK, 700)
            ax = bx + 12 + tw(r["a"], 11.5) + 8
            s.text(ax, y + 22, "→", 12, MUTED)
            badge(s, ax + 22, y + 18, "B", VER_B, 7.5)
            s.text(ax + 34, y + 22, r["b"], 11.5, INK, 700)
            fw = faces(s, x + 22, y + 41, r["who"], 6.5)
            s.text(x + 22 + fw + 8, y + 45, r["t"], 11.5, SECOND)
            y += 66
        else:
            text = r["t"]
            lines = textwrap.wrap(text, r.get("wrap", 34), break_long_words=False)
            h = 20 + 17 * len(lines) + (16 if r.get("tag") else 0)
            if r.get("sel"): s.rect(x + 6, y, w - 12, h, fill=PRESSED, rx=6)
            elif r.get("inrange"): s.rect(x + 6, y, w - 12, h, fill=HOVER, rx=0)
            if r.get("edge"): s.rect(x + 8, y + 4, 3.5, h - 8, fill=r["edge"], rx=1.75)
            who = r.get("who", [])
            fx = x + 18
            if r.get("event"):
                s.circle(fx + 10, y + 19, 9, fill=FIELD, stroke=FAINT if muted else SECOND, sw=1.2)
                s.text(fx + 10, y + 23, "+", 12, FAINT if muted else SECOND, 700, "middle")
            elif len(who) == 1: face(s, fx + 10, y + 19, who[0], 10, muted)
            elif who:
                face(s, fx + 7, y + 15, who[0], 8, muted)
                face(s, fx + 15, y + 24, who[1], 8, muted)
            for j, ln in enumerate(lines):
                s.text(x + 48, y + 22 + j * 17, ln, 12.5, FAINT if muted else INK, italic=bool(r.get("event")))
            if r.get("tag"):
                tag, tc = r["tag"]
                s.text(x + 48, y + 22 + len(lines) * 17, tag, 11, FAINT if muted else tc, 700)
            s.text(x + w - 16, y + 22, r["time"], 10.5, FAINT if muted else MUTED, 400, "end")
            y += h + 4
    return y, tops

# The same day's sentences, for sheets 5 to 7.
NOW = dict(t="Paul changed analysis.py", who=["paul"], time="now")
PCR = dict(t="Paul and Chee changed analysis.py and config.yaml", who=["paul", "chee"], time="14:02")
MIMI = dict(t="Mimi changed beds_in_ed.png and make_figures.py", who=["mimi"], time="11:10")
NB = dict(t="Chee changed patientflow_sample_analysis.ipynb", who=["chee"], time="09:30")
Y1 = dict(t="Paul changed config.yaml", who=["paul"], time="17:05")
Y2 = dict(t="Paul and Mimi changed analysis.py, make_figures.py +2", who=["paul", "mimi"], time="15:00")
CHEE_CFG = dict(t="Chee changed config.yaml", who=["chee"], time="14:20")
MADE = dict(t="Paul made Hold-out split from Main", event=True, time="17:10")

def row_bounds(tops, end, i, j):
    """Top and bottom of rows i..j, from sentences()' tops (and where the list ended)."""
    bottom = (tops[j + 1] if j + 1 < len(tops) else end) - 4
    return tops[i], bottom

def ns_cursor(s, x, y):
    """A resize cursor: a small up-and-down arrow."""
    s.path(f"M{x},{y - 9} L{x},{y + 9} M{x - 4},{y - 5} L{x},{y - 9} L{x + 4},{y - 5} M{x - 4},{y + 5} L{x},{y + 9} L{x + 4},{y + 5}",
           stroke=SURFACE, sw=4.5)
    s.path(f"M{x},{y - 9} L{x},{y + 9} M{x - 4},{y - 5} L{x},{y - 9} L{x + 4},{y - 5} M{x - 4},{y + 5} L{x},{y + 9} L{x + 4},{y + 5}",
           stroke=INK, sw=1.6)

def bracket(s, x, top, bottom, handles=(), dashed_to=None):
    """The picked range: a bracket down the left of the rows it holds. `handles`: which ends show a grip
    ("top", "bottom"). `dashed_to`: where the bottom is being dragged to."""
    bx = x + 10
    s.path(f"M{bx + 7},{top} L{bx},{top} L{bx},{bottom} L{bx + 7},{bottom}", stroke=INK, sw=2.2)
    if dashed_to is not None:
        s.path(f"M{bx},{bottom} L{bx},{dashed_to} L{bx + 7},{dashed_to}", stroke=INK, sw=2.2, dash="3 3")
    for end in handles:
        hy = top if end == "top" else (dashed_to if dashed_to is not None else bottom)
        s.rect(bx - 7, hy - 4.5, 18, 9, fill=SURFACE, stroke=INK, rx=4.5, sw=1.4)
        for k in (-3, 0, 3):
            s.line(bx + 2 + k, hy - 2, bx + 2 + k, hy + 2, INK, 1)

def picked(s, mark, top, bottom, x, w, fill=PRESSED):
    """The picked rows' one shared background, slipped in under them."""
    s.o.insert(mark, f'<rect x="{x + 22}" y="{top}" width="{w - 28}" height="{bottom - top}" rx="6" fill="{fill}"/>')

# ------------------------------------------------------------------ 5: a range in one history
def handle(s, x, y, color=INK, state="rest"):
    """A point you can drag along a track: a small dot at rest, a ring on hover, filled while dragged."""
    if state == "rest":
        s.circle(x, y, 4, fill=color, stroke=FIELD, sw=1.5)
    elif state == "hover":
        s.circle(x, y, 7.5, fill=SURFACE, stroke=color, sw=2.2)
        s.circle(x, y, 2.5, fill=color)
    else:
        s.circle(x, y, 8.5, fill=color, stroke=SURFACE, sw=1.5)

def stub(s, x, y, right, label, color=INK, strong=False):
    """A handle's rule: short and solid out of the track, then dotted across to its time."""
    s.line(x, y, x + 30, y, color, 1.4)
    s.line(x + 30, y, right - tw(label, 10.5) - 12, y, FAINT if not strong else color, 1, "2 3")
    s.rect(right - tw(label, 10.5) - 8, y - 8, tw(label, 10.5) + 8, 16, fill=FIELD)
    s.text(right, y + 4, label, 10.5, color if strong else SECOND, 700, "end")

def comparing():
    H = 900
    s = page(H, "Picking a range in one history: rings on a track, quiet until touched",
             "A track down the left, dark between the two ends of what’s picked. Each end is a small dot with a short rule and its time; hovering one makes it a ring you can drag.")
    PW, PH, PY = 366, 560, 124
    xs = [32 + i * (PW + 24) for i in range(4)]
    LIST = [dict(k="day", t="Today"), NOW, PCR, MIMI, NB, dict(k="day", t="Yesterday"), Y1, Y2]

    def panel_list(i, caption):
        x = xs[i]
        frame(s, x, PY, PW, PH, caption)
        mark = len(s.o)
        end, tops = sentences(s, x + 14, PY + 44, PW - 14, LIST)
        s.o.insert(mark, f'<line x1="{x + 14}" y1="{PY + 60}" x2="{x + 14}" y2="{PY + PH - 20}" stroke="{EDGE}" stroke-width="2"/>')
        return x, tops, mark + 1

    def gap(tops, i): return tops[i] - 2

    def picked_range(x, top, bottom, states=("rest", "rest"), labels=("14:40", "09:30"), strong=(False, False)):
        s.line(x + 14, top, x + 14, bottom, INK, 2.5)
        for y, st, lb, sg in zip((top, bottom), states, labels, strong):
            stub(s, x + 14, y, x + PW - 14, lb, INK, sg)
            handle(s, x + 14, y, INK, st)

    # 1: at rest
    x, tops, mark = panel_list(0, "1 · At rest")
    picked_range(x, gap(tops, 2), gap(tops, 5))
    marker(s, 1, x + PW + 12, gap(tops, 2))

    # 2: one picked
    x, tops, mark = panel_list(1, "2 · One sentence picked")
    picked_range(x, gap(tops, 2), gap(tops, 3), labels=("14:40", "14:02"))
    marker(s, 2, x + PW + 12, gap(tops, 2))

    # 3: hovering the bottom end
    x, tops, mark = panel_list(2, "3 · Hover an end: it becomes a ring")
    picked_range(x, gap(tops, 2), gap(tops, 5), states=("rest", "hover"), strong=(False, True))
    ns_cursor(s, x + 14, gap(tops, 5) + 22)
    marker(s, 3, x + PW + 12, gap(tops, 5))

    # 4: dragging it down a sentence
    x, tops, mark = panel_list(3, "4 · Drag: it snaps gap to gap")
    top, was, now_ = gap(tops, 2), gap(tops, 5), gap(tops, 7)
    s.o.insert(mark, f'<rect x="{x + 22}" y="{was + 2}" width="{PW - 30}" height="{now_ - was - 4}" rx="4" fill="{PRESSED}"/>')
    picked_range(x, top, now_, states=("rest", "drag"), labels=("14:40", "17:05"), strong=(False, True))
    ns_cursor(s, x + 14, now_ + 24)
    marker(s, 4, x + PW + 12, now_)

    notes(s, PY + PH + 44, [
        (1, "At rest it’s quiet: a grey track down the left, dark between the two ends, and each end a small dot with its time."),
        (2, "Picking one sentence puts the two ends around it: the version before it, and after it."),
        (3, "Hovering an end turns its dot into a ring, and its rule and time darken. That’s the handle."),
        (4, "Dragging fills the ring. It snaps from gap to gap, and what it’s about to take in lights up. Shift-click still works."),
    ])
    return s.out()

# ------------------------------------------------------------------ 6 and 7: two versions
def two_columns(s, x, y, w, heads):
    """Two versions side by side, each named by a coloured dot and its name (and where it is, if not now).
    Returns each column's (x, width) and the dots' y: each version's line starts at its dot."""
    colw = (w - 24) / 2
    cols = []
    for i, (color, name, at) in enumerate(heads):
        cx = x + 8 + i * (colw + 8)
        s.circle(cx + 18, y, 6, fill=color)
        s.text(cx + 32, y + 5, name, 13.5, INK, 700)
        if at: s.text(cx + 32 + tw(name, 13.5) + 10, y + 5, at, 12, color, 700)
        cols.append((cx, colw))
    return cols, y

def from_to(s, cols, y):
    """Which is compared from, and which to: small words over the names, and an arrow between them."""
    for (cx, cw), word, color in zip(cols, ("FROM", "TO"), (VER_A, VER_B)):
        s.text(cx + 12, y - 16, word, 10, color, 700)
    mid = (cols[0][0] + cols[0][1] + cols[1][0]) / 2
    s.circle(mid, y, 11, fill=SURFACE, stroke=EDGE)
    s.path(f"M{mid - 5},{y} L{mid + 5},{y} M{mid + 1},{y - 4} L{mid + 5},{y} L{mid + 1},{y + 4}", stroke=INK, sw=1.6)

def side_rows(s, x, cols, y, rows):
    """Rows by time across two columns: a row with `col` sits in that column; others span both.
    Returns where it ends, each row's top, and where they parted."""
    tops, split = [], None
    for r in rows:
        k = r.get("k", "row")
        if "col" in r:
            cx, cw = cols[r["col"]]
            cx, cw = cx + 6, cw - 6
        else:
            cx, cw = cols[0][0] + 6, cols[1][0] + cols[1][1] - cols[0][0] - 6
        if k in ("parted", "split"): split = y + 11
        tops.append(y)
        y, _ = sentences(s, cx, y, cw, [{key: v for key, v in r.items() if key != "col"}])
    return y, tops, split

def lanes(s, cols, hy, end, split, points=None, right=None):
    """Each version's line, out of its dot: Main's runs on down through what both have; the draft's bends
    into it where they parted. `points`: per version, (y, label, state) for its handle, or None for no handles
    (a merge can't be scrubbed)."""
    ax, bx = cols[0][0] + 18, cols[1][0] + 18
    for (x_, color, (cx, cw)), i in zip(((ax, VER_A, cols[0]), (bx, VER_B, cols[1])), (0, 1)):
        bottom = split if i == 0 else split - 26
        pt = points[i] if points else None
        if pt and pt[0] > hy + 16:
            s.line(x_, hy, x_, pt[0], color, 1.8, "3 3")
            s.line(x_, pt[0], x_, bottom, color, 2)
        else:
            s.line(x_, hy, x_, bottom, color, 2)
    s.line(ax, split, ax, end, FAINT, 2)
    s.path(f"M{bx},{split - 26} C{bx},{split - 4} {bx - 12},{split} {bx - 30},{split} L{ax},{split}", stroke=VER_B, sw=2)
    s.circle(ax, split, 4, fill=INK)
    if points:
        for (x_, color, (cx, cw)), pt in zip(((ax, VER_A, cols[0]), (bx, VER_B, cols[1])), points):
            y, label, state = pt
            stub(s, x_, y, cx + cw - 8, label, color, state != "rest")
            handle(s, x_, y, color, state)

def side_by_side():
    H = 900
    s = page(H, "Two versions side by side: from one, to the other, each scrubbable",
             "Each version’s line is its own track, with a handle at the point it’s compared at. Small words over the names, and an arrow between them, say which way the comparison goes.")
    PY, PH = 124, 600
    WP = (W - 64 - 24) / 2

    def rows(moved=False):
        return [
            dict(k="day", t="Today"),
            dict(CHEE_CFG, col=1, wrap=30),
            dict(PCR, col=1, wrap=30),
            dict(MIMI, col=0, wrap=30, muted=moved),
            dict(NB, col=0, wrap=30),
            dict(k="day", t="Yesterday"),
            dict(MADE, col=1, wrap=30),
            dict(k="split"),
            dict(Y1, wrap=80, muted=True), dict(Y2, wrap=80, muted=True),
        ]

    # 1: both as they are now
    x = 32
    frame(s, x, PY, WP, PH, "1 · From Main to Hold-out split, both now")
    cols, hy = two_columns(s, x, PY + 76, WP, [(VER_A, "Main", None), (VER_B, "Hold-out split", None)])
    from_to(s, cols, hy)
    end, tops, split = side_rows(s, x, cols, hy + 30, rows())
    lanes(s, cols, hy, end - 8, split, points=[(hy + 18, "now", "rest"), (hy + 18, "now", "rest")])
    marker(s, 1, (cols[0][0] + cols[0][1] + cols[1][0]) / 2, hy + 30)
    marker(s, 2, cols[0][0] + 44, hy + 36)

    # 2: Main scrubbed back, its handle hovered
    x = 32 + WP + 24
    frame(s, x, PY, WP, PH, "2 · Main dragged back to before Mimi’s figures")
    cols, hy = two_columns(s, x, PY + 76, WP, [(VER_A, "Main", "10:45"), (VER_B, "Hold-out split", None)])
    from_to(s, cols, hy)
    end, tops, split = side_rows(s, x, cols, hy + 30, rows(moved=True))
    pa = tops[4] - 2
    lanes(s, cols, hy, end - 8, split, points=[(pa, "10:45", "hover"), (hy + 18, "now", "rest")])
    ns_cursor(s, cols[0][0] + 18, pa + 22)
    marker(s, 3, cols[0][0] + cols[0][1] - 90, pa)
    marker(s, 4, cols[0][0] + 130, hy)

    notes(s, PY + PH + 44, [
        (1, "FROM and TO over the names, and an arrow between them: the diff is what Hold-out split has that Main hasn’t."),
        (2, "Each version’s point is a handle on its own line, at rest a small dot in its colour with its time: here both are at “now”."),
        (3, "Dragging Main’s handle down its line scrubs Main back. The line is dashed above it, and what came later in Main fades. Hold-out split stays put."),
        (4, "The name says where it is when that isn’t now: the time, in its colour."),
    ])
    return s.out()

def merging():
    H = 900
    s = page(H, "Merging, in the same columns",
             "The result sits over both versions, and both lines run up into it. What both sides touched is marked across the middle.")
    PY, PH = 124, 620
    WP = (W - 64 - 24) / 2
    x = 32
    frame(s, x, PY, WP, PH, "Merging Hold-out split into Main")
    ry = PY + 78
    cols, hy = two_columns(s, x, ry + 44, WP, [(VER_A, "Main", None), (VER_B, "Hold-out split", None)])
    ax, bx = cols[0][0] + 18, cols[1][0] + 18
    s.line(ax, ry, ax, hy, VER_A, 2)
    s.path(f"M{bx},{hy} L{bx},{ry + 22} C{bx},{ry + 4} {bx - 12},{ry} {bx - 30},{ry} L{ax},{ry}", stroke=VER_B, sw=2)
    s.circle(ax, ry, 7, fill=SURFACE, stroke=INK, sw=2, dash="2.6 2.2")
    s.text(ax + 14, ry - 8, "Merge result", 13.5, INK, 700)
    s.text(ax + 14 + tw("Merge result", 13.5) + 8, ry - 8, "preview", 11.5, MUTED)
    s.circle(x + WP - 186, ry - 12, 4, fill=NOTE)
    s.text(x + WP - 176, ry - 8, "1 document to look over", 11.5, NOTE, 700)
    s.circle(ax, hy, 6, fill=VER_A)
    end, tops, split = side_rows(s, x, cols, hy + 18, [
        dict(k="day", t="Today"),
        dict(CHEE_CFG, col=1, wrap=30),
        dict(PCR, col=1, wrap=30),
        dict(t="Mimi changed config.yaml and make_figures.py", who=["mimi"], time="12:40", col=0, wrap=30),
        dict(NB, col=0, wrap=30),
        dict(k="day", t="Yesterday"),
        dict(MADE, col=1, wrap=30),
        dict(k="split"),
        dict(Y1, wrap=80, muted=True), dict(Y2, wrap=80, muted=True),
    ])
    lanes(s, cols, hy, end - 8, split)
    mid = (cols[0][0] + cols[0][1] + cols[1][0]) / 2
    yb, ya = tops[1] + 20, tops[3] + 20
    bx, ax = cols[1][0] + 2, cols[0][0] + cols[0][1] - 2
    s.path(f"M{bx},{yb} L{mid},{yb} L{mid},{ya} L{ax},{ya}", stroke=NOTE, sw=1.4, dash="4 3")
    for cx, yy in ((bx, yb), (ax, ya)):
        s.circle(cx, yy, 4, fill=NOTE)
    s.text(mid - 14, (ya + yb) / 2 + 4, "both changed config.yaml", 11.5, NOTE, 700, "end")
    marker(s, 1, cols[1][0] - 20, ry - 12)
    marker(s, 2, mid - 14 - tw("both changed config.yaml", 11.5) - 18, (ya + yb) / 2)

    nx = x + WP + 48
    for i, (n, t) in enumerate([
        (1, "Both lines run up into the result’s ring: it’s what they become. It’s the only name with more beside it: that it’s a preview, and what to look over."),
        (2, "A document both sides changed is marked in both columns, with a line across the middle. That’s what to look over before accepting."),
        (3, "Unlike comparing, nothing here scrubs: a merge is always the two as they are now. So the lines have no handles, and there’s no FROM and TO, just the result over both."),
    ]):
        ny = PY + 30 + i * 96
        marker(s, n, nx, ny)
        para(s, nx + 22, ny + 4, t, 80, 13.5, INK, 20)
    return s.out()

for name, fn in (("1-today", today), ("2-stretches", stretches), ("3-opening", opening), ("4-where", architecture),
                 ("5-comparing", comparing), ("6-side-by-side", side_by_side), ("7-merging", merging)):
    open(f"{OUT}/history-panel-{name}.svg", "w").write(fn())
    print(name)
