"""Scarica da OpenStreetMap i luoghi abbandonati della Sicilia e li salva in
data/osm-sicilia.json, che l'app usa quando i server Overpass sono occupati.

Uso:  python update_osm.py
Si può programmare (es. Utilità di pianificazione di Windows) una volta a settimana.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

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
OUT = Path(__file__).parent / "data" / "osm-sicilia.json"


def query(selector):
    return f'[out:json][timeout:120];nwr{selector}["name"]{BBOX};out tags center;'


def fetch(endpoint, q):
    body = urllib.parse.urlencode({"data": q}).encode()
    req = urllib.request.Request(endpoint, data=body, headers={"User-Agent": "urbex-map/1.0"})
    with urllib.request.urlopen(req, timeout=150) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_selector(sel):
    for attempt in range(3):
        for ep in ENDPOINTS:
            try:
                return fetch(ep, query(sel)).get("elements", [])
            except Exception as e:  # noqa: BLE001
                print(f"    {ep.split('/')[2]}: {e}", flush=True)
        time.sleep(20 * (attempt + 1))
    return None


def main():
    found = {}
    failed = []
    for sel in SELECTORS:
        print(f"{sel} …", flush=True)
        els = fetch_selector(sel)
        if els is None:
            failed.append(sel)
            continue
        for el in els:
            found[f"{el['type']}/{el['id']}"] = el
        print(f"  {len(els)} elementi", flush=True)
        time.sleep(2)
    if not found:
        print("Nessun dato scaricato: istantanea non modificata.")
        return 1
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({"updated": int(time.time() * 1000), "elements": list(found.values())},
                              ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Salvati {len(found)} elementi in {OUT}")
    if failed:
        print("Tipi non scaricati (riprova più tardi):", ", ".join(failed))
    return 0


if __name__ == "__main__":
    sys.exit(main())
