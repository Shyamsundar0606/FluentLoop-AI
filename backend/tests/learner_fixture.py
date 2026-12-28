"""Use only the database supplied by the isolated test client."""
from fastapi import Request, Response
from app.api.v1.auth import _issue_session
from app.core.database import get_db
from app.models import User, UserPreferences, UserProfile
from app.security import utcnow, hash_password
from functools import lru_cache


@lru_cache(maxsize=1)
def _fixture_hash():
    from test_learning import PASSWORD
    return hash_password(PASSWORD)


def learner_session(client, email="learner@example.com", name="French learner", *, band=None, issue=True):
    override = client.app.dependency_overrides[get_db]
    source = override()
    db = next(source)
    try:
        user = db.query(User).filter_by(email=email).one_or_none()
        if user is None:
            user = User(email=email, password_hash=_fixture_hash(), role="learner", email_verified_at=utcnow())
            db.add(user)
            db.flush()
            db.add(UserProfile(user_id=user.id, display_name=name, registration_age_band=band))
            db.add(UserPreferences(user_id=user.id))
            db.commit()
        if issue:
            response = Response()
            _issue_session(user, Request({"type":"http","headers":[]}), response, db)
            for cookie in response.headers.getlist("set-cookie"):
                key, value = cookie.split(";",1)[0].split("=",1)
                client.cookies.set(key, value, domain="testserver.local", path="/" if "csrf" in key else "/api/v1")
    finally:
        source.close()
    if issue:
        assert client.get("/api/v1/auth/me").status_code == 200
