# Face Access

Face-recognition access control: an ESP32-CAM sends frames to a server that identifies the person and decides whether to grant access.

```
ESP32-CAM ──JPEG──► FastAPI ──► InsightFace (buffalo_l) ──► PostgreSQL + pgvector
                       ▲
Browser ──► nginx (admin app, :8080) ──/api──┘
```

## Structure

| Path | Description |
|------|-------------|
| `backend/app/main.py` | FastAPI app: startup (DB, model) and router registration |
| `backend/app/routers/` | Endpoints: `auth`, `frames`, `people`, `events`, `device`, `admins` |
| `backend/app/config.py` | Settings from environment variables |
| `backend/app/deps.py` | Shared dependencies: device key, admin session, recognizer |
| `backend/app/security.py` | Password hashing (bcrypt) |
| `backend/app/create_admin.py` | CLI to create the first admin or reset a password |
| `backend/app/recognition.py` | Face detection (SCRFD) and embeddings (ArcFace R50, 512-d) |
| `backend/app/db.py` | SQLAlchemy models: `people`, `face_embeddings`, `access_events`, `admins` |
| `backend/alembic/` | Database migrations (Alembic) |
| `frontend/` | Admin web app (Vite + React + TypeScript); `Dockerfile` and `nginx.conf` serve the build |
| `firmware/face_access_cam/` | ESP32-CAM firmware (AI-Thinker) |
| `docker-compose.yml` | `db` (pgvector), `backend` and `frontend` (nginx) services |

## Running

1. Create `.env` in the repo root:
   ```env
   POSTGRES_USER=face
   POSTGRES_PASSWORD=change-me
   POSTGRES_DB=face_access
   DEVICE_KEY=change-me      # camera key
   SESSION_SECRET=change-me  # signs the admin session cookie
   MATCH_THRESHOLD=0.55      # max cosine distance for a match
   ```
   Generate secrets with `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
2. Start:
   ```sh
   docker compose up -d --build
   ```
   This starts the database, the backend and the admin app. On first start the model (~300 MB) is downloaded to `./models`, and database migrations are applied automatically.
3. Create an admin — see [Admin accounts](#admin-accounts).
4. Open the admin app at http://localhost:8080 and sign in. API docs: http://localhost:8000/docs

The `frontend` container is nginx: it serves the built app and proxies `/api` and `/health` to the backend, so the session cookie works on one origin. After changing frontend code, rebuild it with `docker compose up -d --build frontend`.

## Frontend development

For live reload while working on the frontend, run the Vite dev server instead of rebuilding the container. Requires Node.js 20.19+ or 22.12+ and a running backend.

```sh
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in with an admin account. The dev server proxies `/api` and `/health` to `http://localhost:8000`, so the session cookie works without CORS. To point it at another backend, set `BACKEND_URL` before `npm run dev`.

`npm run build` type-checks and writes a static build to `frontend/dist/`; `npm run lint` runs oxlint.

## Admin accounts

There are no admins after a fresh install, so create the first one from the command line. After that, manage admins on the **Admins** page of the web app or through `/api/admins`.

> **Note:** run these commands from the repo root with the containers up (`docker compose up -d`). They execute inside the `backend` container, which has the dependencies and database access. Running `python -m app.create_admin` with your local Python fails with `ModuleNotFoundError` and cannot reach the database.

**Create an admin.** The username can be up to 50 characters. The command asks for the password twice (8 characters minimum, 72 bytes maximum):
```sh
docker compose exec backend python -m app.create_admin admin
```
Passwords are stored as bcrypt hashes in the `admins` table.

**Change a password.** Run the same command with an existing username; it updates the password:
```sh
docker compose exec backend python -m app.create_admin admin
```

**Log in.**
- Swagger (http://localhost:8000/docs): call `POST /api/auth/login` with `{"username": "admin", "password": "..."}`. The browser keeps the session cookie for 12 h and sends it with later requests. Use `POST /api/auth/logout` to end the session.
- curl: log in with `-c cookies.txt` and pass `-b cookies.txt` to later calls (see the example in [API](#api)).

**Failed logins are rate-limited.** After 5 failed attempts for one username, or 20 from one client address, within 5 minutes, `POST /api/auth/login` returns `429` with a `Retry-After` header until the oldest of those attempts is 5 minutes old. A successful login clears the username's counter. The counters live in the backend's memory and reset on restart. Behind nginx the client address comes from `X-Real-IP`; the per-username limit holds even if that header is forged on direct requests to `:8000`.

**Manage admins in the web app.** The **Admins** page lists all admins and lets any signed-in admin:
- add an admin (username without spaces, up to 50 characters; password 8 characters to 72 bytes);
- change any admin's password; changing your own requires the current password;
- delete another admin, which also ends their active sessions. You cannot delete your own account, so at least one admin always remains.

All admins have the same rights. Changing a password does not end sessions that are already signed in.

## Database migrations

The backend runs `alembic upgrade head` on startup. To change the schema:

1. Edit the models in `backend/app/db.py`.
2. Generate a migration and review it in `backend/alembic/versions/`:
   ```sh
   docker compose exec backend alembic revision --autogenerate -m "describe change"
   ```
3. Restart the backend (or run `docker compose exec backend alembic upgrade head`).

Other useful commands: `alembic current`, `alembic history`, `alembic downgrade -1`.

## API

Admin endpoints require a session: `POST /api/auth/login` sets an HttpOnly cookie valid for 12 h. In Swagger, call login once and the browser sends the cookie with later requests.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `POST` | `/api/auth/login` | — | `{"username", "password"}` → sets the session cookie; `429` after too many failed attempts (see below) |
| `POST` | `/api/auth/logout` | — | Clears the session |
| `GET` | `/api/auth/me` | Admin | Current admin |
| `GET` | `/api/admins` | Admin | List admins |
| `POST` | `/api/admins` | Admin | `{"username", "password"}` → create an admin; `409` if the username is taken |
| `PUT` | `/api/admins/{id}/password` | Admin | `{"password", "current_password"}`; `current_password` is required only for your own account (`403` if wrong) |
| `DELETE` | `/api/admins/{id}` | Admin | Delete another admin; `409` for your own account |
| `GET` | `/health` | — | Service and model status |
| `POST` | `/api/frame` | `X-Device-Key` | JPEG frame (up to 2 MB) → `granted` / `denied` / `no_face` |
| `POST` | `/api/people` | Admin | Enroll: `name` (1–100 characters) + 1–5 photos (one face each, up to 10 MB each) |
| `POST` | `/api/people/{id}/photos` | Admin | Add 1–5 more photos (up to 10 MB each) to an existing person |
| `GET` | `/api/people` | Admin | List people |
| `DELETE` | `/api/people/{id}` | Admin | Delete a person |
| `GET` | `/api/events` | Admin | Access log, newest first → `{"total", "items"}` (filters below) |
| `GET` | `/api/events/{id}/frame` | Admin | JPEG frame saved for the event; `404` if it was deleted |
| `POST` | `/api/device/pause` | Admin | Pause the camera (frames are ignored) |
| `POST` | `/api/device/resume` | Admin | Resume the camera |
| `GET` | `/api/device` | `X-Device-Key` or Admin | Pause state; polled by the camera while paused |

`GET /api/events` query parameters, all optional:

| Parameter | Description |
|-----------|-------------|
| `limit` | Page size, 1–500 (default 50) |
| `offset` | Number of events to skip (default 0) |
| `granted` | `true` or `false` |
| `person_id` | Events of one person |
| `since`, `until` | ISO 8601 time range, e.g. `2026-12-01T00:00:00Z`; `until` is exclusive and must be later than `since`. Times without a timezone are treated as UTC |

Enrollment example (the cookie jar keeps the session between calls):
```sh
curl -c cookies.txt -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" -d '{"username":"admin","password":"..."}'
curl -b cookies.txt -X POST http://localhost:8000/api/people \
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
3. Flash. The camera sends a frame every 5 s and prints the server's decision to the serial monitor (115200 baud). While paused by the server, it stops sending frames and checks every 30 s whether it has been resumed.

## How recognition works

1. On enrollment, an embedding (512 numbers) is computed for each photo. Only embeddings are stored, not the photos.
2. For each camera frame, the server takes the largest face, computes its embedding and searches for the nearest one among all enrolled people.
3. If the cosine distance is ≤ `MATCH_THRESHOLD`, access is granted. Every attempt is logged to `access_events`; the frame is saved to `data/frames/`.

## Limitations

- No liveness detection: the system can be fooled with a photo.
- InsightFace pretrained models are licensed for non-commercial use only.
