# TACT.id API (`be-vue`)

Backend untuk fansite **TACT.id** — Express 5 + Prisma 7 + PostgreSQL.
Semua tabel berada di Postgres schema **`fansite`** (terisolasi dari `public`).

## Stack

- **Bun** sebagai runtime & package manager
- **Express 5** (async handler native)
- **Prisma 7** dengan driver adapter `@prisma/adapter-pg`
- **PostgreSQL**
- TypeScript (`tsc --noEmit` untuk type-check)

## Struktur

```
prisma/
├── schema.prisma          # model database (schema "fansite")
├── migrations/            # migration SQL
├── data/content.json      # snapshot konten dari frontend
├── lib/parse.ts           # parser tanggal Indonesia
└── seed.ts                # seed idempoten dari snapshot
scripts/
└── snapshot-content.ts    # ambil konten dari ../fanbase-project/src/data
src/
├── index.ts               # bootstrap server + graceful shutdown
├── app.ts                 # express app (cors, logger, error handling)
├── env.ts                 # pembacaan env
├── prisma.ts              # PrismaClient singleton (adapter pg)
├── lib/
│   ├── http.ts            # ApiError, pagination, validator
│   ├── moderation.ts      # filter kata kasar (dari tabel banned_words)
│   └── rate-limit.ts      # rate limit in-memory
├── middleware/
│   ├── auth.ts            # Bearer ADMIN_TOKEN
│   └── error.ts           # error handler + mapper error Prisma
└── routes/
    ├── index.ts           # /api + /api/health
    ├── site.ts            # identitas, nav, sosial, hashtag
    ├── profile.ts         # bio, biodata, funfact, journey, rekap, event
    ├── timeline.ts
    ├── news.ts
    ├── corner.ts          # game, video, buku, arsip
    ├── gallery.ts
    ├── bot.ts             # TrishaBot Q&A
    ├── wall.ts            # dinding pesan
    ├── games.ts           # leaderboard
    └── admin.ts           # moderasi & banned words
prisma7.config.ts          # config Prisma 7 (datasource, seed)
```

## Setup

```sh
bun install
cp .env.example .env      # sesuaikan DATABASE_URL & ADMIN_TOKEN
```

`?schema=fansite` pada `DATABASE_URL` wajib dipertahankan — semua tabel
diletakkan di schema `fansite`.

Buat database (contoh):

```sh
createdb tact
```

Lalu sinkronkan schema, generate client, dan seed:

```sh
bun run db:push         # buat schema "fansite" + tabel
bun run db:generate     # generate client ke @prisma/client
bun run db:seed         # isi konten dari prisma/data/content.json
bun run dev             # http://localhost:4000
```

> Project ini memakai `prisma db push` (tanpa folder migrations).
> Client di-generate ke `node_modules/@prisma/client`, jadi di kode cukup
> `import { PrismaClient } from '@prisma/client'`.

### Environment

| Variabel       | Wajib | Keterangan                                        |
| -------------- | ----- | ------------------------------------------------- |
| `DATABASE_URL` | ya    | `postgresql://user:pass@host:5432/tact?schema=fansite` |
| `PORT`         | tidak | default `4000`                                    |
| `NODE_ENV`     | tidak | `development` / `production`                      |
| `CORS_ORIGIN`  | tidak | daftar origin dipisah koma, `*` untuk semua       |
| `ADMIN_TOKEN`  | ya (production) | token endpoint `/api/admin/*`           |
| `IP_HASH_SALT` | tidak | salt hash IP pesan dinding                        |

## Perintah

```sh
bun run dev               # server + watch
bun run start             # server tanpa watch
bun run typecheck         # tsc --noEmit
bun run db:push           # sinkronkan schema ke database (prisma db push)
bun run db:generate       # prisma generate (ke @prisma/client)
bun run db:seed           # seed dari snapshot
bun run db:studio         # Prisma Studio
bun run content:snapshot  # ambil ulang konten dari frontend Vue
bun run rekap:snapshot    # ekstrak ulang rekap dari PDF (butuh pdftotext)
```

## Endpoint

Base URL: `/api`

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/health` | status server + koneksi DB |
| GET | `/site` | settings, nav, socials, hashtags, footerHashtags |
| GET | `/profile` | bio, biodata, funfacts, journey, rekap (stats + setlists), events |
| GET | `/profile/setlists` | daftar setlist + detail |
| GET | `/events?upcoming=1` | daftar event (opsional hanya yang akan datang) |
| GET | `/timeline` | 18 event timeline |
| GET | `/news?page=&limit=&tag=&q=` | berita terbit (paginasi + filter) |
| GET | `/news/tags` | tag berita |
| GET | `/news/:slug` | detail + paragraf + 3 berita terkait (menambah `views`) |
| GET | `/corner` | games, videos, books, archives |
| GET | `/rekap` | kategori rekap (Show, Live, Off Air, Konser) + jumlah |
| GET | `/rekap/:key` | meta kategori + daftar section (tanpa baris data) |
| GET | `/rekap/:key?section=&page=&limit=` | baris satu section, terpaginasi (default 25) |
| GET | `/schedule/years` | tahun yang punya data + jumlah |
| GET | `/schedule?year=&month=&category=` | kegiatan pada satu bulan (semua kategori) |
| GET | `/gallery` | kategori + foto (total 87) |
| GET | `/gallery/:key` | satu kategori galeri |
| GET | `/bot` | seluruh jawaban TrishaBot |
| POST | `/bot/ask` | `{ message }` → jawaban terbaik |
| GET | `/wall?q=&page=` | pesan dinding yang sudah approved |
| POST | `/wall` | `{ name, message }` → masuk antrean moderasi |
| GET | `/wall/:id` | satu pesan approved |
| GET | `/games` | daftar game |
| GET | `/games/:slug/scores?limit=` | leaderboard |
| POST | `/games/:slug/scores` | `{ playerName, score }` |
| GET | `/admin/wall?status=` | 🔒 antrean moderasi |
| PATCH | `/admin/wall/:id` | 🔒 `{ status: pending\|approved\|rejected }` |
| DELETE | `/admin/wall/:id` | 🔒 hapus pesan |
| GET | `/admin/banned-words` | 🔒 daftar kata terlarang |
| POST | `/admin/banned-words` | 🔒 `{ word }` |
| DELETE | `/admin/banned-words/:id` | 🔒 hapus kata |
| GET | `/admin/stats` | 🔒 ringkasan jumlah data |

🔒 = butuh header `Authorization: Bearer <ADMIN_TOKEN>`.

Contoh:

```sh
curl localhost:4000/api/news?limit=3
curl -X POST localhost:4000/api/wall \
  -H 'content-type: application/json' \
  -d '{"name":"Trishalover","message":"Semangat terus Trisha!"}'
curl -H "Authorization: Bearer $ADMIN_TOKEN" \
  "localhost:4000/api/admin/wall?status=pending"
```

## Alur konten → database

1. Konten tetap nyaman diedit di `fanbase-project/src/data/*.ts`.
2. `bun run content:snapshot` menulis `prisma/data/content.json`
   (termasuk daftar kata terlarang yang diambil dari `MessageWall.vue`).
3. `bun run db:seed` mengosongkan tabel konten lalu mengisi ulang dari snapshot
   (idempoten, aman dijalankan berkali-kali).

### Rekap Trishaland (Show / Live / Off Air / Konser)

Rekap penampilan sebelumnya berupa PDF di `fanbase-project/public/pdf/`. Agar bisa
ditampilkan sebagai data di view (tanpa menyematkan dokumen), isinya diekstrak:

1. `python3 scripts/snapshot-rekap.py` membaca PDF dan menulis
   `prisma/data/rekap.json` (252 penampilan, 102 lagu, 6 member).
2. `bun run db:seed` mengisi tabel `rekap_categories`, `performances`, `songs`,
   `performance_songs`, `members`, `performance_members`.
3. `GET /api/rekap` dan `GET /api/rekap/:key` menyajikan data; frontend
   merendernya lewat komponen `RekapArchive.vue`.

Model `Performances` terelasi ke `Setlist` (setlist yang dipentaskan), `Song`
(lewat `performance_songs`, dengan `role`: main/unit/bonus), dan `Member`
(lewat `performance_members`, untuk kolom "With").

Data dinamis (dinding pesan, leaderboard, kata terlarang) dikelola lewat API
dan **tidak** tertimpa proses seed karena seed hanya dipakai saat development.

## Catatan

- Prisma 7 memakai **driver adapter** (`@prisma/adapter-pg`) — jangan membuat
  `PrismaClient` tanpa adapter.
- Config Prisma membaca `DATABASE_URL` dari `prisma7.config.ts`; file `.env`
  dimuat lewat `dotenv`.
- Schema `fansite` dibuat otomatis oleh `prisma db push` (`schemas = ["fansite"]`
  + `@@schema("fansite")` di setiap model).
- Rate limit masih in-memory; kalau dijalankan multi-instance, pindahkan ke Redis.
- Endpoint baca bersifat publik. Endpoint tulis konten belum ada — untuk
  sementara edit lewat `db:studio` atau tambahkan route admin sesuai kebutuhan.
