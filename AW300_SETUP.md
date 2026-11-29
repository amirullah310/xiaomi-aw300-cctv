# Setup Xiaomi Outdoor Camera AW300 → Python (go2rtc + MIoT)

Instruksi untuk agent (Antigravity). Kerjakan per fase secara berurutan. **Jangan lanjut ke fase berikutnya sebelum checkpoint fase sekarang lolos.** Langkah bertanda 👤 harus dikerjakan oleh pengguna (login, captcha, password). Agent berhenti, minta pengguna mengerjakannya, lalu menunggu konfirmasi.

## Konteks

- Kamera: Xiaomi Outdoor Camera AW300, model MIoT `mxiang.camera.mod13`, codec video H.265.
- Kamera ini **tidak mendukung RTSP maupun ONVIF**. Videonya memakai protokol P2P Xiaomi (`miss`).
- Arsitektur:
  - **Video**: AW300 → go2rtc (source `xiaomi://`) → RTSP lokal `rtsp://127.0.0.1:8554/aw300_live` → OpenCV
  - **Kontrol**: Python → python-miio (MIoT, pakai token 32 hex) → AW300
- go2rtc **tidak** memakai token miio. go2rtc memakai login akun Xiaomi yang disimpan di `go2rtc.yaml` (bagian `xiaomi:` berisi `V1:...`).
- **Jangan pernah menimpa `go2rtc.yaml` dari kode.** Kalau file itu ditimpa, login akun Xiaomi ikut hilang.

## Struktur folder target

```
xiaomi-aw300-app/
├── go2rtc(.exe)          # binary go2rtc
├── go2rtc.yaml           # dibuat/diisi oleh go2rtc sendiri lewat WebUI
├── app.py                # aplikasi Python
├── requirements.txt
└── .venv/
```

---

## Fase 0: Cek lingkungan

1. Deteksi OS dan arsitektur CPU (Windows/Linux/macOS, amd64/arm64).
2. Cek Python dengan `python --version`. Disarankan Python 3.10 atau 3.11. Kalau python-miio gagal terpasang di versi yang lebih baru, pakai 3.11.
3. Buat folder `xiaomi-aw300-app` dan virtualenv `.venv` di dalamnya.

**Checkpoint:** folder dan venv sudah ada, dan Python bisa dijalankan dari venv.

## Fase 1: Pasang dan jalankan go2rtc

1. Unduh rilis **terbaru** go2rtc (minimal **v1.9.14**) dari `https://github.com/AlexxIT/go2rtc/releases`, sesuai OS:
   - Windows: `go2rtc_win64.zip` (ekstrak, ambil `go2rtc.exe`)
   - Linux amd64: `go2rtc_linux_amd64`
   - macOS: `go2rtc_mac_arm64.zip` / `go2rtc_mac_amd64.zip`
2. Taruh binary di root proyek dan ubah namanya menjadi `go2rtc` (atau `go2rtc.exe`). Di Linux/macOS, jalankan `chmod +x go2rtc`.
3. Jalankan go2rtc dari root proyek (supaya `go2rtc.yaml` dibuat di folder ini). Biarkan tetap berjalan di terminal terpisah.
4. Pastikan `http://localhost:1984` bisa diakses.

**Checkpoint:** WebUI go2rtc terbuka di port 1984.

## Fase 2: 👤 Login Xiaomi dan tambahkan kamera (manual)

Minta pengguna melakukan langkah-langkah berikut, lalu tunggu konfirmasinya:

1. Buka `http://localhost:1984`, lalu pilih **Add → Xiaomi**.
2. Login dengan akun Mi Home yang sama dengan di HP. Pilih **region yang sama dengan aplikasi Mi Home**. Masukkan kode verifikasi atau captcha kalau diminta.
3. Dari daftar kamera, pilih AW300 (`mxiang.camera.mod13`) dan tambahkan sebagai stream dengan nama **`aw300_live`**.
4. Klik stream `aw300_live` di WebUI dan pastikan video tampil.

Setelah pengguna konfirmasi, agent **membaca** `go2rtc.yaml` (tanpa mengubahnya) untuk memastikan ada:
```yaml
xiaomi:
  <ACCOUNT_ID>: V1:...
streams:
  aw300_live: xiaomi://<ACCOUNT_ID>:<region>@<IP_KAMERA>?did=<DID>&model=mxiang.camera.mod13
```
Catat `IP_KAMERA` dan `DID` untuk fase berikutnya. **Jangan tampilkan isi `V1:...` di log atau chat.**

Kalau stream sudah ada tapi namanya berbeda, minta izin pengguna sebelum mengganti namanya menjadi `aw300_live`.

**Troubleshooting fase ini:**
- Video tidak muncul: pastikan PC dan kamera di WiFi yang sama, live view di aplikasi Mi Home berjalan, dan PC terhubung ke internet (go2rtc butuh internet untuk mengambil kunci enkripsi).
- Gambar buram: tambahkan `&subtype=hd` di URL stream. Jangan langsung pakai `subtype=3` tanpa dites.
- Cek log di terminal go2rtc dan laporkan pesan error-nya ke pengguna.

**Checkpoint:** video `aw300_live` tampil di WebUI.

## Fase 3: Tes RTSP dari Python

1. Buat `requirements.txt`:
   ```
   opencv-python
   python-miio
   ```
2. Jalankan `pip install -r requirements.txt` di dalam venv.
3. Buat script tes sementara `test_rtsp.py`:
   ```python
   import cv2
   cap = cv2.VideoCapture("rtsp://127.0.0.1:8554/aw300_live", cv2.CAP_FFMPEG)
   ok, frame = cap.read()
   print("opened:", cap.isOpened(), "frame:", ok, None if not ok else frame.shape)
   if ok:
       cv2.imwrite("snapshot.jpg", frame)
   cap.release()
   ```
4. Jalankan script tersebut (go2rtc harus tetap berjalan).

**Kalau gagal decode (H.265):** jangan ubah `go2rtc.yaml` tanpa izin. Minta pengguna menambahkan stream kedua lewat WebUI atau config:
```yaml
  aw300_h264: ffmpeg:aw300_live#video=h264
```
(butuh ffmpeg terpasang di PC), lalu tes ulang dengan `rtsp://127.0.0.1:8554/aw300_h264`.

**Checkpoint:** `snapshot.jpg` berhasil dibuat dan gambarnya dari AW300.

## Fase 4: 👤 Ambil token MIoT

1. Unduh **Xiaomi-cloud-tokens-extractor** dari `https://github.com/PiotrMachowski/Xiaomi-cloud-tokens-extractor` (ikuti README-nya, pakai versi exe di Windows atau script Python).
2. Tool ini interaktif dan meminta username, password, dan server. **Pengguna sendiri yang menjalankan dan mengisinya.** Agent tidak boleh meminta atau menyimpan password pengguna.
3. Dari output untuk AW300, pengguna memberikan: **IP**, **TOKEN** (32 karakter hex), dan **model** (`mxiang.camera.mod13`).
4. Simpan ke file `.env` (jangan di-commit, tambahkan ke `.gitignore`):
   ```
   CAMERA_IP=192.168.x.x
   CAMERA_TOKEN=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

**Checkpoint:** token sudah ada di `.env`.

## Fase 5: Tes MIoT

Tes baca dulu (aman, tidak mengubah apa pun):
```python
import os
from miio import MiotDevice
cam = MiotDevice(ip=os.environ["CAMERA_IP"], token=os.environ["CAMERA_TOKEN"])
print(cam.get_property_by(2, 3))   # siid 2 piid 3 = night-shot (0 hitam-putih, 1 smart, 2 full color)
```

- Kalau berhasil: MIoT lokal jalan dan bisa lanjut ke Fase 6.
- Kalau **timeout**: MIoT lokal tidak dilayani kamera. Laporkan ke pengguna. Video tetap bisa dipakai. Alternatifnya MIoT lewat cloud (misalnya library `micloud`), dikerjakan terpisah setelah pengguna setuju.
- **Jangan** tes action alarm (`audible-alarm-play`) tanpa izin pengguna, karena sirene akan berbunyi keras.

**Checkpoint:** `get_property_by` mengembalikan nilai.

## Fase 6: Aplikasi utama `app.py`

Referensi MIoT AW300 (dari `https://home.miot-spec.com/spec/mxiang.camera.mod13`):

| Fungsi | siid | piid/aiid |
|---|---|---|
| Night vision (0 hitam-putih, 1 smart, 2 full color) | 2 | piid 3 |
| Rekam (0 selalu, 1 saat gerakan, 2 tidak) | 2 | piid 7 |
| Lampu indikator on/off | 4 | piid 1 |
| Saklar alarm suara+lampu (pengaturan) | 4 | piid 4 |
| **Bunyikan alarm sekarang** | 4 | aiid 1 (audible-alarm-play) |
| **Hentikan alarm** | 4 | aiid 3 (audible-alarm-stop) |
| Motion detection on/off | 5 | piid 1 |
| Start/stop stream RTSP via cloud (cadangan) | 8 | aiid 1 / aiid 2 |

Buat `app.py`:

```python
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

import cv2
from miio import MiotDevice

CAMERA_IP = os.environ["CAMERA_IP"]
CAMERA_TOKEN = os.environ["CAMERA_TOKEN"]
RTSP_URL = os.environ.get("RTSP_URL", "rtsp://127.0.0.1:8554/aw300_live")
START_GO2RTC = os.environ.get("START_GO2RTC", "1") == "1"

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


engine = None
if START_GO2RTC:
    exe = "go2rtc.exe" if sys.platform.startswith("win") else "./go2rtc"
    engine = subprocess.Popen([exe, "-config", "go2rtc.yaml"])

cap = None
try:
    cap = open_stream()
    print("[A] alarm  [S] stop alarm  [N] night vision full color  [Q] keluar")
    fails = 0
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
        key = cv2.waitKey(1) & 0xFF
        if key == ord("q"):
            break
        elif key == ord("a"):
            miot(cam.call_action_by, SIID_SUB, AIID_ALARM_PLAY)
        elif key == ord("s"):
            miot(cam.call_action_by, SIID_SUB, AIID_ALARM_STOP)
        elif key == ord("n"):
            miot(cam.set_property_by, SIID_CTRL, PIID_NIGHT, 2)
finally:
    if cap is not None:
        cap.release()
    cv2.destroyAllWindows()
    if engine is not None:
        engine.terminate()
```

Catatan:
- Muat `.env` sebelum menjalankan (misalnya lewat `python-dotenv` atau set environment variable di terminal).
- Kalau go2rtc sudah berjalan di terminal lain, jalankan dengan `START_GO2RTC=0` supaya tidak bentrok di port 1984/8554.
- Kalau memakai stream H.264 dari Fase 3, set `RTSP_URL=rtsp://127.0.0.1:8554/aw300_h264`.

**Checkpoint akhir:** jendela video AW300 tampil. Tombol `N` mengubah night vision. Tombol `A`/`S` dites hanya setelah pengguna setuju.

## Aturan untuk agent

- Jangan menimpa atau menghapus `go2rtc.yaml`. Edit hanya dengan izin pengguna, dan buat backup dulu.
- Jangan meminta, mencetak, atau menyimpan password akun Xiaomi. Token dan `V1:...` tidak boleh muncul di log maupun di-commit.
- Jangan membunyikan alarm atau sirene tanpa izin.
- Kalau sebuah fase gagal dua kali, berhenti dan laporkan error lengkapnya ke pengguna. Jangan mengganti arsitektur sendiri.
