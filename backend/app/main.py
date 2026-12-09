from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from starlette.middleware.sessions import SessionMiddleware

from .config import FRAMES_DIR, SESSION_MAX_AGE, SESSION_SECRET
from .db import init_db
from .recognition import FaceRecognizer
from .routers import admins, auth, device, events, frames, people

TAGS = [
    {"name": "auth", "description": "Admin login; the session is kept in an HttpOnly cookie"},
    {"name": "camera", "description": "Frames from the ESP32-CAM (X-Device-Key)"},
    {"name": "people", "description": "Person enrollment (admin session)"},
    {"name": "events", "description": "Access log (admin session)"},
    {"name": "device", "description": "Camera pause control"},
    {"name": "admins", "description": "Admin accounts (admin session)"},
    {"name": "system", "description": "Service status"},
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    app.state.recognizer = FaceRecognizer()  # модель вантажиться один раз при старті
    yield


app = FastAPI(title="Face Access API", lifespan=lifespan, openapi_tags=TAGS)


app.add_middleware(
    SessionMiddleware,
    secret_key=SESSION_SECRET,
    session_cookie="face_access_session",
    max_age=SESSION_MAX_AGE,
    same_site="lax",
)

app.include_router(auth.router)
app.include_router(frames.router)
app.include_router(people.router)
app.include_router(events.router)
app.include_router(device.router)
app.include_router(admins.router)


@app.get("/health", tags=["system"])
def health(request: Request):
    return {"status": "ok", "model_loaded": getattr(request.app.state, "recognizer", None) is not None}
