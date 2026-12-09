import os
from pathlib import Path

DEVICE_KEY = os.environ["DEVICE_KEY"].encode()
SESSION_SECRET = os.environ["SESSION_SECRET"]  
SESSION_MAX_AGE = 12 * 60 * 60 
MATCH_THRESHOLD = float(os.getenv("MATCH_THRESHOLD", "0.55")) 
MIN_DET_SCORE = float(os.getenv("MIN_DET_SCORE", "0.6"))
MAX_PHOTOS = 5
MAX_PHOTO_BYTES = 10 * 1024 * 1024
MAX_FRAME_BYTES = 2 * 1024 * 1024
MAX_NAME_LEN = 100
MAX_USERNAME_LEN = 50

FRAMES_DIR = Path("/data/frames")
PAUSE_FLAG = Path("/data/paused")
