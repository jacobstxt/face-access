import os
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from .db import AccessEvent, FaceEmbedding, Person, SessionLocal, init_db
from .recognition import FaceRecognizer

DEVICE_KEY = os.environ["DEVICE_KEY"].encode()
ADMIN_KEY = os.environ["ADMIN_KEY"].encode()
MATCH_THRESHOLD = float(os.getenv("MATCH_THRESHOLD", "0.55"))  # косинусна відстань
MIN_DET_SCORE = float(os.getenv("MIN_DET_SCORE", "0.6"))
MAX_PHOTOS = 5

FRAMES_DIR = Path("/data/frames")
FRAMES_DIR.mkdir(parents=True, exist_ok=True)
# Файл-прапорець паузи: лежить у volume, тож переживає перезапуск контейнера
PAUSE_FLAG = Path("/data/paused")

recognizer: FaceRecognizer | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global recognizer
    init_db()
    recognizer = FaceRecognizer()  # модель вантажиться один раз при старті
    yield


app = FastAPI(title="Face Access API", lifespan=lifespan)


def _check(value: str, expected: bytes) -> None:
    if not secrets.compare_digest(value.encode("utf-8"), expected):
        raise HTTPException(status_code=401, detail="Invalid key")


def require_device(x_device_key: str = Header(...)) -> None:
    _check(x_device_key, DEVICE_KEY)


def require_admin(x_admin_key: str = Header(...)) -> None:
    _check(x_admin_key, ADMIN_KEY)


@app.get("/health")
def health():
    return {"status": "ok", "model_loaded": recognizer is not None}


# ---------- Кадри з камери ----------

def process_frame(data: bytes) -> dict:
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


@app.post("/api/frame", dependencies=[Depends(require_device)])
async def receive_frame(request: Request):
    if PAUSE_FLAG.exists():
        return {"status": "paused"}

    data = await request.body()
    if not data.startswith(b"\xff\xd8"):
        raise HTTPException(status_code=400, detail="Not a JPEG")
    # Розпізнавання блокує CPU, тож виносимо його з event loop
    return await run_in_threadpool(process_frame, data)


# ---------- Керування камерою ----------

@app.get("/api/device", dependencies=[Depends(require_device)])
def device_state():
    # Камера опитує цей ендпоінт, поки стоїть на паузі
    return {"paused": PAUSE_FLAG.exists()}


@app.post("/api/device/pause", dependencies=[Depends(require_admin)])
def pause_device():
    PAUSE_FLAG.touch()
    return {"paused": True}


@app.post("/api/device/resume", dependencies=[Depends(require_admin)])
def resume_device():
    PAUSE_FLAG.unlink(missing_ok=True)
    return {"paused": False}


# ---------- Користувачі ----------

def extract_embeddings(blobs: list[bytes]) -> list[list[float]]:
    embeddings = []
    for i, data in enumerate(blobs, start=1):
        img = recognizer.decode(data)
        if img is None:
            raise HTTPException(status_code=400, detail=f"Photo {i}: cannot decode image")
        faces = recognizer.faces(img)
        if len(faces) != 1:
            raise HTTPException(
                status_code=400,
                detail=f"Photo {i}: expected exactly one face, found {len(faces)}",
            )
        embeddings.append(faces[0].normed_embedding.tolist())
    return embeddings


def create_person(name: str, blobs: list[bytes]) -> dict:
    embeddings = extract_embeddings(blobs)

    # Зберігаємо лише ембединги, самі фото не зберігаються
    with SessionLocal() as db:
        person = Person(name=name, embeddings=[FaceEmbedding(embedding=e) for e in embeddings])
        db.add(person)
        db.commit()
        return {"id": person.id, "name": person.name, "embeddings": len(embeddings)}


def add_embeddings(person_id: int, blobs: list[bytes]) -> dict:
    with SessionLocal() as db:
        person = db.get(Person, person_id)
        if person is None:
            raise HTTPException(status_code=404, detail="Person not found")

        embeddings = extract_embeddings(blobs)
        person.embeddings.extend(FaceEmbedding(embedding=e) for e in embeddings)
        db.commit()
        return {
            "id": person.id,
            "name": person.name,
            "added": len(embeddings),
            "embeddings": len(person.embeddings),
        }


# format: binary, щоб Swagger UI показував вибір файлів для масиву
PhotosField = File(..., json_schema_extra={"items": {"type": "string", "format": "binary"}})


async def read_photos(photos: list[UploadFile]) -> list[bytes]:
    if not 1 <= len(photos) <= MAX_PHOTOS:
        raise HTTPException(status_code=400, detail=f"Upload 1-{MAX_PHOTOS} photos")
    return [await p.read() for p in photos]


@app.post("/api/people", dependencies=[Depends(require_admin)])
async def register_person(name: str = Form(...), photos: list[UploadFile] = PhotosField):
    blobs = await read_photos(photos)
    return await run_in_threadpool(create_person, name.strip(), blobs)


@app.post("/api/people/{person_id}/photos", dependencies=[Depends(require_admin)])
async def add_photos(person_id: int, photos: list[UploadFile] = PhotosField):
    blobs = await read_photos(photos)
    return await run_in_threadpool(add_embeddings, person_id, blobs)


@app.get("/api/people", dependencies=[Depends(require_admin)])
def list_people():
    with SessionLocal() as db:
        rows = db.execute(
            select(Person.id, Person.name, Person.created_at, func.count(FaceEmbedding.id))
            .outerjoin(FaceEmbedding)
            .group_by(Person.id)
            .order_by(Person.id)
        ).all()
    return [{"id": r[0], "name": r[1], "created_at": r[2], "embeddings": r[3]} for r in rows]


@app.delete("/api/people/{person_id}", dependencies=[Depends(require_admin)])
def delete_person(person_id: int):
    with SessionLocal() as db:
        person = db.get(Person, person_id)
        if person is None:
            raise HTTPException(status_code=404, detail="Person not found")
        db.delete(person)
        db.commit()
    return {"status": "deleted", "id": person_id}


# ---------- Журнал ----------

@app.get("/api/events", dependencies=[Depends(require_admin)])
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