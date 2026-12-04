import os
from pathlib import Path

DEVICE_KEY = os.environ["DEVICE_KEY"].encode()
ADMIN_KEY = os.environ["ADMIN_KEY"].encode()
MATCH_THRESHOLD = float(os.getenv("MATCH_THRESHOLD", "0.55")) 
MIN_DET_SCORE = float(os.getenv("MIN_DET_SCORE", "0.6"))
MAX_PHOTOS = 5

FRAMES_DIR = Path("/data/frames")
PAUSE_FLAG = Path("/data/paused")
