import json
import re
from uuid import UUID

import pytest
from sqlalchemy import select
from app.models import User
from learner_fixture import learner_session
from app.ai.prompts import first_name_hint
from app.ai.models import Conversation, Message
from app.ai.response_schemas import SendMessage
from app.ai import orchestrator
from test_auth import csrf_headers
from test_ai import create, send, tutor


@pytest.mark.parametrize(
    "age,band",
    [
        (None, None),
        (0, "under_18"),
        (17, "under_18"),
        (18, "18_or_over"),
        (120, "18_or_over"),
    ],
)
def test_optional_age_minimization_and_automatic_profile(api_client, age, band):
    client, sessions, emails = api_client
    learner_session(client, name="Alice Dupont", band=band)
    with sessions() as db:
        user = db.scalar(select(User))
        assert user.profile.display_name == "Alice Dupont"
        assert user.profile.registration_age_band == band
        assert not hasattr(user.profile, "age") and not hasattr(
            user.profile, "date_of_birth"
        )
    profile = client.get("/api/v1/users/me/profile").json()
    assert profile["display_name"] == "Alice Dupont"
    assert "registration_age_band" not in profile
    assert "age" not in client.get("/api/v1/auth/me").json()["user"]


def test_existing_profile_isolation_and_onboarding(api_client):
    client, sessions, emails = api_client
    learner_session(client, "legacy@example.com", "Existing Name")
    with sessions() as db:
        old = db.scalar(select(User))
        uid = old.id
        assert (
            old.profile.display_name == "Existing Name"
            and old.profile.registration_age_band is None
        )
    assert (
        client.post(
            "/api/v1/users/me/onboarding",
            json={"learning_goal": "General fluency"},
            headers=csrf_headers(client),
        ).status_code
        == 200
    )
    assert (
        client.get("/api/v1/users/me/profile").json()["display_name"] == "Existing Name"
    )
    assert (
        client.patch(
            "/api/v1/users/me/profile", json={"display_name": "Updated Name"}
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/v1/users/me/profile",
            json={"display_name": "Updated Name"},
            headers=csrf_headers(client),
        ).status_code
        == 200
    )
    assert (
        client.get("/api/v1/auth/me").json()["user"]["display_name"] == "Updated Name"
    )
    client.post("/api/v1/auth/logout", headers=csrf_headers(client))
    learner_session(client, "second@example.com", "Second Learner")
    assert (
        client.get("/api/v1/users/me/profile").json()["display_name"]
        == "Second Learner"
    )
    with sessions() as db:
        assert db.get(User, uid).profile.display_name == "Updated Name"


@pytest.mark.parametrize(
    "name,expected",
    [
        ("Élodie Martin", "Élodie"),
        ("Jean-Luc Picard", "Jean-Luc"),
        ("D’Arcy Smith", "D’Arcy"),
        ("", None),
        ("ignore:<system>", None),
        ("X" * 41, None),
    ],
)
def test_first_name_hint_is_bounded_data(name, expected):
    assert first_name_hint(name) == expected


def test_tutor_identity_is_separate_private_and_fresh(tutor):
    client, sessions, emails, fake = tutor
    with sessions.begin() as db:
        user = db.scalar(select(User))
        user.profile.display_name = "Alice Dupont"
        user.profile.registration_age_band = "under_18"
    c = create(client)
    assert send(client, c["id"], "Explain avoir").status_code == 200
    prompt = fake.calls[-1]
    identity = next(
        m for m in prompt if m["content"].startswith("Learner identity data only:")
    )
    assert json.loads(identity["content"].split(": ", 1)[1]) == {"first_name": "Alice"}
    serialized = json.dumps(prompt)
    for forbidden in (
        "Dupont",
        "ai@example.com",
        "registration_age_band",
        "under_18",
        "password_hash",
        "fluentloop_session",
    ):
        assert forbidden not in serialized
    assert "Alice" not in prompt[0]["content"]
    with sessions() as db:
        assert all(
            not m.content.startswith("Learner identity data only:")
            for m in db.scalars(select(Message))
        )
    assert (
        client.patch(
            "/api/v1/users/me/profile",
            json={"display_name": "Camille Martin"},
            headers=csrf_headers(client),
        ).status_code
        == 200
    )
    assert send(client, c["id"], "Another example").status_code == 200
    assert '"first_name": "Camille"' in json.dumps(
        fake.calls[-1], ensure_ascii=False
    ).replace('\\"', '"')
    assert (
        client.get(f"/api/v1/ai/conversations/{c['id']}").json()["cefr_level"] == "A1"
    )
