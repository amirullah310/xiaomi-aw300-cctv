# Menjalankan di jaringan lokal (router tanpa internet)

Catatan untuk setup di lab: satu router Wi-Fi (mis. TP-Link `dosen-208`) tanpa internet,
kamera + laptop semua di router itu.

## Temuan: router tanpa internet SAMA SEKALI tidak cukup

Kamera Xiaomi (AW300, CW100 Dual) memakai protokol terenkripsi Xiaomi (`miss`/`cs2`).
**Setiap kali go2rtc mulai streaming, go2rtc mengambil kunci enkripsi dari server cloud Xiaomi
lewat HTTPS.** Tanpa internet, pengambilan kunci gagal dan tidak ada video.

Ini dibuktikan di laptop ini (go2rtc 1.10.0):

| Kondisi | Hasil `frame.jpeg` |
|---|---|
| Normal (ada internet) | HTTP 200, ribuan byte (video) |
| Akses cloud go2rtc diblokir (proxy HTTPS mati) | HTTP 200, **0 byte** (tidak ada video) |

Server cloud yang dihubungi go2rtc saat mulai streaming: `161.117.94.168:443` dan
`47.236.97.165:443` (Alibaba Cloud Singapura, milik Xiaomi).

Jadi **mengganti/jebol firmware kamera tidak menyelesaikan ini** — kunci ada di sisi protokol,
diambil oleh go2rtc di laptop, bukan oleh kamera. (Firmware custom seperti thingino/OpenMiko
akan memberi RTSP lokal tanpa cloud, tapi belum mendukung model 2025 ini dan berisiko brick;
untuk aset kampus tidak disarankan.)

## Solusi: router lokal untuk video, internet kecil hanya di laptop

Yang butuh internet cuma **laptop**, untuk pengambilan kunci yang datanya kecil. **Video tetap
mengalir lokal** lewat router dan tidak memakai kuota.

```
Kamera ──Wi-Fi──┐
                ├── Router dosen-208 (TANPA internet) ──Wi-Fi── Laptop ──┐
                                                                         ├── go2rtc
HP (USB tethering / hotspot) ──internet kecil── Laptop ──────────────────┘   (ambil kunci)
```

### Langkah di lab

1. **Pasangkan kamera ke Wi-Fi `dosen-208`.**
   Pairing tetap butuh internet sekali. Lakukan di tempat yang ada internet (mis. hotspot HP),
   atau beri router internet sementara saat pairing saja. Setelah terpasang, kamera diingat
   oleh akun Xiaomi.
2. **Laptop sambung ke `dosen-208`** (untuk jalur video ke kamera).
3. **Beri laptop internet kecil** lewat salah satu:
   - **USB tethering HP** (colok kabel HP ke laptop, aktifkan USB tethering), atau
   - **USB Wi-Fi dongle** yang disambung ke hotspot HP.
   Laptop sekarang punya dua koneksi: `dosen-208` (video) + HP (kunci).
4. **Jalankan** `start_dashboard.bat` seperti biasa.
5. Perbarui IP kamera di `go2rtc.yaml` dan `cameras.json` kalau berubah
   (cek lewat `http://127.0.0.1:1984/api/xiaomi?id=<uid>&region=sg`).

### Kalau benar-benar harus 100% tanpa internet

Satu-satunya cara agar tidak perlu cloud sama sekali adalah firmware lokal (RTSP/ONVIF native),
dan itu tidak tersedia untuk AW300 / CW100 Dual saat ini. Alternatif: pakai kamera yang memang
mendukung RTSP/ONVIF bawaan (mis. Tapo, Reolink, atau Xiaomi yang sudah di-flash firmware lokal).

## Cara mengetes sendiri (tanpa admin)

Jalankan go2rtc dengan proxy HTTPS mati untuk meniru kondisi tanpa internet, lalu cek apakah
masih ada video:

```powershell
$env:HTTPS_PROXY = "http://127.0.0.1:1"; $env:HTTP_PROXY = "http://127.0.0.1:1"
# jalankan go2rtc.exe, lalu:
Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:1984/api/frame.jpeg?src=cw100_l"
# bytes 0 = butuh internet; ribuan byte = jalan dari cache
```
