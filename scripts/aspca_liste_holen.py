# === 1. ZWECK ===
# Holt die vollstaendige ASPCA-Pflanzenliste (giftig / ungiftig fuer Hund und
# Katze) und legt sie als JSON ab. Grundlage fuer den Abgleich mit unseren
# eigenen Pflanzendaten (scripts/aspca_abgleich.py).
#
# Warum: Auf der Seite "Ungiftige Pflanzen fuer Katzen und Hunde" stehen
# Pflanzen ohne jeden Beleg. Ein "ungiftig" ohne Quelle ist ein
# Sicherheitsversprechen, das wir nicht halten koennen.
#
# Nutzung:
#   python scripts/aspca_liste_holen.py            (nutzt vorhandenen Cache)
#   python scripts/aspca_liste_holen.py --neu      (laedt neu vom Server)
#   python scripts/aspca_liste_holen.py --details  (prueft jede Detailseite, ~10 Min.)
#
# Ergebnis: scripts/daten/aspca_liste.json

import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

# === 2. KONSTANTEN ===
BASIS = "https://www.aspca.org/pet-care/aspca-poison-control/toxic-and-non-toxic-plants"
KOPF = {"User-Agent": "Mozilla/5.0 (Donum-Dei Datenabgleich; nur Lesen)"}
PAUSE_SEK = 0.4
MAX_SEITEN = 60

# Filter der ASPCA-Seite: (Parametername, Wert, Kennung bei uns)
LISTEN = [
    ("field_toxicity_value", "01", "giftig_hund"),
    ("field_toxicity_value", "02", "giftig_katze"),
    ("field_non_toxicity_value", "01", "ungiftig_hund"),
    ("field_non_toxicity_value", "02", "ungiftig_katze"),
]

ZIEL = Path(__file__).parent / "daten" / "aspca_liste.json"

ROW = re.compile(r'<div class="views-row.*?</div>\s*(?=<div class="views-row|\Z)', re.S)
TITEL = re.compile(
    r'views-field-title">.*?<div class="plant-title-name">(.*?)</div>', re.S
)
LATEIN = re.compile(
    r'views-field-title-scientific-name">.*?<div class="plant-title-name">(.*?)</div>',
    re.S,
)
SLUG = re.compile(r'toxic-and-non-toxic-plants/([a-z0-9\-]+)"')


# === 3. HILFSFUNKTIONEN ===
def saubere(text):
    """HTML-Reste und doppelte Leerzeichen entfernen."""
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("&amp;", "&").replace("&#039;", "'").replace("&quot;", '"')
    return re.sub(r"\s+", " ", text).strip()


def seite_holen(param, wert, seite):
    frage = urllib.parse.urlencode({f"{param}[0]": wert, "page": seite})
    anfrage = urllib.request.Request(f"{BASIS}?{frage}", headers=KOPF)
    with urllib.request.urlopen(anfrage, timeout=60) as antwort:
        return antwort.read().decode("utf-8", errors="replace")


def zeilen_lesen(html):
    """Liefert (name, lateinisch, slug) je Treffer der Ergebnisliste."""
    beginn = html.find('<div class="view-content">')
    if beginn == -1:
        return []
    ende = html.find('<div class="item-list">', beginn)
    block = html[beginn : ende if ende > beginn else len(html)]

    treffer = []
    for zeile in ROW.findall(block):
        t = TITEL.search(zeile)
        l = LATEIN.search(zeile)
        s = SLUG.search(zeile)
        if not (t and s):
            continue
        treffer.append(
            {
                "name": saubere(t.group(1)),
                "lateinisch": saubere(l.group(1)) if l else "",
                "slug": s.group(1),
            }
        )
    return treffer


def liste_holen(param, wert, kennung):
    alle = {}
    for seite in range(MAX_SEITEN):
        html = seite_holen(param, wert, seite)
        treffer = zeilen_lesen(html)
        if not treffer:
            break
        vorher = len(alle)
        for e in treffer:
            alle[e["slug"]] = e
        print(f"  {kennung} Seite {seite}: {len(treffer)} Zeilen (gesamt {len(alle)})")
        if len(alle) == vorher:  # keine neuen Eintraege mehr -> Ende
            break
        time.sleep(PAUSE_SEK)
    return alle


# Die Filterlisten der ASPCA sind unvollstaendig (2026-12-09 gefunden: Hoya
# steht dort nur bei "ungiftig Katze", die Detailseite sagt Hund UND Katze).
# Massgeblich ist deshalb die Detailseite jeder Pflanze.
FELD = re.compile(r"(Non-Toxicity|Toxicity):\s*</span>(.*?)</div>", re.S)


def details_lesen(slug):
    """Liest die Einstufung von der Detailseite. None bei Fehler."""
    url = f"{BASIS}/{slug}"
    try:
        anfrage = urllib.request.Request(url, headers=KOPF)
        with urllib.request.urlopen(anfrage, timeout=60) as antwort:
            html = antwort.read().decode("utf-8", errors="replace")
    except Exception as fehler:  # Netzfehler -> Filterlisten-Wert behalten
        print(f"  [FEHLER] {slug}: {fehler}")
        return None
    listen = []
    for art, text in FELD.findall(html):
        text = saubere(text)
        vorsilbe = "ungiftig" if art == "Non-Toxicity" else "giftig"
        wort = "Non-Toxic" if art == "Non-Toxicity" else "Toxic"
        if f"{wort} to Dogs" in text:
            listen.append(f"{vorsilbe}_hund")
        if f"{wort} to Cats" in text:
            listen.append(f"{vorsilbe}_katze")
    return listen or None


# === 4. HAUPTLAUF ===
def main():
    neu = "--neu" in sys.argv
    if "--details" in sys.argv:
        details_nachziehen()
        return
    if ZIEL.exists() and not neu:
        daten = json.loads(ZIEL.read_text(encoding="utf-8"))
        print(f"Cache genutzt: {ZIEL} (abgerufen {daten.get('abgerufen')})")
        print(f"Eintraege: {len(daten['pflanzen'])}")
        return

    ergebnis = {}
    for param, wert, kennung in LISTEN:
        print(f"Lade {kennung} ...")
        for slug, e in liste_holen(param, wert, kennung).items():
            eintrag = ergebnis.setdefault(
                slug,
                {
                    "name": e["name"],
                    "lateinisch": e["lateinisch"],
                    "slug": slug,
                    "listen": [],
                },
            )
            eintrag["listen"].append(kennung)

    ZIEL.parent.mkdir(parents=True, exist_ok=True)
    ZIEL.write_text(
        json.dumps(
            {
                "quelle": BASIS,
                "abgerufen": time.strftime("%Y-%m-%d"),
                "hinweis": "listen: giftig_hund | giftig_katze | ungiftig_hund | ungiftig_katze",
                "pflanzen": sorted(ergebnis.values(), key=lambda x: x["slug"]),
            },
            ensure_ascii=False,
            indent=1,
        ),
        encoding="utf-8",
    )
    print(f"\nGeschrieben: {ZIEL}")
    print(f"Eintraege gesamt: {len(ergebnis)}")
    print("Tipp: danach --details laufen lassen (Filterlisten sind unvollstaendig).")


def details_nachziehen():
    """Prueft jeden Eintrag an seiner Detailseite und korrigiert 'listen'."""
    daten = json.loads(ZIEL.read_text(encoding="utf-8"))
    geaendert = 0
    for i, p in enumerate(daten["pflanzen"], 1):
        listen = details_lesen(p["slug"])
        if listen is not None and sorted(listen) != sorted(p["listen"]):
            print(f"  {p['slug']}: {sorted(p['listen'])} -> {sorted(listen)}")
            p["listen"] = listen
            geaendert += 1
        if i % 100 == 0:
            print(f"  ... {i}/{len(daten['pflanzen'])}")
        time.sleep(PAUSE_SEK)
    daten["details_geprueft"] = time.strftime("%Y-%m-%d")
    ZIEL.write_text(json.dumps(daten, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"\nDetailseiten geprueft: {len(daten['pflanzen'])}, korrigiert: {geaendert}")


if __name__ == "__main__":
    main()
