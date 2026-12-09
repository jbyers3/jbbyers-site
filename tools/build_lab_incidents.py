"""Build the Shiru walkthrough data for /lab.

Runs Shiru's offline model (deterministic, no API key, no network) on three
synthetic incidents and writes the results to site/lab/data/shiru-incidents.json.

    pip install -e path/to/shiru
    python3 tools/build_lab_incidents.py
"""
import json
import pathlib

from shiru.engine import Shiru, likelihood_label
from shiru.models import Incident
from shiru.providers import MockProvider

OUT = pathlib.Path(__file__).resolve().parent.parent / "site" / "lab" / "data" / "shiru-incidents.json"

INCIDENTS = [
    {
        "id": "LAB-101", "app": "demo-commerce", "severity": "high",
        "title": "Checkout slows to a crawl at lunch",
        "description": "Customers report checkout taking 20+ seconds. No errors, just slow.",
        "signals": [
            {"source": "SQL Server", "resource": "query-hash-demo-02", "metric": "long_running_query", "value": 95, "unit": "s", "status": "critical"},
            {"source": "SQL Server", "resource": "query-hash-demo-01", "metric": "expensive_query_cpu", "value": 3100, "unit": "ms", "status": "warning"},
            {"source": "CloudWatch", "resource": "demo-instance", "metric": "cpu_utilization", "value": 71, "unit": "%", "status": "warning"},
            {"source": "CloudWatch", "resource": "demo-volume", "metric": "read_latency", "value": 24, "unit": "ms", "status": "warning"},
            {"source": "Dynatrace", "resource": "demo-api", "metric": "response_p95", "value": 820, "unit": "ms", "status": "warning"},
            {"source": "Dynatrace", "resource": "demo-api", "metric": "error_rate", "value": 0.4, "unit": "%", "status": "healthy"},
            {"source": "TLS", "resource": "demo-api", "metric": "certificate_days_remaining", "value": 18, "unit": "days", "status": "warning"},
            {"source": "CyberArk", "resource": "demo-service-account", "metric": "rotation_age", "value": 42, "unit": "days", "status": "warning"},
        ],
    },
    {
        "id": "LAB-102", "app": "demo-orders", "severity": "high",
        "title": "Nightly orders load ran into business hours",
        "description": "The overnight orders load was still running at 8:40 a.m. Order lookups are timing out.",
        "signals": [
            {"source": "SQL Server", "resource": "demo_orders", "metric": "blocked_sessions", "value": 14, "status": "critical"},
            {"source": "SQL Server", "resource": "spid-demo-88", "metric": "head_blocker_wait", "value": 420, "unit": "s", "status": "critical"},
            {"source": "SSIS", "resource": "orders_nightly_load", "metric": "etl_job_duration", "value": 312, "unit": "min", "status": "warning"},
            {"source": "SQL Server", "resource": "demo-sql-01", "metric": "page_life_expectancy", "value": 140, "unit": "s", "status": "warning"},
            {"source": "CloudWatch", "resource": "demo-sql-01", "metric": "cpu_utilization", "value": 44, "unit": "%", "status": "healthy"},
        ],
        "recent_changes": ["orders_nightly_load schedule change: moved from 1:00 a.m. to 3:00 a.m. on Dec 5"],
    },
    {
        "id": "LAB-103", "app": "demo-payments", "severity": "critical",
        "title": "Payment errors spike after an afternoon release",
        "description": "Card payments started failing around 2:45 p.m. The database looks quiet.",
        "signals": [
            {"source": "Dynatrace", "resource": "payments-api", "metric": "error_rate", "value": 6.2, "unit": "%", "status": "critical"},
            {"source": "Dynatrace", "resource": "payments-api", "metric": "response_p95", "value": 1900, "unit": "ms", "status": "critical"},
            {"source": "SQL Server", "resource": "demo_payments", "metric": "blocked_sessions", "value": 0, "status": "healthy"},
            {"source": "CloudWatch", "resource": "payments-node-2", "metric": "cpu_utilization", "value": 38, "unit": "%", "status": "healthy"},
            {"source": "TLS", "resource": "payments-gateway", "metric": "certificate_days_remaining", "value": 6, "unit": "days", "status": "critical"},
        ],
        "recent_changes": ["payments-api release 4.12.0 deployed at 2:40 p.m."],
        "maintenance_windows": ["CDN provider maintenance, 2:00 to 4:00 p.m."],
    },
]


def main():
    shiru = Shiru(MockProvider())
    out = []
    for raw in INCIDENTS:
        incident = Incident.from_dict(raw)
        analysis = shiru.analyze(incident)
        cited = {line for h in analysis.hypotheses for line in h.evidence} | set(analysis.at_risk)
        out.append({
            "id": incident.id, "app": incident.app, "title": incident.title,
            "severity": incident.severity, "description": incident.description,
            "recent_changes": incident.recent_changes, "maintenance_windows": incident.maintenance_windows,
            "signals": [{"text": s.render(), "status": s.status or "unknown",
                         "cited": any(s.render() in c or c in s.render() for c in cited)} for s in incident.signals],
            "classification": analysis.classification.value,
            "hypotheses": [{"rank": h.rank, "cause": h.cause, "evidence": h.evidence,
                            "likelihood": likelihood_label(h.confidence), "next_steps": h.next_steps}
                           for h in analysis.hypotheses],
            "at_risk": analysis.at_risk,
            "model": analysis.model,
        })
    OUT.write_text(json.dumps({"generated_by": "Shiru offline model (mock provider)", "incidents": out}, indent=1))
    for i in out:
        print(i["id"], i["classification"], [(h["rank"], h["cause"][:40], h["likelihood"], len(h["evidence"])) for h in i["hypotheses"]], "at_risk:", len(i["at_risk"]))


if __name__ == "__main__":
    main()
