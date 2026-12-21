# VidooCash Backend

Backend aplikasi VidooCash pada Cloudflare Workers.

## Integrasi video OK.ru

Integrasi upload memakai API resmi OK.ru: `video.getUploadUrl`, HTTP multipart upload, lalu `video.update`. Dokumentasi: https://apiok.ru/en/dev/examples/video_upload

### Persiapan akun OK.ru

1. Buat aplikasi di portal developer OK.ru dan aktifkan platform yang sesuai.
2. Ambil Application ID, Application Key, dan Application Secret Key dari pengaturan aplikasi.
3. Buat/generate API access token dari pengaturan aplikasi.
4. Minta izin `VIDEO_CONTENT` dan `VALUABLE_ACCESS` untuk aplikasi melalui dukungan OK.ru. Jangan menganggap izin sudah aktif sebelum OK.ru menyetujuinya.
5. Jika upload diarahkan ke grup, pastikan akun/token memiliki hak yang diperlukan dan isi `OK_GROUP_ID`. Jika tidak, kosongkan agar video menjadi milik akun pengguna yang terautentikasi.

### Konfigurasi Cloudflare Worker

Simpan semua kredensial sebagai Worker secrets, jangan masukkan ke GitHub, HTML, atau chat:

```sh
npx wrangler secret put OK_API_ACCESS_TOKEN
npx wrangler secret put OK_APPLICATION_KEY
npx wrangler secret put OK_APPLICATION_SECRET_KEY
```

Opsional, untuk upload ke grup:

```sh
npx wrangler secret put OK_GROUP_ID
```

Nama binding yang dibaca Worker:
- `OK_API_ACCESS_TOKEN`
- `OK_APPLICATION_KEY`
- `OK_APPLICATION_SECRET_KEY`
- `OK_GROUP_ID` (opsional)

Token harus berasal dari aplikasi OK.ru yang sama dengan kedua key. Rotasi token memerlukan pembaruan secret Worker.

### Batasan yang belum boleh dianggap selesai

- Upload dan publish OK.ru belum diuji dengan kredensial/izin akun Admin yang sebenarnya.
- OK.ru menyediakan embedded player resmi. Dokumentasi embed yang tersedia belum membuktikan adanya API publik untuk seek/start/end segment atau event playback/ad yang dibutuhkan VidooCash.
- Karena itu video OK.ru belum otomatis dimasukkan ke katalog VidooCash dan belum boleh dipakai sebagai dasar klaim misi menonton sampai kontrol episode dan event pemutaran dapat diverifikasi.
- Jangan mengganti URL video dengan URL iframe lalu memutarnya melalui elemen HTML `<video>`; iframe bukan sumber media HTMLVideoElement.
- Jangan menggunakan scraping, DOM lintas-origin, ekstraksi stream, atau teknik bypass iklan.

Neon/database tidak dimodifikasi oleh langkah integrasi ini. Deployment Worker juga tidak dilakukan.
