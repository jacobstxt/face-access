import time

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from ..config import FRAMES_DIR, MATCH_THRESHOLD, MAX_FRAME_BYTES, MIN_DET_SCORE, PAUSE_FLAG
from ..db import AccessEvent, FaceEmbedding, Person, SessionLocal
from ..deps import get_recognizer, require_device
from ..recognition import FaceRecognizer

router = APIRouter(prefix="/api", tags=["camera"], dependencies=[Depends(require_device)])


def process_frame(recognizer: FaceRecognizer, data: bytes) -> dict:
    t0 = time.perf_counter()
    img = recognizer.decode(data)
    if img is None:
        raise HTTPException(status_code=400, detail="Cannot decode image")

    face = recognizer.largest_face(img)
    if face is None or face.det_score < MIN_DET_SCORE:
        return {"status": "no_face", "ms": round((time.perf_counter() - t0) * 1000)}

    emb = face.normed_embedding.tolist()

    with SessionLocal() as db:
        dist = FaceEmbedding.embedding.cosine_distance(emb)
        best = db.execute(
            select(FaceEmbedding.person_id, dist.label("distance")).order_by(dist).limit(1)
        ).first()

        granted = best is not None and best.distance <= MATCH_THRESHOLD
        person_id = best.person_id if granted else None

        frame_file = f"{int(time.time() * 1000)}.jpg"
        (FRAMES_DIR / frame_file).write_bytes(data)

        db.add(AccessEvent(
            person_id=person_id,
            distance=float(best.distance) if best else None,
            det_score=float(face.det_score),
            granted=granted,
            frame_file=frame_file,
        ))
        db.commit()
        name = db.get(Person, person_id).name if person_id else None

    return {
        "status": "granted" if granted else "denied",
        "person": name,
        "distance": round(float(best.distance), 3) if best else None,
        "det_score": round(float(face.det_score), 3),
        "ms": round((time.perf_counter() - t0) * 1000),
    }


async def read_body(request: Request, limit: int) -> bytes:
    too_large = HTTPException(status_code=413, detail=f"Frame is larger than {limit // (1024 * 1024)} MB")
    if int(request.headers.get("content-length") or 0) > limit:
        raise too_large
    chunks, size = [], 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > limit:
            raise too_large
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/frame")
async def receive_frame(request: Request, recognizer: FaceRecognizer = Depends(get_recognizer)):
    if PAUSE_FLAG.exists():
        return {"status": "paused"}

    data = await read_body(request, MAX_FRAME_BYTES)
    if not data.startswith(b"\xff\xd8"):
        raise HTTPException(status_code=400, detail="Not a JPEG")
    # Розпізнавання блокує CPU, тож виносимо його з event loop
    return await run_in_threadpool(process_frame, recognizer, data)
