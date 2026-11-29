"""
Deteksi objek YOLO pada stream Xiaomi AW300.
Video: go2rtc -> RTSP lokal -> OpenCV -> YOLO (GPU kalau tersedia)

Environment variable (opsional):
  RTSP_URL       default rtsp://127.0.0.1:8554/aw300_live
  YOLO_MODEL     default yolo11n.pt (diunduh otomatis saat pertama dipakai)
  YOLO_CLASSES   daftar kelas yang ditampilkan, pisahkan koma. Kosong = semua 80 kelas.
                 contoh: person,car,motorcycle
  YOLO_CONF      ambang keyakinan, default 0.4
  SAVE_CLASS     kelas yang memicu simpan snapshot, default person. Kosong = nonaktif.
  SAVE_COOLDOWN  jeda minimal antar snapshot (detik), default 10

Tombol (di jendela video atau konsol): [Q] keluar
"""
import os
import subprocess
import sys

# Sembunyikan peringatan decoder H.265 dari FFmpeg (lihat app.py untuk alasannya).
if "OPENCV_FFMPEG_LOGLEVEL" not in os.environ:
    env = dict(os.environ, OPENCV_FFMPEG_LOGLEVEL="-8")
    sys.exit(subprocess.call([sys.executable, *sys.argv], env=env))

import time
from datetime import datetime

import cv2
import torch
from ultralytics import YOLO

from stream_reader import LatestFrame

try:
    import msvcrt
except ImportError:
    msvcrt = None

RTSP_URL = os.environ.get("RTSP_URL", "rtsp://127.0.0.1:8554/aw300_live")
MODEL = os.environ.get("YOLO_MODEL", "yolo11n.pt")
CONF = float(os.environ.get("YOLO_CONF", "0.4"))
CLASSES = [c.strip() for c in os.environ.get("YOLO_CLASSES", "").split(",") if c.strip()]
SAVE_CLASS = os.environ.get("SAVE_CLASS", "person").strip()
SAVE_COOLDOWN = float(os.environ.get("SAVE_COOLDOWN", "10"))
SAVE_DIR = "detections"
WINDOW = "AW300 YOLO"


def read_key():
    key = cv2.waitKey(1) & 0xFF
    if key != 0xFF:
        return chr(key).lower()
    if msvcrt is not None and msvcrt.kbhit():
        return msvcrt.getwch().lower()
    return ""


def main():
    use_gpu = torch.cuda.is_available()
    device = 0 if use_gpu else "cpu"
    print(f"Device: {torch.cuda.get_device_name(0) if use_gpu else 'CPU (tanpa GPU)'}")

    model = YOLO(MODEL)
    class_ids = None
    if CLASSES:
        name_to_id = {name: i for i, name in model.names.items()}
        unknown = [c for c in CLASSES if c not in name_to_id]
        if unknown:
            sys.exit(f"Kelas tidak dikenal: {unknown}. Contoh kelas: person, car, motorcycle, dog")
        class_ids = [name_to_id[c] for c in CLASSES]
    print(f"Model: {MODEL} | kelas: {', '.join(CLASSES) if CLASSES else 'semua'} | conf: {CONF}")
    if SAVE_CLASS:
        os.makedirs(SAVE_DIR, exist_ok=True)
        print(f"Snapshot disimpan ke {SAVE_DIR}/ saat ada '{SAVE_CLASS}' (jeda {SAVE_COOLDOWN:.0f} detik)")
    print("[Q] keluar")

    stream = LatestFrame(RTSP_URL)
    last_save = 0.0
    fps = 0.0
    window_ready = False
    try:
        while True:
            frame = stream.get()
            if frame is None:
                if read_key() == "q":
                    break
                time.sleep(0.05)
                continue

            t0 = time.time()
            result = model.predict(frame, device=device, quantize=16 if use_gpu else None, conf=CONF,
                                   classes=class_ids, verbose=False)[0]
            dt = time.time() - t0
            fps = 0.9 * fps + 0.1 * (1.0 / dt) if fps else 1.0 / dt

            annotated = result.plot()
            names = [model.names[int(c)] for c in result.boxes.cls]
            cv2.putText(annotated, f"{fps:.1f} FPS | {len(names)} objek", (8, 350),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1, cv2.LINE_AA)
            cv2.imshow(WINDOW, annotated)
            if not window_ready:
                cv2.setWindowProperty(WINDOW, cv2.WND_PROP_TOPMOST, 1)
                window_ready = True

            if SAVE_CLASS and SAVE_CLASS in names and time.time() - last_save >= SAVE_COOLDOWN:
                last_save = time.time()
                path = os.path.join(SAVE_DIR, datetime.now().strftime("%Y%m%d_%H%M%S") + ".jpg")
                cv2.imwrite(path, annotated)
                print(f"[{datetime.now():%H:%M:%S}] {SAVE_CLASS} terdeteksi -> {path}")

            if read_key() == "q":
                break
    finally:
        stream.stop()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
