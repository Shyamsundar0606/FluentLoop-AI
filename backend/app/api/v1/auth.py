from __future__ import annotations

import secrets
import os
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.database import get_db
from app.dependencies import AuthContext, current_auth_context, require_csrf, require_request_origin, safe_user_payload
from app.models import User, UserSession
from app.security import hash_token, new_opaque_token, utcnow

router = APIRouter(prefix="/auth", tags=["authentication"])



def _personal_only():
    settings = get_settings()
    return (settings.environment == "development" and settings.enable_personal_learning_preview
            and len(settings.personal_preview_user_ids) == 1 and settings.session_cookie_name == "fluentloop_personal_session"
            and settings.frontend_origin == "http://127.0.0.1:3000")


@router.post("/local-session")
def local_session(request: Request, response: Response, db: Session = Depends(get_db)):
    settings = get_settings()
    if (os.environ.get("FLUENTLOOP_DIRECT_LOCAL") != "1" or not _personal_only()
            or "forwarded" in request.headers or "x-forwarded-for" in request.headers or not request.client or request.client.host != "127.0.0.1"
            or request.headers.get("host") != "127.0.0.1:8000"
            or request.headers.get("origin") != settings.frontend_origin):
        raise HTTPException(403, "Private access unavailable.")
    require_request_origin(request)
    user = db.get(User, next(iter(settings.personal_preview_user_ids)))
    if not user or not user.is_active or not user.email_verified_at or user.role != "learner":
        raise HTTPException(403, "Private learner unavailable.")
    return _issue_session(user, request, response, db)


def _issue_session(user, request, response, db):
    settings = get_settings()
    raw_token = new_opaque_token()
    now = utcnow()
    session = UserSession(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        created_at=now,
        last_used_at=now,
        expires_at=now + timedelta(seconds=settings.session_ttl_seconds),
        user_agent=request.headers.get("user-agent", "")[:256] or None,
    )
    user.last_login_at = now
    db.add(session)
    db.commit()
    csrf_token = secrets.token_urlsafe(32)
    _set_session_cookies(response, raw_token, csrf_token)
    return {"user": safe_user_payload(user)}


@router.get("/me")
def get_me(context: AuthContext = Depends(current_auth_context)) -> dict:
    return {"user": safe_user_payload(context.user)}


@router.post("/logout")
def logout(response: Response, context: AuthContext = Depends(require_csrf), db: Session = Depends(get_db)) -> dict:
    context.session.revoked_at = utcnow()
    db.commit()
    _clear_session_cookies(response)
    return {"message": "Signed out."}


@router.post("/logout-all")
def logout_all(
    response: Response,
    context: AuthContext = Depends(require_csrf),
    db: Session = Depends(get_db),
) -> dict:
    now = utcnow()
    db.query(UserSession).filter(
        UserSession.user_id == context.user.id,
        UserSession.revoked_at.is_(None),
    ).update({UserSession.revoked_at: now}, synchronize_session=False)
    db.commit()
    _clear_session_cookies(response)
    return {"message": "All sessions have been signed out."}


@router.post("/deactivate")
def deactivate_account(
    response: Response,
    context: AuthContext = Depends(require_csrf),
    db: Session = Depends(get_db),
) -> dict:
    now = utcnow()
    context.user.is_active = False
    db.query(UserSession).filter(
        UserSession.user_id == context.user.id,
        UserSession.revoked_at.is_(None),
    ).update({UserSession.revoked_at: now}, synchronize_session=False)
    db.commit()
    _clear_session_cookies(response)
    return {"message": "Account deactivated and sessions revoked."}


@router.get("/sessions")
def list_sessions(
    context: AuthContext = Depends(current_auth_context),
    db: Session = Depends(get_db),
) -> dict:
    sessions = db.query(UserSession).filter(
        UserSession.user_id == context.user.id,
        UserSession.revoked_at.is_(None),
        UserSession.expires_at > utcnow(),
    ).order_by(UserSession.created_at.desc()).all()
    return {
        "sessions": [
            {
                "id": str(session.id),
                "created_at": session.created_at.isoformat(),
                "last_used_at": session.last_used_at.isoformat(),
                "expires_at": session.expires_at.isoformat(),
                "user_agent": session.user_agent,
                "current": session.id == context.session.id,
            }
            for session in sessions
        ]
    }


def _set_session_cookies(response: Response, session_token: str, csrf_token: str) -> None:
    settings = get_settings()
    common = {
        "max_age": settings.session_ttl_seconds,
        "secure": settings.cookie_secure,
        "httponly": True,
        "samesite": settings.cookie_samesite,
        "path": "/api/v1",
    }
    response.set_cookie(settings.session_cookie_name, session_token, **common)
    response.set_cookie(
        settings.csrf_cookie_name,
        csrf_token,
        max_age=settings.session_ttl_seconds,
        secure=settings.cookie_secure,
        httponly=False,
        samesite=settings.cookie_samesite,
        path="/",
    )


def _clear_session_cookies(response: Response) -> None:
    settings = get_settings()
    for name in (settings.session_cookie_name, settings.csrf_cookie_name):
        response.delete_cookie(
            name,
            path="/" if name == settings.csrf_cookie_name else "/api/v1",
            secure=settings.cookie_secure,
            httponly=name == settings.session_cookie_name,
            samesite=settings.cookie_samesite,
        )
