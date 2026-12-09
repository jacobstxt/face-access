import math

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from ..config import LOGIN_MAX_FAILURES_PER_IP, LOGIN_MAX_FAILURES_PER_USER, LOGIN_WINDOW_S, MAX_USERNAME_LEN
from ..db import Admin, SessionLocal
from ..deps import require_admin
from ..ratelimit import FailureLimiter
from ..security import verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

login_failures = FailureLimiter(LOGIN_WINDOW_S)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=MAX_USERNAME_LEN)
    password: str = Field(min_length=1)


def client_ip(request: Request) -> str:
    # nginx перезаписує X-Real-IP; при прямому зверненні на :8000 його можна підробити,
    # але ліміт на логін від цього не обходиться
    return request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown")


@router.post("/login")
def login(body: LoginRequest, request: Request):
    user_key = f"user:{body.username.lower()}"
    ip_key = f"ip:{client_ip(request)}"
    wait = max(
        login_failures.retry_after(user_key, LOGIN_MAX_FAILURES_PER_USER),
        login_failures.retry_after(ip_key, LOGIN_MAX_FAILURES_PER_IP),
    )
    if wait:
        minutes = math.ceil(wait / 60)
        raise HTTPException(
            status_code=429,
            detail=f"Too many failed attempts. Try again in {minutes} min",
            headers={"Retry-After": str(wait)},
        )

    with SessionLocal() as db:
        admin = db.scalar(select(Admin).where(Admin.username == body.username))

    if not verify_password(body.password, admin.password_hash if admin else None):
        login_failures.fail(user_key)
        login_failures.fail(ip_key)
        raise HTTPException(status_code=401, detail="Invalid username or password")

    login_failures.reset(user_key)
    request.session.clear()
    request.session["admin_id"] = admin.id
    return {"id": admin.id, "username": admin.username}


@router.post("/logout")
def logout(request: Request):
    request.session.clear()
    return {"status": "logged_out"}


@router.get("/me")
def me(admin: Admin = Depends(require_admin)):
    return {"id": admin.id, "username": admin.username}
