from __future__ import annotations

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.api.v1 import auth
from learner_fixture import learner_session
from app.main import app

from app.models import User, UserSession
from app.security import utcnow



def csrf_headers(client):
    return {"X-CSRF-Token": client.cookies.get("fluentloop_csrf")}


def test_protected_profile_csrf_and_cross_user_isolation(api_client):
    client_a, sessions, emails = api_client
    unauthenticated = client_a.get("/api/v1/users/me/profile")
    assert unauthenticated.status_code == 401

    learner_session(client_a)
    csrf_rejected = client_a.patch(
        "/api/v1/users/me/profile",
        json={"display_name": "Changed"},
    )
    assert csrf_rejected.status_code == 403

    client_b = TestClient(app, headers={"Origin": "http://localhost:3000"})
    learner_session(client_b, "second@example.com", "Second learner")
    changed = client_b.patch(
        "/api/v1/users/me/profile",
        headers=csrf_headers(client_b),
        json={"display_name": "Second updated"},
    )
    assert changed.status_code == 200
    assert client_b.get("/api/v1/users/me/profile").json()["display_name"] == "Second updated"
    assert client_a.get("/api/v1/users/me/profile").json()["display_name"] == "French learner"
    changed_level = client_a.patch(
        "/api/v1/users/me/preferences",
        headers=csrf_headers(client_a),
        json={"current_level": "c1"},
    )
    assert changed_level.status_code == 200
    assert changed_level.json()["current_level"] == "c1"
    assert client_a.get("/api/v1/users/me/dashboard").json()["user"]["preferences"]["current_level"] == "c1"
    assert client_b.get("/api/v1/users/me/preferences").json()["current_level"] == "a1"
    assert client_a.get("/api/v1/users/me/admin-check").status_code == 403

    with sessions() as db:
        assert db.query(User).filter(User.role == "learner").count() == 2


def test_all_supported_levels_persist_and_are_exposed_as_learning_context(api_client):
    client, sessions, emails = api_client
    learner_session(client)

    for level in ("a1", "a2", "b1", "b2", "c1", "c2"):
        response = client.patch(
            "/api/v1/users/me/preferences",
            headers=csrf_headers(client),
            json={"current_level": level, "target_level": level},
        )
        assert response.status_code == 200
        assert response.json()["current_level"] == level
        assert response.json()["target_level"] == level
        dashboard = client.get("/api/v1/users/me/dashboard").json()
        assert dashboard["user"]["preferences"]["current_level"] == level
        assert dashboard["learning_context"] == {
            "target_language": "French",
            "difficulty_level": level,
        }

    with sessions() as db:
        preferences = db.query(User).one().preferences
        assert preferences.current_level == "c2"
        assert preferences.target_level == "c2"


def test_preference_onboarding_update_and_session_logout(api_client):
    client, sessions, emails = api_client
    learner_session(client)
    response = client.post(
        "/api/v1/users/me/onboarding",
        headers=csrf_headers(client),
        json={
            "current_level": "b2",
            "explanation_language": "English",
            "learning_goal": "Daily conversations",
            "daily_study_minutes": 10,
            "learning_focus": "balanced",
        },
    )
    assert response.status_code == 200
    assert response.json()["user"]["onboarding_completed"] is True
    assert response.json()["user"]["preferences"]["current_level"] == "b2"
    assert response.json()["user"]["preferences"]["daily_study_minutes"] == 10
    with sessions() as db:
        assert db.query(User).one().preferences.current_level == "b2"
    invalid_level = client.patch(
        "/api/v1/users/me/preferences",
        headers=csrf_headers(client),
        json={"current_level": "pre_a1"},
    )
    assert invalid_level.status_code == 422
    invalid_target = client.patch(
        "/api/v1/users/me/preferences",
        headers=csrf_headers(client),
        json={"target_level": "a0"},
    )
    assert invalid_target.status_code == 422
    bad_preferences = client.patch(
        "/api/v1/users/me/preferences",
        headers=csrf_headers(client),
        json={"explanation_language": "Tamil"},
    )
    assert bad_preferences.status_code == 422
    updated = client.patch(
        "/api/v1/users/me/preferences",
        headers=csrf_headers(client),
        json={"theme": "dark", "audio_playback_speed": 1.2},
    )
    assert updated.status_code == 200
    assert updated.json()["theme"] == "dark"

    assert client.post("/api/v1/auth/logout", headers=csrf_headers(client)).status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401
    with sessions() as db:
        assert db.query(UserSession).one().revoked_at is not None


def test_expired_session_is_rejected_and_logout_all_revokes_everywhere(api_client):
    client_a, sessions, emails = api_client
    learner_session(client_a)
    client_b = TestClient(app, headers={"Origin": "http://localhost:3000"})
    learner_session(client_b)

    with sessions() as db:
        session = db.query(UserSession).first()
        session.expires_at = utcnow() - timedelta(seconds=1)
        db.commit()
    assert client_a.get("/api/v1/auth/me").status_code == 401

    # Restore a valid session to exercise all-device revocation.
    client_a.cookies.clear()
    learner_session(client_a)
    response = client_a.post("/api/v1/auth/logout-all", headers=csrf_headers(client_a))
    assert response.status_code == 200
    assert client_a.get("/api/v1/auth/me").status_code == 401
    assert client_b.get("/api/v1/auth/me").status_code == 401


def test_direct_session_only_for_local_verified_learner(api_client, monkeypatch):
    from fastapi import Request, Response, HTTPException

    client, sessions, emails = api_client
    learner_session(client, issue=False)
    settings = auth.get_settings()
    origin = "http://127.0.0.1:3000"
    with sessions() as db:
        owner = db.query(User).one()
        for key, value in dict(environment="development", frontend_origin=origin,
                               cors_origins=[origin], enable_personal_learning_preview=True,
                               personal_preview_user_ids={owner.id},
                               session_cookie_name="fluentloop_personal_session").items():
            monkeypatch.setattr(settings, key, value)
        def enter(host="127.0.0.1", site=origin, extra=()):
            req = Request({"type": "http", "client": (host, 54321), "headers": [
                (b"host", b"127.0.0.1:8000"), (b"origin", site.encode()), *extra]})
            return auth.local_session(req, Response(), db)

        monkeypatch.delenv("FLUENTLOOP_DIRECT_LOCAL", raising=False)
        with pytest.raises(HTTPException):
            enter()
        monkeypatch.setenv("FLUENTLOOP_DIRECT_LOCAL", "1")
        with pytest.raises(HTTPException):
            enter("192.0.2.1")
        with pytest.raises(HTTPException):
            enter(site="https://example.com")
        with pytest.raises(HTTPException):
            enter(extra=[(b"x-forwarded-for", b"127.0.0.1")])
        assert db.query(UserSession).count() == 0
        enter()
        assert db.query(UserSession).one().user_id == owner.id
        owner.role = "admin"
        with pytest.raises(HTTPException):
            enter()

@pytest.mark.parametrize("route", ["personal-entry","login","register","forgot-password","reset-password","verify-email","resend-verification"])
def test_removed_account_routes(api_client, route):
    client, sessions, _ = api_client
    assert client.post("/api/v1/auth/" + route, json={}).status_code == 404
    with sessions() as db:
        assert db.query(User).count() == 0
