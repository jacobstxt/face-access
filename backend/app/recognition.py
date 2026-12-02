import cv2
import numpy as np
from insightface.app import FaceAnalysis


class FaceRecognizer:
    def __init__(self, model_name: str = "buffalo_l", det_size: tuple[int, int] = (640, 640)):
        # Завантажуємо лише детекцію та розпізнавання (без віку/статі/landmarks 3D)
        self.app = FaceAnalysis(
            name=model_name,
            providers=["CPUExecutionProvider"],
            allowed_modules=["detection", "recognition"],
        )
        self.app.prepare(ctx_id=-1, det_size=det_size)  # ctx_id=-1 -> CPU

    @staticmethod
    def decode(jpeg: bytes) -> np.ndarray | None:
        return cv2.imdecode(np.frombuffer(jpeg, dtype=np.uint8), cv2.IMREAD_COLOR)

    def faces(self, img: np.ndarray) -> list:
        return self.app.get(img)

    def largest_face(self, img: np.ndarray):
        faces = self.app.get(img)
        if not faces:
            return None
        return max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))