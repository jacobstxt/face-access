import secrets

from fastapi import Header, HTTPException, Request

from .config import ADMIN_KEY, DEVICE_KEY
from .recognition import FaceRecognizer


def _check(value: str, expected: bytes) -> None:
    if not secrets.compare_digest(value.encode("utf-8"), expected):
        raise HTTPException(status_code=401, detail="Invalid key")


def require_device(x_device_key: str = Header(...)) -> None:
    _check(x_device_key, DEVICE_KEY)


def require_admin(x_admin_key: str = Header(...)) -> None:
    _check(x_admin_key, ADMIN_KEY)


def get_recognizer(request: Request) -> FaceRecognizer:
    # Модель створюється один раз у lifespan і живе в app.state
    return request.app.state.recognizer
