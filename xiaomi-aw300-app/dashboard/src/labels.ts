/** Nama Indonesia untuk kelas COCO yang paling sering muncul. Kelas lain tampil apa adanya. */
const ID: Record<string, string> = {
  person: 'Orang',
  bicycle: 'Sepeda',
  car: 'Mobil',
  motorcycle: 'Motor',
  bus: 'Bus',
  truck: 'Truk',
  cat: 'Kucing',
  dog: 'Anjing',
  bird: 'Burung',
  backpack: 'Tas ransel',
  handbag: 'Tas tangan',
  bottle: 'Botol',
  cup: 'Gelas',
  chair: 'Kursi',
  laptop: 'Laptop',
  'cell phone': 'HP',
  keyboard: 'Keyboard',
  mouse: 'Mouse',
  tv: 'TV',
  book: 'Buku',
  umbrella: 'Payung',
}

export const label = (cls: string) => ID[cls] ?? cls

/** Kelas yang ditawarkan sebagai pilihan cepat di pengaturan YOLO. */
export const QUICK_CLASSES = ['person', 'car', 'motorcycle', 'bicycle', 'truck', 'dog', 'cat', 'backpack']
