import getpass
import sys

from sqlalchemy import select

from .db import Admin, SessionLocal, init_db
from .security import MAX_PASSWORD_BYTES, MIN_PASSWORD_LEN, hash_password


def main() -> None:
    if len(sys.argv) != 2 or not sys.argv[1].strip():
        sys.exit("Usage: python -m app.create_admin <username>")
    username = sys.argv[1].strip()

    password = getpass.getpass("Password: ")
    if getpass.getpass("Repeat password: ") != password:
        sys.exit("Passwords do not match")
    if len(password) < MIN_PASSWORD_LEN:
        sys.exit(f"Password must be at least {MIN_PASSWORD_LEN} characters")
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        sys.exit(f"Password must be at most {MAX_PASSWORD_BYTES} bytes")

    init_db()
    with SessionLocal() as db:
        admin = db.scalar(select(Admin).where(Admin.username == username))
        if admin is None:
            db.add(Admin(username=username, password_hash=hash_password(password)))
            action = "created"
        else:
            admin.password_hash = hash_password(password)
            action = "password updated"
        db.commit()
    print(f"Admin '{username}' {action}")


if __name__ == "__main__":
    main()
