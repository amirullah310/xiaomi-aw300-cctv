"""
Xiaomi AW300 (mxiang.camera.mod13)
Video : go2rtc -> RTSP lokal -> OpenCV
Kontrol: MIoT via python-miio
Script ini TIDAK menulis go2rtc.yaml.
"""
import os
import subprocess
import sys
import time

# Sembunyikan peringatan decoder H.265 ("Could not find ref with POC ...").
# Peringatan ini muncul terus dari stream AW300 tapi gambarnya tetap utuh.
# Di Windows, modul FFmpeg OpenCV hanya membaca variabel ini kalau sudah ada saat
# proses dimulai, jadi script menjalankan ulang dirinya sekali dengan variabel tersebut.
if "OPENCV_FFMPEG_LOGLEVEL" not in os.environ:
    env = dict(os.environ, OPENCV_FFMPEG_LOGLEVEL="-8")
    sys.exit(subprocess.call([sys.executable, *sys.argv], env=env))

import cv2
from miio import MiotDevice


def load_env(path=".env"):
    """Muat CAMERA_IP / CAMERA_TOKEN dari .env tanpa menimpa env yang sudah di-set."""
    if not os.path.exists(path):
        return
    for line in open(path, encoding="utf-8"):
        key, sep, value = line.strip().partition("=")
        if sep and key and not key.startswith("#"):
            os.environ.setdefault(key, value)


load_env()

CAMERA_IP = os.environ["CAMERA_IP"]
CAMERA_TOKEN = os.environ["CAMERA_TOKEN"]
RTSP_URL = os.environ.get("RTSP_URL", "rtsp://127.0.0.1:8554/aw300_live")
# Default 0: go2rtc biasanya sudah berjalan terpisah. Set START_GO2RTC=1 kalau mau app ini yang menjalankannya.
START_GO2RTC = os.environ.get("START_GO2RTC", "0") == "1"

SIID_CTRL, PIID_NIGHT = 2, 3
SIID_SUB, AIID_ALARM_PLAY, AIID_ALARM_STOP = 4, 1, 3

cam = MiotDevice(ip=CAMERA_IP, token=CAMERA_TOKEN)


def miot(fn, *args):
    try:
        print("MIoT OK:", fn(*args))
    except Exception as e:
        print("MIoT gagal:", e)


def open_stream(timeout=30):
    deadline = time.time() + timeout
    while time.time() < deadline:
        cap = cv2.VideoCapture(RTSP_URL, cv2.CAP_FFMPEG)
        if cap.isOpened():
            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            return cap
        cap.release()
        time.sleep(1)
    raise RuntimeError("Stream tidak terbuka. Cek http://localhost:1984")


try:
    import msvcrt  # Windows: baca tombol yang diketik di jendela konsol
except ImportError:
    msvcrt = None


def read_key():
    """Ambil tombol dari jendela video (cv2) atau dari konsol (Windows)."""
    key = cv2.waitKey(1) & 0xFF
    if key != 0xFF:
        return chr(key).lower()
    if msvcrt is not None and msvcrt.kbhit():
        return msvcrt.getwch().lower()
    return ""


engine = None
if START_GO2RTC:
    exe = "go2rtc.exe" if sys.platform.startswith("win") else "./go2rtc"
    engine = subprocess.Popen([exe, "-config", "go2rtc.yaml"])

cap = None
try:
    cap = open_stream()
    print("[A] alarm  [S] stop alarm  [N] night vision full color  [Q] keluar")
    print("Tombol bisa diketik di jendela video atau di konsol ini.")
    fails = 0
    window_ready = False
    while True:
        ok, frame = cap.read()
        if not ok:
            fails += 1
            if fails > 20:
                cap.release()
                cap = open_stream()
                fails = 0
            continue
        fails = 0
        cv2.imshow("AW300", frame)
        if not window_ready:
            cv2.setWindowProperty("AW300", cv2.WND_PROP_TOPMOST, 1)
            window_ready = True
        key = read_key()
        if key == "q":
            break
        elif key == "a":
            print("[A] bunyikan alarm...")
            miot(cam.call_action_by, SIID_SUB, AIID_ALARM_PLAY)
        elif key == "s":
            print("[S] hentikan alarm...")
            miot(cam.call_action_by, SIID_SUB, AIID_ALARM_STOP)
        elif key == "n":
            print("[N] night vision -> full color...")
            miot(cam.set_property_by, SIID_CTRL, PIID_NIGHT, 2)
finally:
    if cap is not None:
        cap.release()
    cv2.destroyAllWindows()
    if engine is not None:
        engine.terminate()
