"""Aggiorna la copia di riserva dei dati, data/osm-sicilia.json, che l'app usa
quando i server sono occupati o rifiutano le richieste:
  - "elements": luoghi abbandonati della Sicilia da OpenStreetMap
  - "wikidata": luoghi abbandonati di tutta Italia da Wikidata (più la selezione curata)

Uso:  python update_osm.py                 (tutto)
      python update_osm.py --solo-wikidata (solo Wikidata, veloce)
GitHub lo lancia da solo ogni lunedì (.github/workflows/aggiorna-dati.yml).
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE / "data" / "osm-sicilia.json"
UA = {"User-Agent": "urbex-map/1.0 (mappa luoghi abbandonati)"}

# ---------- OpenStreetMap ----------
ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
BBOX = "(35.4,11.9,38.85,15.7)"
# Una richiesta per tipo: query piccole passano anche quando i server sono carichi.
SELECTORS = [
    '["abandoned"="yes"]', '["building"="ruins"]', '["ruins"="yes"]',
    '["abandoned:building"]', '["disused:building"]',
    '["abandoned:railway"="station"]', '["railway"="abandoned_station"]',
    '["abandoned:amenity"]', '["disused:amenity"]', '["abandoned:man_made"]',
    '["historic"="ruins"]',
]


def overpass(endpoint, q):
    body = urllib.parse.urlencode({"data": q}).encode()
    req = urllib.request.Request(endpoint, data=body, headers=UA)
    with urllib.request.urlopen(req, timeout=150) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_selector(sel):
    q = f'[out:json][timeout:120];nwr{sel}["name"]{BBOX};out tags center;'
    for attempt in range(3):
        for ep in ENDPOINTS:
            try:
                return overpass(ep, q).get("elements", [])
            except Exception as e:  # noqa: BLE001
                print(f"    {ep.split('/')[2]}: {e}", flush=True)
        time.sleep(20 * (attempt + 1))
    return None


def fetch_osm(previous):
    found, failed = {}, []
    for sel in SELECTORS:
        print(f"OSM {sel} …", flush=True)
        els = fetch_selector(sel)
        if els is None:
            failed.append(sel)
            continue
        for el in els:
            found[f"{el['type']}/{el['id']}"] = el
        print(f"  {len(els)} elementi", flush=True)
        time.sleep(2)
    if failed:
        # Per i tipi non scaricati tengo gli elementi della copia precedente.
        print("  Tipi non scaricati, tengo i dati precedenti:", ", ".join(failed))
        for el in previous:
            found.setdefault(f"{el['type']}/{el['id']}", el)
    return list(found.values())


# ---------- Wikidata ----------
def curated_ids():
    text = (HERE / "data.js").read_text(encoding="utf-8")
    block = text[text.index("const CURATED"):text.index("];", text.index("const CURATED"))]
    return re.findall(r"qid: '(Q\d+)'", block)


def wikidata_query():
    ids = " ".join("wd:" + q for q in curated_ids())
    return f"""
      SELECT ?i ?iLabel ?iDescription ?c ?img ?itw ?enw ?instLabel WHERE {{
        {{ ?i wdt:P5817 ?s. VALUES ?s {{ wd:Q63065035 wd:Q56651571 wd:Q104664889 }} ?i wdt:P17 wd:Q38. }}
        UNION {{ VALUES ?t {{ wd:Q74047 wd:Q350895 wd:Q106765618 }} ?i wdt:P31 ?t; wdt:P17 wd:Q38. }}
        UNION {{ VALUES ?i {{ {ids} }} }}
        ?i wdt:P625 ?c.
        OPTIONAL {{ ?i wdt:P18 ?img }}
        OPTIONAL {{ ?i wdt:P31 ?inst }}
        OPTIONAL {{ ?itw schema:about ?i; schema:isPartOf <https://it.wikipedia.org/> }}
        OPTIONAL {{ ?enw schema:about ?i; schema:isPartOf <https://en.wikipedia.org/> }}
        SERVICE wikibase:label {{ bd:serviceParam wikibase:language "it,en". }}
      }}"""


def fetch_wikidata():
    url = "https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"format": "json", "query": wikidata_query()})
    for attempt, pause in enumerate([0, 10, 30, 60]):
        time.sleep(pause)
        try:
            print("Wikidata …", flush=True)
            req = urllib.request.Request(url, headers={**UA, "Accept": "application/sparql-results+json"})
            with urllib.request.urlopen(req, timeout=90) as r:
                rows = json.loads(r.read().decode("utf-8"))["results"]["bindings"]
            # Salvo solo il testo dei valori: il file resta più leggero.
            out = [{k: v["value"] for k, v in row.items()} for row in rows]
            print(f"  {len(out)} righe", flush=True)
            return out
        except Exception as e:  # noqa: BLE001
            print(f"  fallito: {e}", flush=True)
    return None


def main():
    only_wd = "--solo-wikidata" in sys.argv
    previous = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    elements = previous.get("elements", []) if only_wd else fetch_osm(previous.get("elements", []))
    wikidata = fetch_wikidata()
    if wikidata is None:
        print("Wikidata non raggiungibile: tengo i dati precedenti.")
        wikidata = previous.get("wikidata", [])
    if not elements and not wikidata:
        print("Nessun dato scaricato: copia non modificata.")
        return 1
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({"updated": int(time.time() * 1000), "elements": elements, "wikidata": wikidata},
                              ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Salvati {len(elements)} elementi OSM e {len(wikidata)} righe Wikidata in {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
