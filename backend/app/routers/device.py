from fastapi import APIRouter, Depends

from ..config import PAUSE_FLAG
from ..deps import require_admin, require_device_or_admin

router = APIRouter(prefix="/api/device", tags=["device"])


@router.get("", dependencies=[Depends(require_device_or_admin)])
def device_state():
    return {"paused": PAUSE_FLAG.exists()}


@router.post("/pause", dependencies=[Depends(require_admin)])
def pause_device():
    PAUSE_FLAG.touch()
    return {"paused": True}


@router.post("/resume", dependencies=[Depends(require_admin)])
def resume_device():
    PAUSE_FLAG.unlink(missing_ok=True)
    return {"paused": False}
