import json
from types import SimpleNamespace
from unittest.mock import Mock

import httpx
import pytest

from app.ai.providers.groq_provider import FAST, DEEP, GroqProvider
from app.ai.providers.ollama_provider import OllamaProvider, get_provider

messages = [{"role": "user", "content": "Learner identity data only: private"},
            {"role": "user", "content": "Bonjour"}]


def provider(handler):
    local = Mock(settings=SimpleNamespace(ai_max_concurrent_requests=1, ai_request_timeout_seconds=60,
                                          ai_max_output_tokens=600))
    return GroqProvider(local, "test-secret", httpx.MockTransport(handler))


@pytest.mark.parametrize("schema,model", [(None, FAST), ({"type": "object"}, DEEP)])
def test_routing(schema, model):
    answer = '{"reply":"Salut"}' if schema else "Salut"

    def handle(request):
        assert str(request.url) == "https://api.groq.com/openai/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer test-secret"
        body = json.loads(request.content)
        assert body["model"] == model and body["messages"] == messages[1:]
        if schema:
            assert body["response_format"]["json_schema"]["schema"] == schema
        return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": answer}}]})

    ai = provider(handle)
    result = ai.generate(messages, structured=schema)
    assert (result.text, result.model) == (answer, model)
    ai.local.generate.assert_not_called()


@pytest.mark.parametrize("status", [401, 429, 503, 302, 200, None])
def test_local_fallback(status, caplog):
    def handle(request):
        if not status:
            raise httpx.ConnectError("test-secret")
        return httpx.Response(status, text="test-secret")

    ai = provider(handle)
    schema = {"type": "object"}
    assert ai.generate(messages, structured=schema) is ai.local.generate.return_value
    ai.local.generate.assert_called_once_with(messages, structured=schema)
    assert "test-secret" not in caplog.text


def test_no_key(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "ai_provider", "groq")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    assert isinstance(get_provider.__wrapped__(), OllamaProvider)
