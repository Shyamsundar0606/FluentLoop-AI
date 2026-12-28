"""Optional Groq chat completions with one local fallback and no cloud retries."""
import json
import logging
from threading import BoundedSemaphore

import httpx

from .base import Generation, ProviderUnavailable

FAST = "openai/gpt-oss-20b"
DEEP = "openai/gpt-oss-120b"
logger = logging.getLogger(__name__)


class GroqProvider:
    def __init__(self, local, key, transport=None):
        self.local = local
        self.slots = BoundedSemaphore(local.settings.ai_max_concurrent_requests)
        self.client = httpx.Client(
            base_url="https://api.groq.com/openai/v1/",
            headers={"Authorization": f"Bearer {key}"},
            timeout=httpx.Timeout(min(20, local.settings.ai_request_timeout_seconds), connect=4),
            follow_redirects=False, trust_env=False, transport=transport,
        )

    def health(self):
        if self.local.health():
            return True
        try:
            return self.client.get("models/" + FAST, timeout=5).is_success
        except httpx.HTTPError:
            return False

    def generate(self, messages, *, structured=None):
        if not self.slots.acquire(blocking=False):
            raise ProviderUnavailable("Generation capacity reached")
        try:
            try:
                return self._cloud(messages, structured)
            except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError) as exc:
                logger.warning("groq_fallback_to_ollama reason=%s", type(exc).__name__)
            return self.local.generate(messages, structured=structured)
        finally:
            self.slots.release()

    def _cloud(self, messages, schema):
        model = DEEP if schema else FAST
        # Do not forward the optional user profile hint.
        cloud = [m for m in messages if not m["content"].startswith("Learner identity data only: ")]
        payload = dict(model=model, messages=cloud, stream=False, reasoning_effort="low",
                       include_reasoning=False, max_completion_tokens=self.local.settings.ai_max_output_tokens + 512)
        if schema:
            payload["response_format"] = {"type": "json_schema", "json_schema": {
                "name": "learning_response", "strict": False, "schema": schema}}
        with self.client.stream("POST", "chat/completions", json=payload) as response:
            response.raise_for_status()
            data = bytearray()
            for chunk in response.iter_bytes():
                if len(data) + len(chunk) > 100_000:
                    raise ValueError()
                data.extend(chunk)
        choice = json.loads(data)["choices"][0]
        answer = choice["message"]["content"]
        if (choice["finish_reason"] != "stop" or not isinstance(answer, str)
                or not answer.strip() or len(answer) > 12000):
            raise ValueError()
        if schema and not isinstance(json.loads(answer), dict):
            raise ValueError()
        return Generation(answer.strip(), model)
