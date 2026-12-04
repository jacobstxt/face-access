from fastapi import APIRouter, Depends
from sqlalchemy import select

from ..db import AccessEvent, Person, SessionLocal
from ..deps import require_admin

router = APIRouter(prefix="/api/events", tags=["events"], dependencies=[Depends(require_admin)])


@router.get("")
def list_events(limit: int = 50):
    limit = max(1, min(limit, 500))
    with SessionLocal() as db:
        rows = db.execute(
            select(AccessEvent, Person.name)
            .outerjoin(Person, AccessEvent.person_id == Person.id)
            .order_by(AccessEvent.created_at.desc())
            .limit(limit)
        ).all()
    return [
        {
            "id": e.id,
            "time": e.created_at,
            "granted": e.granted,
            "person": name,
            "distance": e.distance,
            "det_score": e.det_score,
            "frame": e.frame_file,
        }
        for e, name in rows
    ]
