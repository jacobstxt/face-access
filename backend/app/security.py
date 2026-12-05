import bcrypt

MIN_PASSWORD_LEN = 8
MAX_PASSWORD_BYTES = 72 


_DUMMY_HASH = bcrypt.hashpw(b"dummy-password", bcrypt.gensalt())


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    data = password.encode("utf-8")
    if password_hash is None or len(data) > MAX_PASSWORD_BYTES:
        bcrypt.checkpw(b"dummy-password", _DUMMY_HASH)
        return False
    return bcrypt.checkpw(data, password_hash.encode())
