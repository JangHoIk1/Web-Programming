"""Nebius Token Factory client (OpenAI-compatible chat completions).

Every model call in Jeonse Radar goes through here, directly against
https://api.tokenfactory.nebius.com/v1/ -- no third-party router.
The API key is read from the NEBIUS_API_KEY environment variable only.
"""
from __future__ import annotations

import base64
import json
import mimetypes
import os
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import requests

DEFAULT_BASE_URL = "https://api.tokenfactory.nebius.com/v1"


class NebiusError(RuntimeError):
    pass


@dataclass
class CallRecord:
    step: str
    model: str
    seconds: float
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    ok: bool = True
    error: str = ""

    def as_dict(self) -> Dict[str, Any]:
        return {
            "step": self.step,
            "model": self.model,
            "seconds": round(self.seconds, 2),
            "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens,
            "ok": self.ok,
            "error": self.error[:200],
        }


@dataclass
class NebiusClient:
    api_key: str = ""
    base_url: str = DEFAULT_BASE_URL
    calls: List[CallRecord] = field(default_factory=list)
    timeout: int = 300

    @classmethod
    def from_env(cls) -> "NebiusClient":
        key = os.environ.get("NEBIUS_API_KEY", "").strip()
        base = os.environ.get("NEBIUS_BASE_URL", DEFAULT_BASE_URL).strip()
        return cls(api_key=key, base_url=base.rstrip("/"))

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    # -- content helpers -------------------------------------------------
    @staticmethod
    def image_to_data_url(path: str) -> str:
        mime = mimetypes.guess_type(path)[0] or "image/png"
        with open(path, "rb") as handle:
            encoded = base64.b64encode(handle.read()).decode("ascii")
        return f"data:{mime};base64,{encoded}"

    def chat(
        self,
        *,
        step: str,
        model: str,
        messages: List[Dict[str, Any]],
        response_format: Optional[Dict[str, Any]] = None,
        max_tokens: int = 4000,
        temperature: float = 0.1,
        extra_body: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if not self.api_key:
            raise NebiusError(
                "NEBIUS_API_KEY is not set. Put it in .env (never commit it) and restart."
            )
        payload: Dict[str, Any] = {
            "model": model,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        if response_format is not None:
            payload["response_format"] = response_format
        if extra_body:
            payload.update(extra_body)

        url = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        started = time.time()
        last_error = ""
        for attempt in range(2):
            try:
                response = requests.post(
                    url, headers=headers, json=payload, timeout=self.timeout
                )
            except requests.RequestException as exc:  # network error
                last_error = f"network: {exc}"
                time.sleep(1.5)
                continue
            if response.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                last_error = f"HTTP {response.status_code}: {response.text[:300]}"
                time.sleep(2.0)
                continue
            if response.status_code >= 400:
                # A few OpenAI-compatible servers reject json_schema for a model;
                # retry once with plain json_object so the pipeline still works.
                if response_format and response_format.get("type") == "json_schema" and attempt == 0:
                    last_error = f"HTTP {response.status_code}: {response.text[:300]}"
                    payload["response_format"] = {"type": "json_object"}
                    continue
                self.calls.append(
                    CallRecord(step, model, time.time() - started, ok=False,
                               error=f"HTTP {response.status_code}: {response.text[:300]}")
                )
                raise NebiusError(f"{step}: HTTP {response.status_code}: {response.text[:500]}")
            data = response.json()
            usage = data.get("usage") or {}
            choice = (data.get("choices") or [{}])[0]
            message = choice.get("message") or {}
            content = message.get("content")
            if isinstance(content, list):  # some servers return content parts
                content = "".join(
                    part.get("text", "") for part in content if isinstance(part, dict)
                )
            self.calls.append(
                CallRecord(
                    step,
                    model,
                    time.time() - started,
                    prompt_tokens=usage.get("prompt_tokens"),
                    completion_tokens=usage.get("completion_tokens"),
                )
            )
            return {
                "content": content or "",
                "reasoning": message.get("reasoning_content") or "",
                "model": data.get("model", model),
                "usage": usage,
            }
        self.calls.append(
            CallRecord(step, model, time.time() - started, ok=False, error=last_error)
        )
        raise NebiusError(f"{step}: {last_error}")


def parse_json_block(text: str) -> Any:
    """Parse JSON from a model reply that may be fenced or have prose around it."""
    if not text or not text.strip():
        raise ValueError("empty model reply")
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned
        if cleaned.rstrip().endswith("```"):
            cleaned = cleaned.rstrip()[:-3]
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        return json.loads(cleaned[start : end + 1])
    raise ValueError("no JSON object found in model reply")
