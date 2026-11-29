import cv2

cap = cv2.VideoCapture("rtsp://127.0.0.1:8554/aw300_live", cv2.CAP_FFMPEG)
ok, frame = cap.read()
print("opened:", cap.isOpened(), "frame:", ok, None if not ok else frame.shape)
if ok:
    cv2.imwrite("snapshot.jpg", frame)
cap.release()
