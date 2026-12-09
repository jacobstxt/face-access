from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from ..config import MAX_USERNAME_LEN
from ..db import Admin, SessionLocal
from ..deps import require_admin
from ..security import MAX_PASSWORD_BYTES, MIN_PASSWORD_LEN, hash_password, verify_password

router = APIRouter(prefix="/api/admins", tags=["admins"], dependencies=[Depends(require_admin)])


class CreateAdminRequest(BaseModel):
    username: str
    password: str


class ChangePasswordRequest(BaseModel):
    password: str
    current_password: str | None = None


def clean_username(username: str) -> str:
    username = username.strip()
    if not username:
        raise HTTPException(status_code=422, detail="Username must not be empty")
    if any(c.isspace() for c in username):
        raise HTTPException(status_code=422, detail="Username must not contain spaces")
    if len(username) > MAX_USERNAME_LEN:
        raise HTTPException(status_code=422, detail=f"Username must be at most {MAX_USERNAME_LEN} characters")
    return username


def check_password(password: str) -> None:
    if len(password) < MIN_PASSWORD_LEN:
        raise HTTPException(status_code=422, detail=f"Password must be at least {MIN_PASSWORD_LEN} characters")
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=422, detail=f"Password must be at most {MAX_PASSWORD_BYTES} bytes")


def admin_out(admin: Admin) -> dict:
    return {"id": admin.id, "username": admin.username, "created_at": admin.created_at}


@router.get("")
def list_admins():
    with SessionLocal() as db:
        return [admin_out(a) for a in db.scalars(select(Admin).order_by(Admin.id))]


@router.post("")
def create_admin(body: CreateAdminRequest):
    username = clean_username(body.username)
    check_password(body.password)
    with SessionLocal() as db:
        if db.scalar(select(Admin).where(Admin.username == username)) is not None:
            raise HTTPException(status_code=409, detail=f"Admin '{username}' already exists")
        admin = Admin(username=username, password_hash=hash_password(body.password))
        db.add(admin)
        db.commit()
        return admin_out(admin)


@router.put("/{admin_id}/password")
def change_password(admin_id: int, body: ChangePasswordRequest, me: Admin = Depends(require_admin)):
    check_password(body.password)
    with SessionLocal() as db:
        admin = db.get(Admin, admin_id)
        if admin is None:
            raise HTTPException(status_code=404, detail="Admin not found")
        # Свій пароль змінюємо лише з поточним, щоб викрадена сесія не забрала акаунт
        if admin.id == me.id and not verify_password(body.current_password or "", admin.password_hash):
            raise HTTPException(status_code=403, detail="Current password is incorrect")
        admin.password_hash = hash_password(body.password)
        db.commit()
    return {"status": "password_changed", "id": admin_id}


@router.delete("/{admin_id}")
def delete_admin(admin_id: int, me: Admin = Depends(require_admin)):
    if admin_id == me.id:
        raise HTTPException(status_code=409, detail="You cannot delete your own account")
    with SessionLocal() as db:
        admin = db.get(Admin, admin_id)
        if admin is None:
            raise HTTPException(status_code=404, detail="Admin not found")
        db.delete(admin)
        db.commit()
    return {"status": "deleted", "id": admin_id}
