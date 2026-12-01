#!/usr/bin/env python3
"""Ekstrak rekap Trishaland dari PDF (show/live/offair/konser) ke JSON.
Sumber: fanbase-project/public/pdf/*.pdf → prisma/data/rekap.json.
Jalankan manual saat PDF berubah:

    python3 scripts/snapshot-rekap.py
"""
import json
import os
import re
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PDFDIR = os.path.normpath(os.path.join(ROOT, "..", "fanbase-project", "public", "pdf"))
OUTFILE = os.path.join(ROOT, "prisma", "data", "rekap.json")


def extract(pdf, x, y, w, h, layout=True):
    args = ["pdftotext"]
    if layout:
        args.append("-layout")
    args += ["-x", str(x), "-y", str(y), "-W", str(w), "-H", str(h), f"{PDFDIR}/{pdf}", "-"]
    out = subprocess.run(args, capture_output=True, text=True).stdout
    return out.replace("\f", "").splitlines()


def cells(line):
    return [c.strip() for c in re.split(r"\s{2,}", line.strip()) if c.strip()]


DATE = re.compile(r"^\d{1,2}\.\d{1,2}\.\d{4}$")


def to_iso(d):
    day, month, year = d.split(".")
    return f"{year}-{int(month):02d}-{int(day):02d}"


SETLISTS = {
    "RKJ",
    "Pajama Drive",
    "TWT",
    "Aitakatta",
    "Ramune",
    "Kira Kira Girls",
    "CMR",
    "Banzai",
    "JKT48 School",
    "Anak King",
    "Theater 12th Anniv",
    "Theather 12th Anniv",
    "The Battle Dancing Queen",
    "Quit Game",
    "Catra Actra",
    "Catur Asta",
}
KETERANGAN = {
    "Shonichi",
    "Shonichi BD",
    "Backdancers",
    "PONIAN!!!",
    "Global Center",
    "Pink no Kiss",
    "Senshuuraku",
    "Event Ramadhan",
    "Debut",
    "On Air",
}


def norm_song(s):
    s = re.sub(r"\s+", " ", s).strip().rstrip(")")
    low = s.lower()
    if "nageki" in low:
        return "Koi No Plan, Revolusi Rio, Nageki no Figure, Nagisa no Cherry"
    if "koi no plan" in low:
        return "Koi No Plan, Revolusi Rio (Monolog)"
    if "tenshi" in low:
        return "Tenshi no Shippo"
    if "fin" in low and "miracle" in low:
        return "Finland Miracle"
    if "gomen ne" in low:
        return "Gomen Ne Jewel"
    return s


def is_header(line):
    low = line.lower()
    return "keterangan" in low or low.startswith("show ") or low.startswith("no ")


def norm_member(m):
    return m.strip().title() if m.strip().lower() != "intan" else "Intan"


performances = []

# ---------------- SHOW ----------------
# Tabel A: backdancer
for line in extract("show.pdf", 208, 40, 128, 545):
    f = cells(line)
    if len(f) >= 5 and f[0].isdigit() and DATE.match(f[2]):
        performances.append(
            {
                "category": "show",
                "section": "backdancer",
                "stageType": f[1],
                "performedAt": to_iso(f[2]),
                "setlist": f[3],
                "songs": [{"title": norm_song(" ".join(f[4:])), "role": "main"}],
                "sortOrder": int(f[0]),
            }
        )

# Tabel C: special / bonus song
buf = ""
for line in extract("show.pdf", 490, 40, 150, 545):
    stripped = line.strip()
    f = cells(line)
    if len(f) >= 4 and f[0].isdigit() and any(DATE.match(c) for c in f):
        di = next(i for i, c in enumerate(f) if DATE.match(c))
        no = f[0]
        keterangan = " ".join(f[1:di]) or None
        if keterangan and keterangan.isdigit():
            keterangan = None
        date = f[di]
        rest = f[di + 1 :]
        setlist = rest[0] if rest and rest[0] in SETLISTS else None
        bonus = " ".join(rest[1:] if setlist else rest)
        if buf:
            bonus = (buf + " " + bonus).strip()
            buf = ""
        performances.append(
            {
                "category": "show",
                "section": "special",
                "stageType": keterangan,
                "performedAt": to_iso(date),
                "setlist": setlist,
                "songs": [{"title": bonus, "role": "bonus"}] if bonus else [],
                "sortOrder": int(no),
                "sourceNo": int(no),
            }
        )
    elif stripped and not is_header(stripped):
        buf = (buf + " " + stripped).strip()

# Tabel B: theater show (unit song)
buf = ""
for line in extract("show.pdf", 344, 40, 142, 545):
    stripped = line.strip()
    m = re.match(r"^(\d+)\s+(\d{1,2}\.\d{1,2}\.\d{4})\b(.*)$", stripped)
    if m:
        no, date, rest = m.groups()
        f = cells(rest)
        setlist = keterangan = None
        i = 0
        if f and f[0] in SETLISTS:
            setlist = f[0]
            i += 1
        if i < len(f) and f[i] in KETERANGAN:
            keterangan = f[i]
            i += 1
        unit = " ".join(f[i:]).strip()
        if buf:
            unit = (buf + " " + unit).strip()
            buf = ""
        performances.append(
            {
                "category": "show",
                "section": "theater",
                "stageType": keterangan,
                "performedAt": to_iso(date),
                "setlist": setlist,
                "songs": [{"title": norm_song(unit), "role": "unit"}] if unit else [],
                "sortOrder": int(no),
                "sourceNo": int(no),
            }
        )
    elif stripped in SETLISTS:
        if performances:
            performances[-1]["setlist"] = stripped
    elif stripped and not is_header(stripped):
        buf = (buf + " " + stripped).strip()

# ---------------- LIVE ----------------
live_no = 0
for line in extract("live.pdf", 45, 0, 405, 595):
    f = cells(line)
    if len(f) >= 4 and f[0].isdigit() and DATE.match(f[2]):
        live_no += 1
        name = f[1]
        if name.count("(") > name.count(")"):
            name += ")"
        performances.append(
            {
                "category": "live",
                "section": "idn-live",
                "name": name,
                "performedAt": to_iso(f[2]),
                "channel": f[4] if len(f) > 4 else None,
                "with": [norm_member(x) for x in f[3].split(",")],
                "sortOrder": live_no,
            }
        )

for line in extract("live.pdf", 500, 0, 285, 595):
    f = cells(line)
    if len(f) >= 3 and f[0].isdigit() and DATE.match(f[-1]):
        performances.append(
            {
                "category": "live",
                "section": "event-ofc",
                "name": " ".join(f[1:-1]),
                "performedAt": to_iso(f[-1]),
            }
        )

# ---------------- OFF AIR / ON AIR ----------------
off_no = 0
for line in extract("offair.pdf", 36, 45, 372, 320):
    f = cells(line)
    if not f:
        continue
    if f[0] == "Debut" or f[0].isdigit():
        if f[0].isdigit():
            off_no += 1
        di = next((i for i, c in enumerate(f) if DATE.match(c)), None)
        if di is None:
            continue
        stage = " ".join(f[1:di]) or None
        date = f[di]
        rest = f[di + 1 :]
        end = None
        if rest and DATE.match(rest[0]):
            end = to_iso(rest[0])
            name = None
            loc = " ".join(rest[1:]) if len(rest) > 1 else None
        else:
            name = rest[0] if rest else None
            loc = " ".join(rest[1:]) if len(rest) > 1 else None
        performances.append(
            {
                "category": "offair",
                "section": "offair",
                "name": name,
                "stageType": stage,
                "performedAt": to_iso(date),
                "endDate": end,
                "location": loc,
                "sortOrder": off_no,
            }
        )

on_no = 0
for line in extract("offair.pdf", 445, 45, 230, 160):
    f = cells(line)
    if len(f) >= 4 and f[0].isdigit() and DATE.match(f[2]):
        on_no += 1
        performances.append(
            {
                "category": "offair",
                "section": "onair",
                "name": " ".join(f[3:]),
                "stageType": f[1],
                "performedAt": to_iso(f[2]),
                "sortOrder": on_no,
            }
        )

# ---------------- KONSER ----------------
current = None
order = 0
for line in extract("konser.pdf", 235, 50, 370, 490):
    f = cells(line)
    if not f:
        continue
    if DATE.match(f[0]):
        order += 1
        current = {
            "category": "konser",
            "section": "concert",
            "name": f[1] if len(f) > 1 else None,
            "performedAt": to_iso(f[0]),
            "songs": [],
            "sortOrder": order,
        }
        performances.append(current)
        if len(f) > 2:
            current["songs"].append({"title": " ".join(f[2:]), "role": "main"})
    elif current is not None:
        current["songs"].append({"title": " ".join(f), "role": "main"})

members = sorted({m for p in performances for m in p.get("with", [])})


def clean(obj):
    if isinstance(obj, str):
        return obj.replace("\u201d", "").replace("\u201c", "").replace("\u2019", "'").strip()
    if isinstance(obj, list):
        return [clean(x) for x in obj]
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    return obj


performances = clean(performances)

out = {
    "categories": [
        {"key": "show", "label": "Show", "description": "Rekap theater show, backdancer, dan unit song Trisha.", "sortOrder": 1, "sourcePdf": "/pdf/show.pdf"},
        {"key": "live", "label": "Live", "description": "Penampilan live Trisha di IDN Live dan event OFC.", "sortOrder": 2, "sourcePdf": "/pdf/live.pdf"},
        {"key": "offair", "label": "Off Air", "description": "Kegiatan off air dan on air Trisha.", "sortOrder": 3, "sourcePdf": "/pdf/offair.pdf"},
        {"key": "konser", "label": "Konser", "description": "Konser dan anniversary JKT48 yang diikuti Trisha.", "sortOrder": 4, "sourcePdf": "/pdf/konser.pdf"},
    ],
    "members": members,
    "performances": performances,
}

with open(OUTFILE, "w") as fh:
    json.dump(out, fh, indent=2, ensure_ascii=False)

counts = {}
for p in performances:
    counts[(p["category"], p["section"])] = counts.get((p["category"], p["section"]), 0) + 1
print("counts:", counts)
print("total:", len(performances), "members:", members)
