from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import func, select

from ..config import FRAMES_DIR
from ..db import AccessEvent, Person, SessionLocal
from ..deps import require_admin

router = APIRouter(prefix="/api/events", tags=["events"], dependencies=[Depends(require_admin)])


def as_utc(dt: datetime | None) -> datetime | None:
    if dt is not None and dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


@router.get("")
def list_events(
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    granted: bool | None = None,
    person_id: int | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
):
    since, until = as_utc(since), as_utc(until)
    if since is not None and until is not None and since >= until:
        raise HTTPException(status_code=422, detail="'since' must be earlier than 'until'")

    filters = []
    if granted is not None:
        filters.append(AccessEvent.granted == granted)
    if person_id is not None:
        filters.append(AccessEvent.person_id == person_id)
    if since is not None:
        filters.append(AccessEvent.created_at >= since)
    if until is not None:
        filters.append(AccessEvent.created_at < until)

    with SessionLocal() as db:
        total = db.scalar(select(func.count()).select_from(AccessEvent).where(*filters))
        rows = db.execute(
            select(AccessEvent, Person.name)
            .outerjoin(Person, AccessEvent.person_id == Person.id)
            .where(*filters)
            .order_by(AccessEvent.created_at.desc(), AccessEvent.id.desc())
            .limit(limit)
            .offset(offset)
        ).all()

    return {
        "total": total,
        "items": [
            {
                "id": e.id,
                "time": e.created_at,
                "granted": e.granted,
                "person_id": e.person_id,
                "person": name,
                "distance": e.distance,
                "det_score": e.det_score,
                "has_frame": e.frame_file is not None,
            }
            for e, name in rows
        ],
    }


@router.get(
    "/{event_id}/frame",
    response_class=FileResponse,
    responses={200: {"content": {"image/jpeg": {}}}, 404: {"description": "Event or frame not found"}},
)
def get_event_frame(event_id: int):
    with SessionLocal() as db:
        event = db.get(AccessEvent, event_id)
    if event is None or event.frame_file is None:
        raise HTTPException(status_code=404, detail="Frame not found")

    path = FRAMES_DIR / event.frame_file
    if path.parent != FRAMES_DIR or not path.is_file():
        raise HTTPException(status_code=404, detail="Frame not found")
    return FileResponse(path, media_type="image/jpeg")
