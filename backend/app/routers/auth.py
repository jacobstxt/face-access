from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select

from ..config import MAX_USERNAME_LEN
from ..db import Admin, SessionLocal
from ..deps import require_admin
from ..security import verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=MAX_USERNAME_LEN)
    password: str = Field(min_length=1)


@router.post("/login")
def login(body: LoginRequest, request: Request):
    with SessionLocal() as db:
        admin = db.scalar(select(Admin).where(Admin.username == body.username))

    if not verify_password(body.password, admin.password_hash if admin else None):
        raise HTTPException(status_code=401, detail="Invalid username or password")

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
