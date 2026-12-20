"""Jeonse Radar — local web app.

Run:
    pip install -r requirements.txt
    cp .env.example .env   # then put your NEBIUS_API_KEY (and optionally TAVILY_API_KEY) in .env
    python app.py          # http://localhost:5000

Every model call goes to Nebius Token Factory (api.tokenfactory.nebius.com/v1).
"""
from __future__ import annotations

import json
import os
import tempfile
import uuid
from pathlib import Path
from typing import Any, Iterator, Optional

from flask import Flask, Response, jsonify, request, send_from_directory

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
FIXTURES = ROOT / "fixtures"


def _load_dotenv() -> None:
    """Tiny .env loader (KEY=VALUE lines) so `python app.py` just works."""
    env_path = ROOT / ".env"
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()

from radar.nebius_client import NebiusClient, NebiusError  # noqa: E402
from radar.pipeline import AuditPipeline  # noqa: E402

app = Flask(__name__, static_folder=str(STATIC), static_url_path="")

ALLOWED = {".png", ".jpg", ".jpeg", ".webp"}
MAX_PAGES = 8


@app.get("/")
def index() -> Response:
    return send_from_directory(STATIC, "index.html")


@app.get("/api/health")
def health() -> Response:
    mock = os.environ.get("JEONSE_MOCK", "") == "1"
    return jsonify(
        {
            "ok": True,
            "nebius_configured": bool(os.environ.get("NEBIUS_API_KEY")),
            "tavily_configured": bool(os.environ.get("TAVILY_API_KEY")),
            "mock": mock,
        }
    )


def _sse(event: dict) -> str:
    return "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"


def _mock_stream(tmpdir: str) -> Iterator[str]:
    fixture = FIXTURES / "sample_report.json"
    if not fixture.exists():
        yield _sse({"type": "error", "message": "JEONSE_MOCK is set but fixtures/sample_report.json is missing."})
        return
    report = json.loads(fixture.read_text(encoding="utf-8"))
    steps = [
        ("read", "start", "3 page(s) → nvidia/Nemotron-3.5-Super-VL"),
        ("read", "done", "replay fixture"),
        ("checks", "start", "owner match · senior claims · deposit gap"),
        ("checks", "done", "owner: mismatch · gap ₩145,000,000"),
        ("ground", "start", "Tavily search for the rules that apply"),
        ("ground", "done", "replay fixture"),
        ("analyze", "start", "risk report ← nvidia/Nemotron-3.5-Super-VL"),
        ("analyze", "done", "replay fixture"),
        ("challenge", "start", "second reviewer → deepseek-ai/DeepSeek-V4.1-Flash-1017"),
        ("challenge", "done", "replay fixture"),
        ("report", "start", "assembling the report"),
    ]
    import time as _time
    for step_id, status, detail in steps:
        if status == "start":
            _time.sleep(0.4)
        yield _sse({"type": "step", "id": step_id, "status": status, "detail": detail})
    yield _sse({"type": "report", "report": report})


@app.post("/api/audit")
def audit() -> Response:
    files = request.files.getlist("pages")
    language = request.form.get("language", "en")
    if language not in ("en", "ko"):
        language = "en"
    market_raw = (request.form.get("market_price") or "").replace(",", "").strip()
    market_price: Optional[int] = None
    if market_raw:
        try:
            market_price = int(float(market_raw))
            if market_price <= 0:
                market_price = None
        except ValueError:
            market_price = None

    if not files:
        return jsonify({"ok": False, "error": "no pages uploaded"}), 400
    if len(files) > MAX_PAGES:
        return jsonify({"ok": False, "error": f"too many pages (max {MAX_PAGES})"}), 400

    tmpdir = tempfile.mkdtemp(prefix="jeonse-radar-")
    page_paths = []
    for index, storage in enumerate(files):
        ext = Path(storage.filename or "").suffix.lower()
        if ext not in ALLOWED:
            return jsonify({"ok": False, "error": f"unsupported file type: {ext}"}), 400
        path = os.path.join(tmpdir, f"page-{index + 1:02d}{ext}")
        storage.save(path)
        page_paths.append(path)

    mock = os.environ.get("JEONSE_MOCK", "") == "1"

    def stream() -> Iterator[str]:
        if mock:
            yield from _mock_stream(tmpdir)
            return
        try:
            client = NebiusClient.from_env()
        except Exception as exc:  # pragma: no cover
            yield _sse({"type": "error", "message": str(exc)})
            return
        if not client.configured:
            yield _sse(
                {
                    "type": "error",
                    "message": "NEBIUS_API_KEY is not set. Copy .env.example to .env, add your "
                    "Nebius Token Factory API key, and restart the app.",
                }
            )
            return
        import queue
        import threading

        events: "queue.Queue[Optional[dict]]" = queue.Queue()
        pipeline = AuditPipeline(client=client, emit=lambda event: events.put(event))

        def worker() -> None:
            try:
                report = pipeline.run(
                    page_paths=page_paths, market_price_krw=market_price, language=language
                )
                events.put({"type": "report", "report": report})
            except NebiusError as exc:
                events.put({"type": "error", "message": f"Nebius Token Factory error: {exc}"})
            except Exception as exc:  # noqa: BLE001
                events.put({"type": "error", "message": f"{type(exc).__name__}: {exc}"})
            finally:
                events.put(None)

        threading.Thread(target=worker, daemon=True).start()
        while True:
            event = events.get()
            if event is None:
                break
            yield _sse(event)

    return Response(
        stream(),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    print(f"Jeonse Radar → http://localhost:{port}")
    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)
