import math
import time
from collections import deque
from threading import Lock


class FailureLimiter:
    def __init__(self, window_s: int, max_keys: int = 10_000):
        self.window_s = window_s
        self.max_keys = max_keys
        self._failures: dict[str, deque[float]] = {}
        self._lock = Lock()

    def _prune(self, key: str, now: float) -> deque[float] | None:
        q = self._failures.get(key)
        if q is None:
            return None
        while q and q[0] <= now - self.window_s:
            q.popleft()
        if not q:
            del self._failures[key]
            return None
        return q

    def retry_after(self, key: str, limit: int) -> int:
        now = time.monotonic()
        with self._lock:
            q = self._prune(key, now)
            if q is None or len(q) < limit:
                return 0
            return max(1, math.ceil(q[-limit] + self.window_s - now))

    def fail(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            q = self._prune(key, now)
            if q is None:
                if len(self._failures) >= self.max_keys:
                    for k in list(self._failures):
                        self._prune(k, now)
                    if len(self._failures) >= self.max_keys:
                        self._failures.pop(next(iter(self._failures)))
                q = self._failures[key] = deque()
            q.append(now)

    def reset(self, key: str) -> None:
        with self._lock:
            self._failures.pop(key, None)
