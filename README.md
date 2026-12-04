# Face Access

Face-recognition access control: an ESP32-CAM sends frames to a server that identifies the person and decides whether to grant access.

```
ESP32-CAM ──JPEG──► FastAPI ──► InsightFace (buffalo_l) ──► PostgreSQL + pgvector
```

## Structure

| Path | Description |
|------|-------------|
| `backend/app/main.py` | FastAPI app: startup (DB, model) and router registration |
| `backend/app/routers/` | Endpoints: `frames`, `people`, `events`, `device` |
| `backend/app/config.py` | Settings from environment variables |
| `backend/app/deps.py` | Shared dependencies: API key checks, recognizer |
| `backend/app/recognition.py` | Face detection (SCRFD) and embeddings (ArcFace R50, 512-d) |
| `backend/app/db.py` | SQLAlchemy models: `people`, `face_embeddings`, `access_events` |
| `firmware/face_access_cam/` | ESP32-CAM firmware (AI-Thinker) |
| `docker-compose.yml` | `db` (pgvector) and `backend` services |

## Running the backend

1. Create `.env` in the repo root:
   ```env
   POSTGRES_USER=face
   POSTGRES_PASSWORD=change-me
   POSTGRES_DB=face_access
   DEVICE_KEY=change-me      # camera key
   ADMIN_KEY=change-me       # admin key
   MATCH_THRESHOLD=0.55      # max cosine distance for a match
   ```
2. Start:
   ```sh
   docker compose up -d --build
   ```
   On first start the model (~300 MB) is downloaded to `./models`.
3. API docs: http://localhost:8000/docs

## API

| Method | Path | Key | Description |
|--------|------|-----|-------------|
| `GET` | `/health` | — | Service and model status |
| `POST` | `/api/frame` | `X-Device-Key` | JPEG frame → `granted` / `denied` / `no_face` |
| `POST` | `/api/people` | `X-Admin-Key` | Enroll: `name` + 1–5 photos (one face each) |
| `POST` | `/api/people/{id}/photos` | `X-Admin-Key` | Add 1–5 more photos to an existing person |
| `GET` | `/api/people` | `X-Admin-Key` | List people |
| `DELETE` | `/api/people/{id}` | `X-Admin-Key` | Delete a person |
| `GET` | `/api/events?limit=50` | `X-Admin-Key` | Access log |
| `POST` | `/api/device/pause` | `X-Admin-Key` | Pause the camera (frames are ignored) |
| `POST` | `/api/device/resume` | `X-Admin-Key` | Resume the camera |
| `GET` | `/api/device` | `X-Device-Key` | Pause state, polled by the camera while paused |

Enrollment example:
```sh
curl -X POST http://localhost:8000/api/people -H "X-Admin-Key: <ADMIN_KEY>" \
  -F "name=Maksym" -F "photos=@me1.jpg" -F "photos=@me2.jpg"
```

## Firmware

1. Arduino IDE + ESP32 core, board **AI Thinker ESP32-CAM**.
2. Create `firmware/face_access_cam/secrets.h`:
   ```cpp
   #pragma once
   #define WIFI_SSID     "..."
   #define WIFI_PASSWORD "..."
   #define SERVER_URL    "http://<server-ip>:8000/api/frame"
   #define DEVICE_KEY    "..."   // same as in .env
   ```
3. Flash. The camera sends a frame every 5 s. While paused by the server, it stops sending frames and checks every 30 s whether it has been resumed.

## How recognition works

1. On enrollment, an embedding (512 numbers) is computed for each photo. Only embeddings are stored, not the photos.
2. For each camera frame, the server takes the largest face, computes its embedding and searches for the nearest one among all enrolled people.
3. If the cosine distance is ≤ `MATCH_THRESHOLD`, access is granted. Every attempt is logged to `access_events`; the frame is saved to `data/frames/`.

## Limitations

- No liveness detection: the system can be fooled with a photo.
- InsightFace pretrained models are licensed for non-commercial use only.
