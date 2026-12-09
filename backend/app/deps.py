import secrets

from fastapi import Header, HTTPException, Request

from .config import DEVICE_KEY
from .db import Admin, SessionLocal
from .recognition import FaceRecognizer


def require_device(x_device_key: str = Header(...)) -> None:
    if not secrets.compare_digest(x_device_key.encode("utf-8"), DEVICE_KEY):
        raise HTTPException(status_code=401, detail="Invalid key")


def require_admin(request: Request) -> Admin:
    # admin_id кладе в сесійну cookie POST /api/auth/login
    admin_id = request.session.get("admin_id")
    if admin_id is not None:
        with SessionLocal() as db:
            admin = db.get(Admin, admin_id)
        if admin is not None:  # адміна могли видалити, поки сесія ще жива
            return admin
    raise HTTPException(status_code=401, detail="Not authenticated")


def require_device_or_admin(request: Request, x_device_key: str | None = Header(None)) -> None:
    if x_device_key is not None:
        require_device(x_device_key)
    else:
        require_admin(request)


def get_recognizer(request: Request) -> FaceRecognizer:
    # Модель створюється один раз у lifespan і живе в app.state
    return request.app.state.recognizer
