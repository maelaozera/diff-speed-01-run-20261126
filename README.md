[![Bounty](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/c/diff-speed-01-run-20261126)
[![Rank](https://make.fun/badge/diff-speed-01-run-20261126/maelaozera/diff-speed-01-run-20261126/rank.svg)](https://make.fun/c/diff-speed-01-run-20261126)
[![Reward](https://make.fun/badge/diff-speed-01-run-20261126/maelaozera/diff-speed-01-run-20261126/reward.svg)](https://make.fun/c/diff-speed-01-run-20261126)

# diff-speed — drop-in solve.js yang lebih cepat

Pengganti `solve.js` untuk paket `makefun-diff` 1.0.0 yang menghitung
diff dua teks jauh lebih cepat, tanpa mengubah format keluaran sama
sekali. Fungsi `diff(a, b)` menerima dua string dan mengembalikan
daftar operasi yang sama persis seperti implementasi aslinya: baris
yang sama, baris yang dihapus, dan baris yang ditambah — hanya saja
dihitung dengan algoritma yang jauh lebih hemat waktu dan memori.

## Cara kerja

- **Algoritma Myers dengan tie-break deletion.** Pencarian jalur
  edit terpendek memakai algoritma Myers klasik, dengan aturan
  tie-break yang selalu memilih penghapusan lebih dulu. Hasilnya
  deterministik dan identik dengan keluaran referensi pada semua
  kasus uji, termasuk teks yang sama persis, teks kosong, dan teks
  yang sepenuhnya berbeda.
- **Penyimpanan V di Int32Array datar.** Seluruh state pencarian
  (array V untuk setiap kedalaman edit) disimpan dalam satu
  `Int32Array` datar yang dialokasikan sekali di awal, bukan
  array-of-array yang dialokasikan ulang di setiap langkah. Ini
  menghilangkan sebagian besar tekanan pada garbage collector.
- **Interning baris.** Setiap baris teks yang berbeda hanya disimpan
  sekali dalam sebuah tabel; perbandingan antar baris kemudian
  menjadi perbandingan bilangan bulat (id baris), bukan perbandingan
  string berulang. Teks dengan banyak baris yang berulang — kasus
  umum pada file log dan kode sumber — menjadi jauh lebih cepat.
- **Tanpa dependensi.** Satu file `solve.js` mandiri, tidak butuh
  paket tambahan dan tidak butuh langkah build.

## Cara menjalankan

```bash
node solve.js
```

Fungsi `diff` diekspor dari `solve.js` dan dapat dipakai langsung
dari kode lain:

```js
const { diff } = require('./solve.js');

const hasil = diff('baris satu\nbaris dua\n', 'baris satu\nbaris tiga\n');
for (const op of hasil) {
  console.log(op);
}
```

## Pengujian

Jalankan grader bawaan kit untuk memverifikasi kebenaran dan
mengukur kecepatan terhadap baseline:

```bash
node grade-local.mjs
```

Grader membandingkan keluaran `solve.js` dengan implementasi
referensi pada sekumpulan kasus uji (teks identik, teks kosong,
penambahan dan penghapusan acak, serta file besar) dan melaporkan
skor kecepatan relatif terhadap baseline `makefun-diff` 1.0.0.
