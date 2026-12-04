from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import func, select
from starlette.concurrency import run_in_threadpool

from ..config import MAX_PHOTOS
from ..db import FaceEmbedding, Person, SessionLocal
from ..deps import get_recognizer, require_admin
from ..recognition import FaceRecognizer

router = APIRouter(prefix="/api/people", tags=["people"], dependencies=[Depends(require_admin)])

# format: binary, щоб Swagger UI показував вибір файлів для масиву
PhotosField = File(..., json_schema_extra={"items": {"type": "string", "format": "binary"}})


def extract_embeddings(recognizer: FaceRecognizer, blobs: list[bytes]) -> list[list[float]]:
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


def create_person(recognizer: FaceRecognizer, name: str, blobs: list[bytes]) -> dict:
    embeddings = extract_embeddings(recognizer, blobs)

    # Зберігаємо лише ембединги, самі фото не зберігаються
    with SessionLocal() as db:
        person = Person(name=name, embeddings=[FaceEmbedding(embedding=e) for e in embeddings])
        db.add(person)
        db.commit()
        return {"id": person.id, "name": person.name, "embeddings": len(embeddings)}


def add_embeddings(recognizer: FaceRecognizer, person_id: int, blobs: list[bytes]) -> dict:
    with SessionLocal() as db:
        person = db.get(Person, person_id)
        if person is None:
            raise HTTPException(status_code=404, detail="Person not found")

        embeddings = extract_embeddings(recognizer, blobs)
        person.embeddings.extend(FaceEmbedding(embedding=e) for e in embeddings)
        db.commit()
        return {
            "id": person.id,
            "name": person.name,
            "added": len(embeddings),
            "embeddings": len(person.embeddings),
        }


async def read_photos(photos: list[UploadFile]) -> list[bytes]:
    if not 1 <= len(photos) <= MAX_PHOTOS:
        raise HTTPException(status_code=400, detail=f"Upload 1-{MAX_PHOTOS} photos")
    return [await p.read() for p in photos]


@router.get("")
def list_people():
    with SessionLocal() as db:
        rows = db.execute(
            select(Person.id, Person.name, Person.created_at, func.count(FaceEmbedding.id))
            .outerjoin(FaceEmbedding)
            .group_by(Person.id)
            .order_by(Person.id)
        ).all()
    return [{"id": r[0], "name": r[1], "created_at": r[2], "embeddings": r[3]} for r in rows]


@router.post("")
async def register_person(
    name: str = Form(...),
    photos: list[UploadFile] = PhotosField,
    recognizer: FaceRecognizer = Depends(get_recognizer),
):
    blobs = await read_photos(photos)
    return await run_in_threadpool(create_person, recognizer, name.strip(), blobs)


@router.post("/{person_id}/photos")
async def add_photos(
    person_id: int,
    photos: list[UploadFile] = PhotosField,
    recognizer: FaceRecognizer = Depends(get_recognizer),
):
    blobs = await read_photos(photos)
    return await run_in_threadpool(add_embeddings, recognizer, person_id, blobs)


@router.delete("/{person_id}")
def delete_person(person_id: int):
    with SessionLocal() as db:
        person = db.get(Person, person_id)
        if person is None:
            raise HTTPException(status_code=404, detail="Person not found")
        db.delete(person)
        db.commit()
    return {"status": "deleted", "id": person_id}
