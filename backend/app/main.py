from contextlib import asynccontextmanager

from fastapi import FastAPI, Request

from .config import FRAMES_DIR
from .db import init_db
from .recognition import FaceRecognizer
from .routers import device, events, frames, people

TAGS = [
    {"name": "camera", "description": "Frames from the ESP32-CAM (X-Device-Key)"},
    {"name": "people", "description": "Person enrollment (X-Admin-Key)"},
    {"name": "events", "description": "Access log (X-Admin-Key)"},
    {"name": "device", "description": "Camera pause control"},
    {"name": "system", "description": "Service status"},
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    FRAMES_DIR.mkdir(parents=True, exist_ok=True)
    init_db()
    app.state.recognizer = FaceRecognizer()  # модель вантажиться один раз при старті
    yield


app = FastAPI(title="Face Access API", lifespan=lifespan, openapi_tags=TAGS)

app.include_router(frames.router)
app.include_router(people.router)
app.include_router(events.router)
app.include_router(device.router)


@app.get("/health", tags=["system"])
def health(request: Request):
    return {"status": "ok", "model_loaded": getattr(request.app.state, "recognizer", None) is not None}
