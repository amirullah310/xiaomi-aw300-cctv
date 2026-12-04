"""Pembaca RTSP yang selalu menyimpan frame terbaru (dipakai detect.py dan server.py)."""
import threading
import time

import cv2


class LatestFrame:
    """Baca RTSP di thread terpisah dan simpan hanya frame terbaru, supaya tidak ada lag menumpuk."""

    def __init__(self, url):
        self.url = url
        self.frame = None
        self.frame_id = 0
        self.last_frame_at = 0.0
        self.fps = 0.0
        self._fps_count = 0
        self._fps_since = time.time()
        self.lock = threading.Lock()
        self.running = True
        self._reopen = False
        threading.Thread(target=self._loop, daemon=True).start()

    def set_url(self, url):
        """Ganti sumber (mis. lensa lain). Frame lama dibuang supaya tidak tampil sebagai sumber baru."""
        with self.lock:
            self.url = url
            self.frame = None
            self.last_frame_at = 0.0
        self.fps = 0.0
        self._reopen = True

    def _open(self):
        self._reopen = False
        while self.running:
            cap = cv2.VideoCapture(self.url, cv2.CAP_FFMPEG)
            if cap.isOpened():
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                return cap
            cap.release()
            print("Menunggu stream... cek http://localhost:1984")
            time.sleep(2)
        return None

    def _loop(self):
        cap = self._open()
        fails = 0
        while self.running and cap is not None:
            if self._reopen:
                cap.release()
                cap = self._open()
                fails = 0
                continue
            ok, frame = cap.read()
            if self._reopen:
                continue  # frame ini masih dari sumber lama
            if not ok:
                fails += 1
                if fails > 20:
                    cap.release()
                    cap = self._open()
                    fails = 0
                continue
            fails = 0
            now = time.time()
            with self.lock:
                self.frame = frame
                self.frame_id += 1
                self.last_frame_at = now
            self._fps_count += 1
            if now - self._fps_since >= 2:
                self.fps = self._fps_count / (now - self._fps_since)
                self._fps_count, self._fps_since = 0, now
        if cap is not None:
            cap.release()

    def get(self):
        with self.lock:
            return None if self.frame is None else self.frame.copy()

    def get_with_id(self):
        with self.lock:
            if self.frame is None:
                return None, 0
            return self.frame.copy(), self.frame_id

    @property
    def online(self):
        return time.time() - self.last_frame_at < 5

    def stop(self):
        self.running = False
