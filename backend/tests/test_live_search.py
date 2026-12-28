from datetime import datetime, timezone
from email.utils import format_datetime
from unittest.mock import Mock

import httpx
import pytest
from fastapi import HTTPException

from app.services.live_search import Lookup, lookup
from app.ai.providers.base import Generation


def test_private_route(api_client):
    client = api_client[0]
    assert client.post("/api/v1/ai/live-search", json={"query":"news","kind":"news"}).status_code in (401,403)


@pytest.mark.parametrize("kind", ["weather","news","web"])
def test_failed_sources_never_generate(kind):
    provider = Mock()
    transport = httpx.MockTransport(lambda req: httpx.Response(503))
    with pytest.raises(HTTPException) as error:
        lookup(Lookup(kind=kind, query="Paris"), provider, transport)
    assert error.value.status_code == 503
    provider.generate.assert_not_called()


def test_news_source_limits():
    def handle(req):
        assert req.url.host == "news.google.com"
        stamp = format_datetime(datetime.now(timezone.utc))
        return httpx.Response(200, text=f"""<rss><channel>
        <item><link>javascript:bad</link></item>
        <item><title>Old</title><link>https://news.google.com/old</link>
        <pubDate>Mon, 01 Jan 2001 00:00:00 GMT</pubDate></item>
        <item><title>Current</title><link>https://news.google.com/new</link>
        <pubDate>{stamp}</pubDate></item></channel></rss>""")
    provider = Mock()
    provider.generate.return_value = Generation("Unsupported [9]", "fake")
    result = lookup(Lookup(kind="news",query="latest news"),provider,httpx.MockTransport(handle))
    assert [s["title"] for s in result["sources"]] == ["Current"]
    assert "Unsupported" not in result["text"]


def test_default_city():
    def handle(req):
        if req.url.host == "geocoding-api.open-meteo.com":
            assert req.url.params["name"] == "Paris"
            return httpx.Response(200,json={"results":[dict(name="Paris", country="France", latitude=48, longitude=2)]})
        assert req.url.host == "api.open-meteo.com"
        return httpx.Response(200,json=dict(utc_offset_seconds=0,
            current=dict(time=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M"),
                         temperature_2m=15, wind_speed_10m=9, weather_code=0),
            daily=dict(time=["Today"], temperature_2m_min=[10], temperature_2m_max=[18],
                       precipitation_probability_max=[20])))
    result = lookup(Lookup(kind="weather",query="Today's weather"),Mock(),httpx.MockTransport(handle))
    assert "Paris" in result["text"] and "15 °C" in result["text"]
