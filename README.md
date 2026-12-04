# xiaomi-aw300-cctv

Dashboard CCTV lokal untuk kamera Xiaomi (diuji pada **Xiaomi Outdoor Camera AW300**): live stream lewat go2rtc, kontrol kamera lewat MIoT, dan deteksi objek dengan YOLO11.

## Fitur

- **Live stream** dari kamera Xiaomi via [go2rtc](https://github.com/AlexxIT/go2rtc) (RTSP lokal), disajikan sebagai MJPEG
- **Deteksi objek YOLO11** (GPU kalau tersedia), satu model dipakai bergantian oleh semua kamera
- **Kontrol kamera** (properti, alarm) lewat MIoT dengan [python-miio](https://github.com/rytilahti/python-miio)
- **Galeri snapshot** otomatis saat objek tertentu terdeteksi (default: `person`)
- **Riwayat deteksi** per menit
- **Dashboard web** React + Vite + Tailwind di `http://localhost:8765`
- Mendukung **banyak kamera** lewat `cameras.json`

## Arsitektur

```
Kamera Xiaomi ──(cloud/P2P)──> go2rtc ──RTSP lokal──> server.py (OpenCV + YOLO) ──> Dashboard React
       ▲                                                   │
       └──────────────── MIoT (python-miio, token) ────────┘
```

- **Video**: go2rtc memakai login akun Xiaomi (disimpan di `go2rtc.yaml`), bukan token MIoT.
- **Kontrol**: python-miio memakai token MIoT 32 hex per kamera.

## Struktur

```
AW300_SETUP.md               panduan setup lengkap per fase
xiaomi-aw300-app/
├── server.py                backend FastAPI (stream, YOLO, kontrol, galeri)
├── dashboard/               frontend React + TypeScript (Vite)
├── detect.py                deteksi YOLO standalone (jendela OpenCV)
├── app.py                   kontrol kamera via MIoT (CLI)
├── stream_reader.py         pembaca stream RTSP
├── update_tokens.py         perbarui IP + token di cameras.json
├── test_rtsp.py             tes cepat koneksi RTSP
├── start_dashboard.bat      jalankan go2rtc + server + buka browser
├── cameras.example.json     contoh daftar kamera
└── go2rtc.example.yaml      contoh konfigurasi go2rtc
```

## Instalasi (Windows)

Kebutuhan: Python 3.12, Node.js, (opsional) GPU NVIDIA.

```bash
cd xiaomi-aw300-app
python -m venv .venv
.venv\Scripts\activate

pip install -r requirements.txt
pip install --no-deps python-miio        # netifaces diganti netifaces-plus
pip install fastapi uvicorn

# PyTorch GPU (sesuaikan versi CUDA), lalu ultralytics
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
pip install ultralytics
```

Build dashboard:

```bash
cd dashboard
npm install
npm run build
```

Unduh `go2rtc.exe` **v1.10.0 atau lebih baru** dari [rilis go2rtc](https://github.com/AlexxIT/go2rtc/releases) (versi lama tidak bisa menjalankan dua lensa kamera dual bersamaan) dan letakkan di `xiaomi-aw300-app/`. Model `yolo11n.pt` diunduh otomatis saat pertama dipakai.

## Konfigurasi

1. **go2rtc**: salin `go2rtc.example.yaml` menjadi `go2rtc.yaml`, jalankan `go2rtc.exe`, lalu login akun Xiaomi lewat web UI go2rtc (`http://localhost:1984`).
   > AW300 hanya stabil dengan `subtype=1`. Kualitas lain sering timeout.
   > Kamera dua lensa (CW100 Dual): buat dua stream, lensa kedua pakai `channel=2`, lalu daftarkan sebagai dua kamera di `cameras.json`. Kalau go2rtc hanya melayani satu sesi, pakai `"lenses"` di satu kamera supaya dashboard menampilkan tombol ganti lensa.
2. **Token MIoT**: ambil dengan [Xiaomi-cloud-tokens-extractor](https://github.com/PiotrMachowski/Xiaomi-cloud-tokens-extractor), lalu:
   ```bash
   .venv\Scripts\python.exe update_tokens.py tokens.json
   ```
3. **Kamera**: salin `cameras.example.json` menjadi `cameras.json` dan sesuaikan isinya (atau biarkan dibuat otomatis dari `.env` berisi `CAMERA_IP` dan `CAMERA_TOKEN`).

> Token AW300 berubah setiap kamera reboot. Kalau kontrol MIoT timeout tetapi kamera masih merespons `hello`, ambil ulang token.

## Menjalankan

```bash
xiaomi-aw300-app\start_dashboard.bat
```

Lalu buka `http://localhost:8765`.

## Mode lab: banyak perangkat menonton lewat Wi-Fi

Satu laptop jadi **server** (pegang akun Xiaomi + go2rtc + YOLO). Peserta lain **tidak perlu akun,
tidak perlu aplikasi** — cukup satu Wi-Fi dengan laptop, lalu buka dashboard di browser.

1. Jalankan server seperti biasa. Server otomatis terbuka ke jaringan (`DASHBOARD_HOST=0.0.0.0`).
   Agar hanya bisa diakses dari laptop ini, set `DASHBOARD_HOST=127.0.0.1`.
2. Klik **Bagikan** di kanan atas dashboard → muncul **QR code + alamat** (mis.
   `http://10.113.19.149:8765`). Peserta pindai QR / ketik alamat itu di browser mereka.
3. Semua penonton berbagi satu stream dari kamera (encoding satu kali), jadi banyak perangkat aman.

Catatan: fitur **Bicara** (mikrofon) hanya aktif dari `http://localhost` atau HTTPS, jadi tidak jalan
dari perangkat lain lewat IP. Menonton dan mendengar tetap bisa.

### Upload model YOLO (hasil training)

Di panel **Deteksi YOLO → Model YOLO**, klik **Unggah .pt** untuk menambah model hasil training,
lalu pilih model mana yang dipakai semua kamera. Model tersimpan di `xiaomi-aw300-app/models/`.

> Peringatan: file `.pt` menjalankan kode saat dimuat, dan di mode lab siapa pun di Wi-Fi bisa
> mengunggah. Hanya jalankan di jaringan tepercaya, dan hanya terima model dari sumber yang dipercaya.

## Mode node: tiap perangkat jalankan model sendiri

Kalau tiap peserta mau menjalankan model YOLO **sendiri** pada stream kamera yang sama (mis.
Laptop-A pakai model "rokok", Laptop-C pakai model "kendaraan"), jalankan laptop peserta sebagai
**node**. Node menarik stream kamera dari laptop **sumber** (lewat RTSP `:8554`), lalu mengolah
YOLO-nya di perangkat masing-masing — model satu perangkat **tidak** memengaruhi yang lain, dan
tampilan dosen (sumber) tetap seperti biasa. Node **tidak** butuh akun Xiaomi maupun `go2rtc`.

1. Laptop **sumber** jalan seperti biasa (`start_dashboard.bat`).
2. Di laptop **peserta**, jalankan:
   ```bash
   xiaomi-aw300-app\start_node.bat http://IP-SUMBER:8765  Laptop-A
   ```
   Alamat sumber = alamat yang muncul di tombol **Bagikan** pada laptop sumber. Argumen kedua
   (nama perangkat) opsional; default pakai nama komputer. Dashboard node terbuka di
   `http://localhost:8766`.
3. Di dashboard node, buka **Deteksi YOLO → Model YOLO**, unggah/pilih model perangkat itu.
4. Dosen (di laptop sumber) klik **Perangkat** di kanan atas untuk melihat daftar peserta yang
   ikut, model yang mereka pakai, dan membuka monitor tiap peserta lewat tautannya.

> Beberapa node bisa jalan di satu Wi-Fi sekaligus; masing-masing pilih port lokal berbeda lewat
> `DASHBOARD_PORT` kalau di satu laptop dijalankan lebih dari satu.

## Mode link: model sendiri tanpa install (`/m`)

Kalau peserta **tidak mau install apa pun** (cukup buka link, bahkan dari HP) tapi tetap ingin
**model sendiri**, pakai halaman `/m`. Modelnya berjalan di GPU **laptop sumber**, bukan di
perangkat peserta. Peserta yang memilih model sama berbagi satu proses, jadi beban GPU tergantung
jumlah model **berbeda**, bukan jumlah penonton.

1. Dosen jalankan laptop sumber seperti biasa.
2. Peserta buka `http://IP-SUMBER:8765/m` → pilih kamera, **unggah/pilih model**, tekan **Tampilkan**.
   Stream yang muncul sudah diolah dengan model peserta itu; peserta lain & dosen tak terpengaruh.
3. Bisa dibagikan sebagai tautan langsung: `http://IP-SUMBER:8765/m?cam=aw300&model=rokok.pt`.

> **Batas kapasitas (penting).** Semua model menumpuk di satu GPU laptop sumber, jadi jumlah model
> **berbeda** yang berjalan bersamaan dibatasi `MAX_VIEW_MODELS` (default `3`; GTX 1650 realistis
> 2–3). Model ke-N+1 ditolak dengan pesan jelas, bukan membuat laptop ngelag. Runner yang tak
> ditonton >60 dtk otomatis dihentikan supaya GPU bebas. Untuk kelas besar (10+ model berbeda),
> pakai **mode node** di atas (tiap laptop GPU sendiri).

## Mode browser: model sendiri, host ringan, tanpa install (`/w`)

Gabungan dari semuanya: peserta **cukup buka link** (HP pun bisa), **ambil stream saja** dari host,
tapi **YOLO berjalan di perangkat peserta sendiri — di dalam browser** (lewat onnxruntime-web,
WebAssembly). Host **tidak** ikut menghitung YOLO, jadi tetap ringan berapa pun jumlah peserta.

1. Dosen jalankan laptop sumber seperti biasa.
2. Peserta buka `http://IP-SUMBER:8765/w` → pilih kamera, **unggah/pilih model**, tekan **Mulai deteksi**.
   - Pertama kali sebuah model dipilih, host mengonversinya ke **ONNX** sekali (beberapa detik),
     lalu model diunduh ke browser peserta dan dijalankan di sana.
   - Deep link: `http://IP-SUMBER:8765/w?cam=aw300&model=rokok.pt`.
3. Host hanya mengirim frame **mentah** (`/api/raw/...`), tidak ada anotasi/YOLO dari host.

> **Kecepatan (jujur).** Inferensi di browser pakai WASM, jadi **lebih lambat** dari YOLO biasa.
> Ada pilihan **Kecepatan** (ukuran input): **Cepat 320 / Sedang 416 / Tinggi 512 / Akurat 640** —
> makin kecil makin cepat (akurasi objek kecil turun). Patokan kasar (CPU lambat): 320 ≈ 3.5× lebih
> cepat dari 640. Aset onnxruntime-web disertakan di `webyolo/ort/` supaya jalan **tanpa internet**.
>
> Mau jauh lebih cepat? **WebGPU** bisa, tapi hanya aktif di *secure context* (HTTPS/localhost),
> sedangkan siswa akses lewat `http://IP` — jadi WebGPU perlu HTTPS dulu (belum diaktifkan).

Perbandingan:

| | Mode lab (nonton) | Mode link `/m` | **Mode browser `/w`** | Mode node |
|---|---|---|---|---|
| Install di perangkat peserta | tidak | tidak | **tidak (cukup browser)** | ya (Python+torch) |
| Model sendiri per peserta | tidak (ikut dosen) | ya | **ya** | ya |
| YOLO berjalan di | laptop sumber | laptop sumber | **browser peserta** | laptop peserta |
| Beban host | ringan | berat (per model) | **ringan** | ringan |
| Kecepatan | cepat | cepat (GPU host) | **sedang–lambat (HP lemot)** | cepat |
| Cocok untuk | banyak penonton | kelompok kecil | **banyak peserta, fps rendah** | kelas besar, fps tinggi |

## Keamanan

File berikut berisi kredensial dan **tidak di-commit** (sudah ada di `.gitignore`): `.env`, `cameras.json`, `tokens.json`, `go2rtc.yaml`. Jangan bagikan token MIoT atau string `V1:...` milik go2rtc.

Model yang diunggah (`models/*.pt`) juga tidak di-commit.
