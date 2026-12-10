"""Build the Hakaru walkthrough data for /lab.

Runs Shiru's offline model on the lab's three synthetic incidents, then has
Hakaru's offline investigators weigh Shiru's explanations. Deterministic, no
API key, no network. Writes site/lab/data/hakaru-weighings.json.

    pip install -e path/to/shiru -e path/to/hakaru
    python3 tools/build_lab_weighings.py
"""
import json
import pathlib

from build_lab_incidents import INCIDENTS
from hakaru.cases import case_from_shiru
from hakaru.engine import Hakaru
from hakaru.providers import MockProvider as HakaruMock
from shiru.engine import Shiru
from shiru.models import Incident
from shiru.providers import MockProvider as ShiruMock

OUT = pathlib.Path(__file__).resolve().parent.parent / "site" / "lab" / "data" / "hakaru-weighings.json"


def main():
    shiru, hakaru = Shiru(ShiruMock()), Hakaru(HakaruMock())
    out = []
    for raw in INCIDENTS:
        analysis = shiru.analyze(Incident.from_dict(raw)).to_dict()
        w = hakaru.weigh(case_from_shiru(raw, analysis)).to_dict()
        w["id"] = f"W-{raw['id']}"  # stable across rebuilds
        for key in ("started_at", "finished_at"):
            w.pop(key)
        out.append({"id": raw["id"], "title": raw["title"], "severity": raw["severity"], "weighing": w})
    OUT.write_text(json.dumps({"generated_by": "Hakaru offline investigators (mock provider) on Shiru's offline analyses",
                               "weighings": out}, indent=1))
    for item in out:
        v = item["weighing"]["verdict"]
        print(item["id"], v["status"], v["leading"], "dissent:", v["dissent"], "ruled out:", [r["position"] for r in v["ruled_out"]])


if __name__ == "__main__":
    main()
