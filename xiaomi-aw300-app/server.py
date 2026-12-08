"""
Backend dashboard CCTV (banyak kamera Xiaomi).

Satu proses untuk:
  - membaca stream go2rtc (RTSP lokal) tiap kamera dan menyajikannya sebagai MJPEG
  - menjalankan YOLO (satu model, dipakai bergantian oleh semua kamera; GPU kalau ada)
  - mengontrol kamera lewat MIoT (python-miio), sesuai model yang dikenal
  - galeri snapshot di folder detections/
  - menyajikan dashboard React (dashboard/dist) di http://localhost:8765

Daftar kamera ada di cameras.json (dibuat otomatis dari .env saat pertama jalan).
Script ini TIDAK menulis go2rtc.yaml. go2rtc harus sudah berjalan.
Jalankan: .venv\\Scripts\\python.exe server.py
"""
import os
import subprocess
import sys

# Sembunyikan peringatan decoder H.265 (lihat app.py untuk alasannya).
if "OPENCV_FFMPEG_LOGLEVEL" not in os.environ:
    env = dict(os.environ, OPENCV_FFMPEG_LOGLEVEL="-8")
    sys.exit(subprocess.call([sys.executable, *sys.argv], env=env))

import asyncio
import json
import re
import shutil
import socket
import threading
import time
import urllib.parse
import urllib.request
from collections import Counter, deque
from datetime import datetime
from pathlib import Path

import cv2
import torch
from urllib.parse import quote

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from miio import MiotDevice
from pydantic import BaseModel, Field
from ultralytics import YOLO

from stream_reader import LatestFrame

BASE_DIR = Path(__file__).resolve().parent
SNAPSHOT_DIR = BASE_DIR / "detections"
DIST_DIR = BASE_DIR / "dashboard" / "dist"
CAMERAS_FILE = BASE_DIR / "cameras.json"
MODELS_DIR = BASE_DIR / "models"           # model YOLO yang diunggah peserta (.pt)
WEB_MODELS_DIR = BASE_DIR / "web_models"   # hasil konversi .pt -> .onnx utk inferensi di browser (/w)
WEBYOLO_DIR = BASE_DIR / "webyolo"         # halaman /w + onnxruntime-web (dilayani statis)
SNAPSHOT_DIR.mkdir(exist_ok=True)
MODELS_DIR.mkdir(exist_ok=True)
WEB_MODELS_DIR.mkdir(exist_ok=True)

GO2RTC_API = os.environ.get("GO2RTC_API", "http://127.0.0.1:1984")
GO2RTC_RTSP = os.environ.get("GO2RTC_RTSP", "rtsp://127.0.0.1:8554")

# Mode lab:
#   SOURCE kosong  -> "sumber": punya akun Xiaomi + go2rtc, menyajikan stream untuk perangkat lain.
#   SOURCE diisi   -> "node":  tidak perlu akun; tarik stream dari sumber, jalankan YOLO sendiri.
#     contoh: set SOURCE_URL=http://10.113.19.149:8765 lalu jalankan server.py
SOURCE_URL = os.environ.get("SOURCE_URL", "").rstrip("/")
ROLE = "node" if SOURCE_URL else "source"
NODE_NAME = os.environ.get("NODE_NAME", socket.gethostname())
if ROLE == "node":
    _host = urllib.parse.urlparse(SOURCE_URL).hostname or "127.0.0.1"
    GO2RTC_RTSP = os.environ.get("GO2RTC_RTSP", f"rtsp://{_host}:8554")  # tarik stream dari go2rtc sumber

MODEL_NAME = os.environ.get("YOLO_MODEL", "yolo11n.pt")
PORT = int(os.environ.get("DASHBOARD_PORT", "8765"))
# Default 0.0.0.0 supaya bisa diakses perangkat lain di Wi-Fi yang sama (mode lab).
# Set DASHBOARD_HOST=127.0.0.1 kalau hanya mau diakses dari laptop ini.
HOST = os.environ.get("DASHBOARD_HOST", "0.0.0.0")
MODEL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}\.pt$")   # nama file model yang aman
MAX_MODEL_MB = int(os.environ.get("MAX_MODEL_MB", "300"))
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
# Tampilan model peserta lewat link (/m): tiap model berjalan sendiri di GPU laptop ini.
# Dibatasi supaya GPU tidak kewalahan (GTX 1650 realistis 2-3 model berbeda bersamaan).
MAX_VIEW_MODELS = int(os.environ.get("MAX_VIEW_MODELS", "3"))
VIEW_IDLE_SEC = 60   # runner model dibuang (GPU dibebaskan) kalau tak ada penonton selama ini


def lan_urls():
    """Alamat http yang bisa dibuka perangkat lain di jaringan yang sama. IP utama di depan."""
    ips, primary = [], None
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))          # tidak mengirim paket; hanya memilih interface
        primary = s.getsockname()[0]
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.append(info[4][0])
    except Exception:
        pass
    seen, out = set(), []
    for ip in ([primary] if primary else []) + sorted(ips):
        if ip and ip not in seen and not ip.startswith(("127.", "169.254.")):
            seen.add(ip)
            out.append(f"http://{ip}:{PORT}")
    return out


# ------------------------------------------------------------ konfigurasi

def read_env(path=BASE_DIR / ".env"):
    if not path.exists():
        return {}
    out = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        key, sep, value = line.strip().partition("=")
        if sep and key and not key.startswith("#"):
            out[key] = value
    return out


def fetch_source_cameras():
    """Mode node: ambil daftar kamera dari laptop sumber (tanpa akun/token)."""
    for _ in range(30):
        try:
            with urllib.request.urlopen(f"{SOURCE_URL}/api/cameras", timeout=3) as r:
                cams = json.load(r)
            if cams:
                return [{"id": c["id"], "name": c.get("name", c["id"]), "stream": c["stream"],
                         "lenses": c.get("lenses", [])} for c in cams]
        except Exception as e:
            print(f"Menunggu sumber {SOURCE_URL} ... ({e})")
        time.sleep(2)
    sys.exit(f"Tidak bisa mengambil daftar kamera dari sumber {SOURCE_URL}. "
             f"Pastikan laptop sumber menyala dan satu Wi-Fi.")


def load_cameras():
    """Baca cameras.json. Kalau belum ada, buat dari .env (setup satu kamera AW300 sebelumnya)."""
    if ROLE == "node":
        return fetch_source_cameras()
    if not CAMERAS_FILE.exists():
        env = read_env()
        if not env.get("CAMERA_IP"):
            sys.exit("cameras.json belum ada dan .env tidak berisi CAMERA_IP. Lihat cameras.example.json.")
        cams = [{
            "id": "aw300",
            "name": "AW300",
            "stream": "aw300_live",
            "model": "mxiang.camera.mod13",
            "did": env.get("CAMERA_DID", ""),
            "ip": env["CAMERA_IP"],
            "token": env.get("CAMERA_TOKEN", ""),
        }]
        CAMERAS_FILE.write_text(json.dumps(cams, indent=2), encoding="utf-8")
        print("cameras.json dibuat dari .env")
    cams = json.loads(CAMERAS_FILE.read_text(encoding="utf-8"))
    seen = set()
    for c in cams:
        if not ID_RE.match(c.get("id", "")):
            sys.exit(f"cameras.json: id kamera tidak valid: {c.get('id')!r} (huruf kecil/angka/-/_)")
        if c["id"] in seen:
            sys.exit(f"cameras.json: id kamera dobel: {c['id']}")
        seen.add(c["id"])
        if not c.get("stream"):
            sys.exit(f"cameras.json: kamera {c['id']} belum punya 'stream' (nama stream di go2rtc)")
        # Kamera multi-lensa yang hanya melayani satu sesi (mis. CW100 Dual): satu tab, lensa dipilih.
        # "lenses": [{"id": "L", "name": "Kiri", "stream": "cw100_l"}, ...]
        lenses = c.get("lenses") or []
        if lenses and not all(l.get("id") and l.get("stream") for l in lenses):
            sys.exit(f"cameras.json: kamera {c['id']}: tiap lensa butuh 'id' dan 'stream'")
    return cams


# ---------------------------------------------------------------- MIoT

# Pemetaan properti per model: nama -> (siid, piid, tipe). Model lain: kontrol tidak tersedia.
# Sumber AW300: https://home.miot-spec.com/spec/mxiang.camera.mod13
MODEL_PROPS = {
    "mxiang.camera.mod13": {
        "props": {
            "night_vision": (2, 3, int),   # 0 hitam-putih, 1 smart, 2 full color
            "recording": (2, 7, int),      # 0 selalu, 1 saat gerakan, 2 tidak
            "indicator": (4, 1, bool),     # lampu indikator
            "alarm_auto": (4, 4, bool),    # saklar alarm suara+lampu (pengaturan)
            "motion": (5, 1, bool),        # motion detection
        },
        "ranges": {"night_vision": (0, 2), "recording": (0, 2)},
        "alarm": (4, 1, 3),                # siid, aiid play, aiid stop
    },
}


class MiotControl:
    """Status kamera dibaca di thread background; endpoint GET hanya mengembalikan cache."""

    def __init__(self, ip, token, spec, interval=10.0):
        self.spec = spec
        self.dev = MiotDevice(ip=ip, token=token, timeout=5)
        self.lock = threading.Lock()  # python-miio tidak thread-safe
        self.state = {"online": False, "supported": True, "values": {}, "updated_at": 0,
                      "error": "belum dibaca"}
        self.interval = interval
        threading.Thread(target=self._poll, daemon=True).start()

    def _poll(self):
        while True:
            self.refresh()
            time.sleep(self.interval)

    def refresh(self):
        props = self.spec["props"]
        req = [{"did": name, "siid": s, "piid": p} for name, (s, p, _) in props.items()]
        try:
            with self.lock:
                res = self.dev.get_properties(req, property_getter="get_properties", max_properties=10)
            values = {r["did"]: props[r["did"]][2](r["value"])
                      for r in res if r.get("code") == 0 and r["did"] in props}
            self.state = {"online": True, "supported": True, "values": values,
                          "updated_at": time.time() * 1000}
        except Exception as e:
            # Simpan nilai terakhir supaya UI tetap menampilkan sesuatu saat kamera sesaat tidak merespons.
            self.state = {**self.state, "online": False, "error": str(e)}

    def set(self, name, value):
        props = self.spec["props"]
        if name not in props:
            raise KeyError(name)
        if name in self.spec["ranges"]:
            lo, hi = self.spec["ranges"][name]
            if not lo <= int(value) <= hi:
                raise ValueError(f"{name} harus {lo}..{hi}")
        siid, piid, typ = props[name]
        with self.lock:
            res = self.dev.set_property_by(siid, piid, typ(value))
        if res and res[0].get("code", 0) != 0:
            raise RuntimeError(f"kamera menolak (code {res[0]['code']})")
        self.state["values"][name] = typ(value)

    def alarm(self, action):
        siid, play, stop = self.spec["alarm"]
        with self.lock:
            self.dev.call_action_by(siid, play if action == "play" else stop)


# ------------------------------------------------------------ YOLO bersama

class YoloConfig(BaseModel):
    enabled: bool = True
    conf: float = Field(0.4, ge=0.05, le=0.95)
    classes: list[str] = []        # kosong = semua kelas
    save_snapshots: bool = True
    save_class: str = "person"
    cooldown: float = Field(10, ge=1, le=3600)


class SharedYolo:
    """Satu model untuk semua kamera. Inferensi dikunci supaya aman dipakai banyak thread."""

    def __init__(self):
        self.use_gpu = torch.cuda.is_available()
        self.device = 0 if self.use_gpu else "cpu"
        self.device_name = torch.cuda.get_device_name(0) if self.use_gpu else "CPU"
        self.model_name = MODEL_NAME
        self.model = YOLO(self._resolve(MODEL_NAME))
        self.names = self.model.names
        self.config = YoloConfig()
        self.lock = threading.Lock()

    @staticmethod
    def _resolve(name):
        """Model yang diunggah -> file di models/. Nama bawaan (yolo11n.pt) -> diunduh ultralytics."""
        p = MODELS_DIR / name
        return str(p) if p.exists() else name

    def switch_model(self, name):
        """Ganti model aktif. Memuat model baru sambil mengunci inferensi (beberapa detik)."""
        model = YOLO(self._resolve(name))      # muat dulu; kalau gagal, model lama tetap dipakai
        with self.lock:
            self.model, self.names, self.model_name = model, model.names, name

    def list_models(self):
        out = [{"name": MODEL_NAME, "active": self.model_name == MODEL_NAME, "builtin": True, "size": 0}]
        for p in sorted(MODELS_DIR.glob("*.pt")):
            if p.name == MODEL_NAME:
                continue
            out.append({"name": p.name, "active": self.model_name == p.name,
                        "builtin": False, "size": p.stat().st_size})
        return out

    def class_ids(self):
        if not self.config.classes:
            return None
        lookup = {n: i for i, n in self.names.items()}
        return [lookup[c] for c in self.config.classes if c in lookup] or None

    def predict(self, frame):
        with self.lock:
            return self.model.predict(frame, device=self.device,
                                      quantize=16 if self.use_gpu else None,
                                      conf=self.config.conf, classes=self.class_ids(),
                                      verbose=False)[0]


# ---------------------------------------------------------------- kamera

def snapshot_name(cam_id, label):
    return f"{cam_id}__{datetime.now():%Y%m%d_%H%M%S}_{label}.jpg"


class CameraWorker:
    def __init__(self, cfg, yolo: SharedYolo):
        self.cfg = cfg
        self.id = cfg["id"]
        self.yolo = yolo
        self.lenses = cfg.get("lenses") or []
        self.lens = next((l["id"] for l in self.lenses if l["stream"] == cfg["stream"]),
                         self.lenses[0]["id"] if self.lenses else None)
        self.stream = next((l["stream"] for l in self.lenses if l["id"] == self.lens), cfg["stream"])
        self.reader = LatestFrame(f"{GO2RTC_RTSP}/{self.stream}")
        spec = MODEL_PROPS.get(cfg.get("model", ""))
        if spec and cfg.get("ip") and cfg.get("token"):
            self.miot = MiotControl(cfg["ip"], cfg["token"], spec)
        else:
            self.miot = None
            reason = ("model belum didukung" if not spec else "ip/token belum diisi di cameras.json")
            self.miot_state = {"online": False, "supported": False, "values": {}, "updated_at": 0,
                               "error": reason}
        self.lock = threading.Lock()
        self.jpeg = None
        self.jpeg_id = 0
        self.viewers = 0          # koneksi MJPEG yang terbuka
        self.last_view = 0.0      # terakhir frame.jpg diminta
        self.raw_jpeg = None      # frame MENTAH (tanpa anotasi) untuk inferensi di browser (/w)
        self.raw_jid = 0
        self.raw_viewers = 0
        self.raw_last_view = 0.0
        self.fps = 0.0
        self.counts = {}
        self.history = deque(maxlen=3600)  # (timestamp, Counter) maks 1 sampel/detik, 60 menit
        self.last_save = 0.0
        self.width = self.height = 0
        threading.Thread(target=self._loop, daemon=True).start()

    @property
    def camera_state(self):
        return self.miot.state if self.miot else self.miot_state

    def _loop(self):
        last_id = 0
        last_hist = 0.0
        while True:
            frame, fid = self.reader.get_with_id()
            if frame is None or fid == last_id:
                time.sleep(0.01)
                continue
            last_id = fid
            self.height, self.width = frame.shape[:2]
            cfg = self.yolo.config
            counts = Counter()
            out = frame
            record = cfg.enabled
            if cfg.enabled:
                t0 = time.time()
                result = self.yolo.predict(frame)
                dt = max(time.time() - t0, 1e-3)
                self.fps = 0.9 * self.fps + 0.1 * (1 / dt) if self.fps else 1 / dt
                counts = Counter(self.yolo.names[int(c)] for c in result.boxes.cls)
                out = result.plot()
                if (cfg.save_snapshots and cfg.save_class and counts.get(cfg.save_class)
                        and time.time() - self.last_save >= cfg.cooldown):
                    self.last_save = time.time()
                    cv2.imwrite(str(SNAPSHOT_DIR / snapshot_name(self.id, cfg.save_class)), out)
            else:
                self.fps = 0.0

            jpeg = None
            # encode JPEG hanya kalau ada yang menonton (MJPEG atau frame.jpg dalam 5 detik terakhir)
            if self.viewers > 0 or time.time() - self.last_view < 5:
                ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 80])
                jpeg = buf.tobytes() if ok else None
            raw = None   # frame mentah untuk /w (inferensi di browser): tanpa anotasi host
            if self.raw_viewers > 0 or time.time() - self.raw_last_view < 5:
                ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                raw = buf.tobytes() if ok else None
            with self.lock:
                self.counts = dict(counts)
                if jpeg is not None:
                    self.jpeg = jpeg
                    self.jpeg_id += 1
                if raw is not None:
                    self.raw_jpeg = raw
                    self.raw_jid += 1
            now = time.time()
            if record and now - last_hist >= 1:
                last_hist = now
                self.history.append((now, counts))

    def set_lens(self, lens_id):
        lens = next((l for l in self.lenses if l["id"] == lens_id), None)
        if not lens:
            raise KeyError(lens_id)
        if lens_id == self.lens:
            return
        self.lens, self.stream = lens_id, lens["stream"]
        with self.lock:
            self.jpeg, self.counts = None, {}
            self.jpeg_id += 1
        self.reader.set_url(f"{GO2RTC_RTSP}/{self.stream}")

    def latest_jpeg(self):
        with self.lock:
            return self.jpeg, self.jpeg_id

    def latest_raw(self):
        with self.lock:
            return self.raw_jpeg, self.raw_jid

    def snapshot(self):
        frame = self.reader.get()
        if frame is None:
            return None
        name = snapshot_name(self.id, "manual")
        cv2.imwrite(str(SNAPSHOT_DIR / name), frame)
        return name

    def per_minute(self, minutes=30):
        """Jumlah maksimum per kelas yang terlihat bersamaan di tiap menit.
        Menit tanpa sampel sama sekali (server belum jalan / YOLO mati) -> counts None."""
        now = time.time()
        start = int(now // 60) * 60 - (minutes - 1) * 60
        buckets = [{"t": start + i * 60, "counts": None} for i in range(minutes)]
        for ts, counts in list(self.history):
            idx = int((ts - start) // 60)
            if 0 <= idx < minutes:
                b = buckets[idx]
                if b["counts"] is None:
                    b["counts"] = Counter()
                for k, v in counts.items():
                    b["counts"][k] = max(b["counts"][k], v)
        return [{"t": b["t"] * 1000, "counts": None if b["counts"] is None else dict(b["counts"])}
                for b in buckets]

    def summary(self, go2rtc_streams):
        st = self.camera_state
        return {
            "id": self.id,
            "name": self.cfg.get("name", self.id),
            "model": self.cfg.get("model", ""),
            "ip": self.cfg.get("ip", ""),
            "stream": self.stream,
            "stream_configured": go2rtc_streams is not None and self.stream in go2rtc_streams,
            "lenses": [{"id": l["id"], "name": l.get("name", l["id"])} for l in self.lenses],
            "lens": self.lens,
            "online": self.reader.online,
            "fps": round(self.reader.fps, 1),
            "width": self.width,
            "height": self.height,
            "yolo_fps": round(self.fps, 1),
            "counts": self.counts,
            "controls": {"supported": st["supported"], "online": st["online"]},
        }


CAMERA_CONFIGS = load_cameras()
yolo = SharedYolo()
cameras: dict[str, CameraWorker] = {c["id"]: CameraWorker(c, yolo) for c in CAMERA_CONFIGS}


# ---------------- tampilan model peserta lewat link (/m): model independen di GPU laptop ini ----
# Tiap ModelRunner mengambil frame MENTAH dari CameraWorker yang sama (decode go2rtc tetap sekali),
# lalu inferensi model sendiri -> JPEG sendiri per kamera. Peserta yang memilih model yang sama
# berbagi satu runner, jadi beban GPU tergantung jumlah model BERBEDA, bukan jumlah penonton.

class ModelRunner:
    def __init__(self, name):
        self.name = name
        self.model = YOLO(SharedYolo._resolve(name))
        self.names = self.model.names
        self.use_gpu = torch.cuda.is_available()
        self.device = 0 if self.use_gpu else "cpu"
        self.infer_lock = threading.Lock()
        self.lock = threading.Lock()
        self.cams = {cid: {"jpeg": None, "jid": 0, "viewers": 0, "last_view": 0.0,
                           "fps": 0.0, "counts": {}} for cid in cameras}
        self.last_active = time.time()
        self.alive = True
        threading.Thread(target=self._loop, daemon=True).start()

    def touch(self, cam_id):
        self.cams[cam_id]["last_view"] = self.last_active = time.time()

    def _watching(self, st):
        return st["viewers"] > 0 or time.time() - st["last_view"] < 5

    def _loop(self):
        last_ids = {cid: 0 for cid in self.cams}
        while self.alive:
            busy = False
            for cid, cam in cameras.items():
                st = self.cams[cid]
                if not self._watching(st):
                    continue
                frame, fid = cam.reader.get_with_id()
                if frame is None or fid == last_ids[cid]:
                    continue
                last_ids[cid] = fid
                busy = True
                t0 = time.time()
                with self.infer_lock:
                    result = self.model.predict(frame, device=self.device,
                                                quantize=16 if self.use_gpu else None,
                                                conf=0.4, verbose=False)[0]
                dt = max(time.time() - t0, 1e-3)
                out = result.plot()
                ok, buf = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 80])
                counts = Counter(self.names[int(c)] for c in result.boxes.cls)
                with self.lock:
                    if ok:
                        st["jpeg"], st["jid"] = buf.tobytes(), st["jid"] + 1
                    st["fps"] = 0.9 * st["fps"] + 0.1 * (1 / dt) if st["fps"] else 1 / dt
                    st["counts"] = dict(counts)
                self.last_active = time.time()
            time.sleep(0.005 if busy else 0.2)

    def latest(self, cam_id):
        with self.lock:
            st = self.cams[cam_id]
            return st["jpeg"], st["jid"]

    def idle(self):
        return (all(c["viewers"] == 0 for c in self.cams.values())
                and time.time() - self.last_active > VIEW_IDLE_SEC)

    def stop(self):
        self.alive = False
        try:
            del self.model
            if self.use_gpu:
                torch.cuda.empty_cache()
        except Exception:
            pass


view_runners: dict[str, ModelRunner] = {}
view_lock = threading.Lock()


def valid_model_name(name):
    return name == MODEL_NAME or (bool(MODEL_RE.match(name)) and (MODELS_DIR / name).exists())


def get_runner(name) -> ModelRunner:
    if ROLE != "source":
        raise HTTPException(404, "tampilan model hanya tersedia di laptop sumber")
    if not valid_model_name(name):
        raise HTTPException(404, f"model tidak ada: {name}")
    with view_lock:
        r = view_runners.get(name)
        if r:
            return r
        if len(view_runners) >= MAX_VIEW_MODELS:
            raise HTTPException(503, f"kapasitas penuh: maks {MAX_VIEW_MODELS} model berbeda bisa "
                                     f"berjalan bersamaan di laptop ini. Pakai model yang sudah "
                                     f"berjalan, atau tunggu salah satu selesai.")
        try:
            r = ModelRunner(name)
        except Exception as e:
            raise HTTPException(400, f"gagal memuat model: {e}")
        view_runners[name] = r
        return r


def view_reaper():
    """Bebaskan GPU: buang runner yang tak ada penontonnya lagi."""
    while True:
        time.sleep(15)
        with view_lock:
            for n in [n for n, r in view_runners.items() if r.idle()]:
                view_runners.pop(n).stop()


if ROLE == "source":
    threading.Thread(target=view_reaper, daemon=True).start()


def node_heartbeat():
    """Mode node: lapor ke sumber tiap 10 dtk supaya muncul di daftar perangkat dosen."""
    while True:
        try:
            urls = lan_urls()
            my_url = urls[0] if urls else f"http://127.0.0.1:{PORT}"
            data = json.dumps({"name": NODE_NAME, "url": my_url, "model": yolo.model_name}).encode()
            req = urllib.request.Request(f"{SOURCE_URL}/api/nodes", data=data,
                                         headers={"Content-Type": "application/json"}, method="POST")
            urllib.request.urlopen(req, timeout=3).read()
        except Exception:
            pass
        time.sleep(10)


if ROLE == "node":
    threading.Thread(target=node_heartbeat, daemon=True).start()


def get_cam(cam_id) -> CameraWorker:
    cam = cameras.get(cam_id)
    if not cam:
        raise HTTPException(404, f"kamera tidak dikenal: {cam_id}")
    return cam


# ------------------------------------------------------------------- API

app = FastAPI(title="CCTV Dashboard")


def go2rtc_streams():
    try:
        with urllib.request.urlopen(f"{GO2RTC_API}/api/streams", timeout=1) as r:
            return json.load(r)
    except Exception:
        return None


def stream_catalog():
    """Nama stream yang tersedia. Sumber: dari go2rtc. Node: dari laptop sumber. None kalau mati."""
    if ROLE == "node":
        try:
            with urllib.request.urlopen(f"{SOURCE_URL}/api/cameras", timeout=2) as r:
                return {c["stream"] for c in json.load(r)}
        except Exception:
            return None
    return go2rtc_streams()


@app.get("/api/system")
def system():
    streams = stream_catalog()
    return {
        "role": ROLE,                       # "source" (punya kamera) / "node" (ikut stream)
        "source_url": SOURCE_URL or None,
        "node_name": NODE_NAME,
        "go2rtc": {"running": streams is not None},
        "yolo": {"device": yolo.device_name, "gpu": yolo.use_gpu, "model": yolo.model_name,
                 "enabled": yolo.config.enabled},
        "cameras": [c.summary(streams) for c in cameras.values()],
        "time": time.time() * 1000,
    }


@app.get("/api/access")
def access():
    """Alamat yang bisa dibuka perangkat lain di Wi-Fi yang sama (untuk dibagikan di lab)."""
    return {"urls": lan_urls(), "port": PORT}


@app.get("/api/cameras")
def list_cameras():
    """Daftar kamera (tanpa akun/token) supaya perangkat node bisa ikut streamnya."""
    return [{"id": c.id, "name": c.cfg.get("name", c.id), "stream": c.stream,
             "lenses": [{"id": l["id"], "name": l.get("name", l["id"]), "stream": l["stream"]}
                        for l in c.lenses]}
            for c in cameras.values()]


# --------- tampilan model peserta lewat link (/m): model independen, tanpa install di perangkat ---

@app.get("/api/view/models")
def view_models():
    """Daftar model + kamera untuk halaman /m, plus kapasitas model dan yang sedang berjalan."""
    return {"models": yolo.list_models(), "cameras": list_cameras(),
            "max": MAX_VIEW_MODELS, "active": sorted(view_runners.keys())}


@app.get("/api/view/{model}/cameras/{cam_id}/frame.jpg")
def view_frame(model: str, cam_id: str):
    get_cam(cam_id)
    r = get_runner(model)
    r.touch(cam_id)
    jpeg, _ = r.latest(cam_id)
    if jpeg is None:
        raise HTTPException(503, "belum ada frame (model baru dimuat, coba sebentar lagi)")
    return Response(jpeg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/api/view/{model}/cameras/{cam_id}/stream.mjpeg")
async def view_mjpeg(model: str, cam_id: str):
    get_cam(cam_id)
    r = get_runner(model)
    st = r.cams[cam_id]

    async def gen():
        st["viewers"] += 1
        r.last_active = time.time()
        try:
            last = 0
            while True:
                jpeg, jid = r.latest(cam_id)
                if jpeg is None or jid == last:
                    await asyncio.sleep(0.02)
                    continue
                last = jid
                yield (b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                       + str(len(jpeg)).encode() + b"\r\n\r\n" + jpeg + b"\r\n")
        finally:
            st["viewers"] -= 1

    return StreamingResponse(gen(), media_type="multipart/x-mixed-replace; boundary=frame",
                             headers={"Cache-Control": "no-store"})


@app.get("/api/view/{model}/cameras/{cam_id}/counts")
def view_counts(model: str, cam_id: str):
    get_cam(cam_id)
    r = get_runner(model)
    r.touch(cam_id)
    with r.lock:
        st = r.cams[cam_id]
        return {"counts": st["counts"], "fps": round(st["fps"], 1)}


@app.get("/m")
def guest_page():
    """Halaman tamu: peserta pilih kamera + model sendiri, lihat stream dengan modelnya.
    Model berjalan di laptop sumber ini, jadi perangkat peserta tak perlu install apa pun."""
    if ROLE != "source":
        raise HTTPException(404, "halaman ini hanya di laptop sumber")
    return FileResponse(BASE_DIR / "guest.html")


# ---- Inferensi di BROWSER (/w): host cuma kirim frame MENTAH; YOLO jalan di perangkat user ----
# User buka link, ambil stream saja, model (ONNX) diunduh & dijalankan browsernya sendiri.
# Host tetap seperti biasa dan TIDAK ikut menghitung YOLO untuk user ini.

@app.get("/api/raw/{cam_id}/frame.jpg")
def raw_frame(cam_id: str):
    cam = get_cam(cam_id)
    cam.raw_last_view = time.time()
    jpeg, _ = cam.latest_raw()
    if jpeg is None or not cam.reader.online:
        raise HTTPException(503, "belum ada frame")
    return Response(jpeg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/api/raw/{cam_id}/stream.mjpeg")
async def raw_mjpeg(cam_id: str):
    cam = get_cam(cam_id)

    async def gen():
        cam.raw_viewers += 1
        try:
            last = 0
            while True:
                jpeg, jid = cam.latest_raw()
                if jpeg is None or jid == last:
                    await asyncio.sleep(0.02)
                    continue
                last = jid
                yield (b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                       + str(len(jpeg)).encode() + b"\r\n\r\n" + jpeg + b"\r\n")
        finally:
            cam.raw_viewers -= 1

    return StreamingResponse(gen(), media_type="multipart/x-mixed-replace; boundary=frame",
                             headers={"Cache-Control": "no-store"})


web_export_lock = threading.Lock()


WEB_IMGSZ = {320, 416, 512, 640}   # ukuran input yg diizinkan (kelipatan 32); kecil = cepat


def ensure_onnx(name: str, imgsz: int = 640):
    """Pastikan ada .onnx untuk ukuran ini (+ sidecar .json nama kelas). Export sekali, lalu di-cache.
    Ukuran lebih kecil = inferensi di browser lebih cepat (akurasi objek kecil turun)."""
    if not valid_model_name(name):
        raise HTTPException(404, f"model tidak ada: {name}")
    if imgsz not in WEB_IMGSZ:
        raise HTTPException(400, f"imgsz harus salah satu dari {sorted(WEB_IMGSZ)}")
    stem = name[:-3] if name.endswith(".pt") else name
    onnx_path = WEB_MODELS_DIR / f"{stem}__{imgsz}.onnx"
    meta_path = WEB_MODELS_DIR / f"{stem}__{imgsz}.json"
    if onnx_path.exists() and meta_path.exists():
        return onnx_path, meta_path
    with web_export_lock:
        if not (onnx_path.exists() and meta_path.exists()):
            m = YOLO(SharedYolo._resolve(name))
            out = Path(m.export(format="onnx", imgsz=imgsz, opset=12, simplify=True, dynamic=False))
            out.replace(onnx_path)
            meta_path.write_text(json.dumps({
                "names": {int(k): v for k, v in m.names.items()},
                "imgsz": imgsz, "model": name,
            }), encoding="utf-8")
    return onnx_path, meta_path


@app.get("/api/web-models")
def web_models():
    """Model yang bisa dipakai di browser, plus ukuran input yang tersedia (kecil=cepat)."""
    out = [{"name": m["name"], "builtin": m["builtin"]} for m in yolo.list_models()]
    return {"models": out, "cameras": list_cameras(), "sizes": sorted(WEB_IMGSZ)}


@app.get("/api/web-models/{name}/meta.json")
def web_model_meta(name: str, imgsz: int = 640):
    _, meta = ensure_onnx(name, imgsz)
    return json.loads(meta.read_text(encoding="utf-8"))


@app.get("/api/web-models/{name}/model.onnx")
def web_model_onnx(name: str, imgsz: int = 640):
    onnx_path, _ = ensure_onnx(name, imgsz)
    return FileResponse(onnx_path, media_type="application/octet-stream",
                        headers={"Cache-Control": "no-store"})


@app.get("/w")
def web_inference_page():
    if ROLE != "source":
        raise HTTPException(404, "halaman ini hanya di laptop sumber")
    return FileResponse(WEBYOLO_DIR / "index.html")


# --------- registry peserta (mode sumber): daftar perangkat node yang bisa dipantau dosen ---------

NODES: dict[str, dict] = {}
NODES_LOCK = threading.Lock()


class NodeInfo(BaseModel):
    name: str
    url: str
    model: str = ""


@app.post("/api/nodes")
def register_node(info: NodeInfo):
    with NODES_LOCK:
        NODES[info.url] = {"name": info.name, "model": info.model, "last_seen": time.time()}
    return {"ok": True}


@app.get("/api/nodes")
def list_nodes():
    """Perangkat peserta yang aktif (heartbeat < 40 dtk). Dosen bisa klik untuk memantau."""
    now = time.time()
    with NODES_LOCK:
        out = [{"name": v["name"], "url": u, "model": v["model"], "age": round(now - v["last_seen"], 1)}
               for u, v in NODES.items() if now - v["last_seen"] < 40]
    out.sort(key=lambda n: n["name"].lower())
    return {"nodes": out}


@app.get("/api/cameras/{cam_id}/state")
def camera_state(cam_id: str):
    return get_cam(cam_id).camera_state


class PropValue(BaseModel):
    value: int | bool


@app.put("/api/cameras/{cam_id}/props/{name}")
def camera_set(cam_id: str, name: str, body: PropValue):
    cam = get_cam(cam_id)
    if not cam.miot:
        raise HTTPException(400, f"kontrol tidak tersedia: {cam.camera_state['error']}")
    try:
        cam.miot.set(name, body.value)
        return cam.miot.state
    except KeyError:
        raise HTTPException(404, f"properti tidak dikenal: {name}")
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, f"MIoT gagal: {e}")


@app.post("/api/cameras/{cam_id}/alarm/{action}")
def camera_alarm(cam_id: str, action: str):
    cam = get_cam(cam_id)
    if action not in ("play", "stop"):
        raise HTTPException(404, "aksi harus play atau stop")
    if not cam.miot:
        raise HTTPException(400, f"kontrol tidak tersedia: {cam.camera_state['error']}")
    try:
        cam.miot.alarm(action)
        return {"ok": True, "action": action}
    except Exception as e:
        raise HTTPException(502, f"MIoT gagal: {e}")


@app.put("/api/cameras/{cam_id}/lens/{lens_id}")
def camera_lens(cam_id: str, lens_id: str):
    cam = get_cam(cam_id)
    try:
        cam.set_lens(lens_id)
    except KeyError:
        raise HTTPException(404, f"lensa tidak dikenal: {lens_id}")
    return {"lens": cam.lens, "stream": cam.stream}


def go2rtc_webrtc(stream: str, offer: bytes) -> str:
    req = urllib.request.Request(f"{GO2RTC_API}/api/webrtc?src={quote(stream)}", data=offer,
                                 headers={"Content-Type": "application/sdp"}, method="POST")
    with urllib.request.urlopen(req, timeout=15) as r:
        return r.read().decode()


@app.post("/api/cameras/{cam_id}/webrtc")
async def camera_webrtc(cam_id: str, request: Request):
    """Audio kamera (dengar) dan mikrofon browser ke speaker kamera (bicara) lewat WebRTC go2rtc.
    Body: SDP offer dari browser; balasan: SDP answer. Memakai stream yang sama dengan video,
    jadi tidak membuka sesi baru ke kamera."""
    cam = get_cam(cam_id)
    offer = await request.body()
    if not offer.startswith(b"v=0"):
        raise HTTPException(400, "body harus SDP offer")
    try:
        answer = await asyncio.to_thread(go2rtc_webrtc, cam.stream, offer)
    except Exception as e:
        raise HTTPException(502, f"go2rtc WebRTC gagal: {e}")
    return Response(answer, media_type="application/sdp")


@app.get("/api/cameras/{cam_id}/stream.mjpeg")
async def mjpeg(cam_id: str):
    cam = get_cam(cam_id)

    async def gen():
        cam.viewers += 1
        try:
            last = 0
            while True:
                jpeg, jid = cam.latest_jpeg()
                if jpeg is None or jid == last:
                    await asyncio.sleep(0.02)
                    continue
                last = jid
                yield (b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                       + str(len(jpeg)).encode() + b"\r\n\r\n" + jpeg + b"\r\n")
        finally:
            cam.viewers -= 1

    return StreamingResponse(gen(), media_type="multipart/x-mixed-replace; boundary=frame",
                             headers={"Cache-Control": "no-store"})


@app.get("/api/cameras/{cam_id}/frame.jpg")
def frame_jpg(cam_id: str):
    """Satu frame terbaru. Dipakai grid semua kamera supaya tidak menahan koneksi terbuka
    (browser membatasi ~6 koneksi per server; satu MJPEG = satu koneksi)."""
    cam = get_cam(cam_id)
    cam.last_view = time.time()
    jpeg, _ = cam.latest_jpeg()
    if jpeg is None or not cam.reader.online:
        raise HTTPException(503, "belum ada frame")
    return Response(jpeg, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


@app.get("/api/cameras/{cam_id}/history")
def camera_history(cam_id: str, minutes: int = 30):
    return get_cam(cam_id).per_minute(max(5, min(minutes, 60)))


@app.post("/api/cameras/{cam_id}/snapshot")
def take_snapshot(cam_id: str):
    name = get_cam(cam_id).snapshot()
    if not name:
        raise HTTPException(503, "belum ada frame dari stream")
    return {"name": name, "url": f"/detections/{name}"}


@app.get("/api/yolo")
def yolo_state():
    return {"config": yolo.config, "device": yolo.device_name, "model": yolo.model_name,
            "models": yolo.list_models(), "class_names": sorted(yolo.names.values())}


@app.put("/api/yolo")
def yolo_update(cfg: YoloConfig):
    unknown = [c for c in cfg.classes + ([cfg.save_class] if cfg.save_class else [])
               if c not in yolo.names.values()]
    if unknown:
        raise HTTPException(400, f"kelas tidak dikenal: {unknown}")
    yolo.config = cfg
    return yolo_state()


class ModelName(BaseModel):
    name: str


@app.put("/api/yolo/model")
def yolo_set_model(body: ModelName):
    """Ganti model aktif (nama bawaan atau nama file yang sudah diunggah)."""
    if body.name != MODEL_NAME and not (MODELS_DIR / body.name).exists():
        raise HTTPException(404, f"model tidak ada: {body.name}")
    try:
        yolo.switch_model(body.name)
    except Exception as e:
        raise HTTPException(400, f"gagal memuat model: {e}")
    return yolo_state()


@app.post("/api/yolo/models")
async def yolo_upload_model(file: UploadFile = File(...)):
    """Unggah model YOLO (.pt) hasil training. Langsung tersedia untuk dipilih.
    Catatan: file .pt memuat kode saat dibaca — hanya unggah model yang dipercaya."""
    name = Path(file.filename or "").name
    if not MODEL_RE.match(name):
        raise HTTPException(400, "nama file harus .pt (huruf/angka/._- , maks 64 karakter)")
    dest = MODELS_DIR / name
    tmp = MODELS_DIR / f"{name[:-3]}__uploading.pt"   # tetap berakhiran .pt agar bisa divalidasi
    size = 0
    limit = MAX_MODEL_MB * 1024 * 1024
    try:
        with tmp.open("wb") as f:
            while chunk := await file.read(1 << 20):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, f"model terlalu besar (maks {MAX_MODEL_MB} MB)")
                f.write(chunk)
        try:
            YOLO(str(tmp))                      # validasi: benar-benar model YOLO yang bisa dimuat
        except HTTPException:
            raise
        except Exception as e:
            raise HTTPException(400, f"bukan model YOLO yang valid: {e}")
        tmp.replace(dest)
    finally:
        tmp.unlink(missing_ok=True)
    return {"name": name, "models": yolo.list_models()}


@app.delete("/api/yolo/models/{name}")
def yolo_delete_model(name: str):
    if name == MODEL_NAME:
        raise HTTPException(400, "model bawaan tidak bisa dihapus")
    if name == yolo.model_name:
        raise HTTPException(400, "model sedang dipakai; ganti model dulu")
    path = (MODELS_DIR / name).resolve()
    if path.parent != MODELS_DIR.resolve() or path.suffix != ".pt" or not path.exists():
        raise HTTPException(404, "model tidak ditemukan")
    path.unlink()
    return {"ok": True, "models": yolo.list_models()}


def parse_snapshot(p: Path):
    """Nama: <kamera>__<YYYYmmdd_HHMMSS>_<label>.jpg. File lama tanpa awalan = kamera pertama."""
    stem = p.stem
    cam_id, sep, rest = stem.partition("__")
    if not sep:
        cam_id, rest = CAMERA_CONFIGS[0]["id"], stem
    parts = rest.split("_")
    return cam_id, (parts[2] if len(parts) > 2 else "person"), parts[0]


@app.get("/api/snapshots")
def snapshots(camera: str | None = None, limit: int = 24):
    files = sorted(SNAPSHOT_DIR.glob("*.jpg"), key=lambda p: p.stat().st_mtime, reverse=True)
    today = datetime.now().strftime("%Y%m%d")
    items, total, today_n = [], 0, 0
    for p in files:
        cam_id, label, day = parse_snapshot(p)
        if camera and cam_id != camera:
            continue
        total += 1
        today_n += day == today
        if len(items) < limit:
            st = p.stat()
            items.append({"name": p.name, "url": f"/detections/{p.name}", "size": st.st_size,
                          "time": st.st_mtime * 1000, "label": label, "camera": cam_id})
    return {"items": items, "total": total, "today": today_n}


@app.delete("/api/snapshots/{name}")
def delete_snapshot(name: str):
    path = (SNAPSHOT_DIR / name).resolve()
    if path.parent != SNAPSHOT_DIR.resolve() or path.suffix != ".jpg" or not path.exists():
        raise HTTPException(404, "snapshot tidak ditemukan")
    path.unlink()
    return {"ok": True}


app.mount("/detections", StaticFiles(directory=SNAPSHOT_DIR), name="detections")

if WEBYOLO_DIR.exists():
    app.mount("/webyolo", StaticFiles(directory=WEBYOLO_DIR), name="webyolo")

if DIST_DIR.exists():
    app.mount("/assets", StaticFiles(directory=DIST_DIR / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        target = (DIST_DIR / path).resolve()
        if path and target.is_file() and DIST_DIR.resolve() in target.parents:
            return FileResponse(target)
        return FileResponse(DIST_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    if ROLE == "node":
        print(f"Mode NODE -> sumber {SOURCE_URL} (YOLO lokal: {yolo.model_name})")
    else:
        print("Mode SUMBER (punya akun Xiaomi + go2rtc; perangkat lain bisa ikut streamnya)")
    print(f"Kamera: {', '.join(f'{c['id']} ({c['stream']})' for c in CAMERA_CONFIGS)}")
    print(f"Dashboard: http://localhost:{PORT}")
    if ROLE == "source":
        print(f"Link model peserta (buka di browser, tanpa install): http://localhost:{PORT}/m "
              f"(maks {MAX_VIEW_MODELS} model berbeda bersamaan)")
        print(f"Link inferensi-di-browser (host ringan, YOLO di perangkat user): "
              f"http://localhost:{PORT}/w")
    if HOST == "0.0.0.0":
        for url in lan_urls():
            extra = f"  |  model peserta: {url}/m  |  deteksi di browser: {url}/w" if ROLE == "source" else ""
            print(f"  di Wi-Fi yang sama: {url}{extra}")
    if not DIST_DIR.exists():
        print("dashboard/dist belum ada. Jalankan 'npm run build' di folder dashboard, "
              "atau 'npm run dev' untuk mode pengembangan (http://localhost:5173).")
    uvicorn.run(app, host=HOST, port=PORT, log_level="warning")
