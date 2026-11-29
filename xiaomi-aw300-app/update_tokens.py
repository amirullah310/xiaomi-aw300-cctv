"""
Perbarui IP + token semua kamera di cameras.json dari hasil Xiaomi-cloud-tokens-extractor.

Pakai:
  python token_extractor.py --server sg --output tokens.json     (pengguna login sendiri)
  .venv\\Scripts\\python.exe update_tokens.py tokens.json

Kamera dicocokkan lewat 'did' (ID perangkat). Kamera di akun yang belum ada di cameras.json
ditampilkan sebagai saran, tidak ditambahkan otomatis (butuh nama stream go2rtc).
Token tidak pernah dicetak; hanya 4 karakter terakhir.
"""
import json
import sys
from pathlib import Path

CAMERAS_FILE = Path(__file__).resolve().parent / "cameras.json"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    found = {}
    for srv in json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")):
        for home in srv.get("homes", []):
            for d in home.get("devices", []):
                if ".camera." in d.get("model", "") or ".cateye." in d.get("model", ""):
                    found[str(d["did"])] = d

    cams = json.loads(CAMERAS_FILE.read_text(encoding="utf-8"))
    env_file = CAMERAS_FILE.parent / ".env"
    env = dict(l.strip().split("=", 1) for l in env_file.read_text(encoding="utf-8").splitlines()
               if "=" in l) if env_file.exists() else {}
    known = set()
    for c in cams:
        d = found.get(str(c.get("did", "")))
        if not d:
            print(f"- {c['id']}: tidak ditemukan di akun (did {c.get('did')!r})")
            continue
        known.add(str(c["did"]))
        old_tok, old_ip = c.get("token", ""), c.get("ip", "")
        c["token"], c["ip"], c["model"] = d.get("token", ""), d.get("localip", old_ip), d["model"]
        changes = []
        if c["token"] != old_tok:
            changes.append(f"token ...{old_tok[-4:]} -> ...{c['token'][-4:]}")
        if c["ip"] != old_ip:
            changes.append(f"IP {old_ip} -> {c['ip']}")
        print(f"- {c['id']}: {', '.join(changes) if changes else 'tidak berubah'}")
        # .env lama (dipakai app.py) ikut diperbarui kalau menunjuk kamera ini
        if env.get("CAMERA_IP") in (old_ip, c["ip"]) and env.get("CAMERA_TOKEN") != c["token"]:
            env["CAMERA_IP"], env["CAMERA_TOKEN"] = c["ip"], c["token"]
            env_file.write_text("".join(f"{k}={v}\n" for k, v in env.items()), encoding="utf-8")
            print(f"  .env (app.py) ikut diperbarui")

    CAMERAS_FILE.write_text(json.dumps(cams, indent=2), encoding="utf-8")

    new = [d for did, d in found.items() if did not in known]
    if new:
        print("\nKamera di akun yang belum ada di cameras.json:")
        for d in new:
            print(f"  {d.get('name')}  model={d['model']}  did={d['did']}  ip={d.get('localip')}")
        print("Tambahkan stream-nya di go2rtc dulu, lalu tambahkan entri ke cameras.json "
              "(lihat cameras.example.json), lalu jalankan script ini lagi.")
    print("\nRestart server.py supaya token baru dipakai.")


if __name__ == "__main__":
    main()
