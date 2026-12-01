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
├── snapshot-content.ts    # ambil konten dari ../fanbase-project/src/data
└── seed-admin.ts          # buat/perbarui akun admin (login dashboard)
src/
├── index.ts               # bootstrap server + graceful shutdown
├── app.ts                 # express app (cors, logger, error handling)
├── env.ts                 # pembacaan env
├── prisma.ts              # PrismaClient singleton (adapter pg)
├── lib/
│   ├── http.ts            # ApiError, pagination, validator
│   ├── moderation.ts      # filter kata kasar (dari tabel banned_words)
│   ├── password.ts        # hash/verifikasi password (scrypt)
│   ├── rate-limit.ts      # rate limit in-memory
│   └── session.ts         # token sesi login (HMAC, tanpa tabel session)
├── middleware/
│   ├── auth.ts            # proteksi /api/admin/* (token sesi login)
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
    ├── auth.ts            # POST /admin/login + GET /admin/me
    ├── adminPerformance.ts # CRUD rekap pertunjukan
    ├── adminEvent.ts       # CRUD agenda event
    ├── adminEventCategory.ts # CRUD master kategori event
    └── admin.ts           # moderasi & banned words
prisma7.config.ts          # config Prisma 7 (datasource, seed)
Dockerfile                 # image multistage (Bun + Alpine)
docker-compose.yml         # deployment: service `api`
```

## Zona waktu

| Lapisan                | Nilai                                                |
| ---------------------- | ---------------------------------------------------- |
| Session timezone Postgres | `Asia/Jakarta` (GMT+7)                           |
| Isi kolom `timestamp`  | **UTC** (konvensi Prisma — `timestamp without time zone`) |
| Isi kolom `date`       | tanggal murni (tanpa jam, tanpa timezone)             |

Detail:

- Prisma selalu menulis **UTC** ke kolom `timestamp without time zone`
  (termasuk `@default(now())`), jadi angka mentahnya di tabel adalah UTC —
  terlepas dari session timezone Postgres.
- Konversi WIB → UTC terjadi di seed: `parseEventLine()` membuat ISO ber-offset
  `+07:00` (contoh "17 April 2026 • 16.30 WIB" → `09:30Z`), lalu Prisma
  menyimpannya sebagai `2026-04-17 09:30:00`.
- Kolom `date` (`performed_at`, `event_date`, `published_at`, `end_date`, …)
  adalah tanggal editorial murni dan tidak pernah digeser.
- Frontend memformat dua jenis berbeda:
  - kolom `date` → `formatDateOnly()` (pakai `getUTC*`, hari tidak bergeser)
  - kolom `timestamp` → `formatDateTimeWIB()` (dibaca sebagai WIB, sama dengan
    yang dilihat fans)
- Form admin Event memakai `datetime-local` **waktu WIB**; saat disimpan
  `wibInputToIso()` mengonversi ke UTC (`+07:00`).

> Kalau mau melihat nilai dalam bentuk WIB langsung di psql:
> `select starts_at + interval '7 hours' from fansite.events;`

## Relasi data

`Event` dan `TimelineEvent` awalnya berdiri sendiri (model tunggal tanpa relasi),
padahal isinya berpadanan dengan baris rekap `Performance`. Sekarang semuanya
terhubung:

```
RekapCategory (master kategori bersama)
  ├── performances Performance[]   scope = "rekap" → Show | Live | Off Air | Konser
  └── events       Event[]         scope = "event" → Video Call | Meet & Greet | 2-Shot

Performance (rekap pertunjukan)
  ├── setlist (Setlist)          + PerformanceSong (Song)
  ├── members (Member)           + PerformanceMember
  ├── category (RekapCategory)
  └── timelineEvents (TimelineEvent) ← momen utama perjalanan Trisha

Event
  ├── category    (RekapCategory)  ← wajib, scope "event"
  └── performance (Performance)     ← opsional, menunjuk baris rekap yang sama
```

- **Satu tabel master untuk dua keperluan.** Tabel `event_categories` dihapus;
  `Event.categoryId` sekarang menunjuk `RekapCategory`.
- Penanda `RekapCategory.scope`:
  - `rekap` → kategori rekap pertunjukan (dipakai di URL `/api/rekap/:key`)
  - `event` → kategori agenda event (Video Call, MNG, 2-Shot, …)
  Endpoint publik `/api/rekap` & `/api/rekap/:key` hanya memakai `scope = "rekap"`,
  jadi kategori event tidak pernah bocor ke halaman rekap.
- `RekapCategory.key` jadi **nullable**: kategori rekap tetap punya key (dipakai
  di URL), kategori event boleh tanpa key. Key tetap auto-generated dari label
  saat kategori event dibuat lewat dashboard.
- `Event.categoryId` **wajib** (`onDelete: Restrict`): kategori yang masih dipakai
  event tidak bisa dihapus (balasan `409`).
- `Event.performanceId` & `TimelineEvent.performanceId` (nullable, `onDelete: SetNull`)
- `bun run db:seed` otomatis menautkan timeline → performance:
  1. tanggal cocok dengan **tepat satu** performance → langsung ditautkan;
  2. tanggal cocok **beberapa** performance → dipilih yang judulnya paling mirip
     (mis. "Center Aitakatta" → setlist `Aitakatta`);
  3. masih ambigu → tidak ditautkan, bisa dirangkai manual dari dashboard admin.
- Master kategori event ikut di-seed dari label hero slides
  (`Video Call`, `Meet & Greet`, `2-Shot`) ke tabel `rekap_categories` dengan
  `scope = "event"`.

Endpoint publik `/api/timeline`, `/api/events`, `/api/profile`, dan
`/api/rekap/:key` sudah ikut menyertakan data relasinya.

## Dashboard admin: Performance & Event

| Menu         | Route                      | API                                |
| ------------ | -------------------------- | ---------------------------------- |
| Performance  | `/admin-dash/performance`  | `/api/admin/performance` (+ `/meta`) |
| Event        | `/admin-dash/event`        | `/api/admin/event` (+ `/meta`)       |
| Kategori Event | di dalam halaman Event  | `/api/admin/event-category`         |

Performance: filter kategori & section, pencarian, paginasi, CRUD (lagu &
member dipilih dari daftar, setlist dari referensi). Event: CRUD inline dengan
pemilih untuk menautkan ke satu baris performance + panel master kategori
event (tambah / ubah / hapus kategori).

## Deployment (Docker)

Server cukup pull lalu run — tidak perlu setup Node/Bun/Postgres di host.

```sh
git pull
cp .env.example .env      # isi DATABASE_URL, SESSION_SECRET, CORS_ORIGIN
docker compose up -d --build
docker compose logs -f api
```

- **Tidak ada service database.** Postgres diasumsikan sudah ada; isi
  `DATABASE_URL` di `.env` (dibaca otomatis oleh `env_file`).
- **Port internal saja.** `api` hanya `expose: 4000` (tidak publish ke host),
  jadi API hanya bisa diakses dari container lain pada network yang sama.
- **Network `tunnel` (external).** Sudah ada di server; container `tunnel`
  tinggal memanggil API dengan `http://api:4000`.
- **Schema database** tidak disentuh saat start. Kalau perlu sinkronkan
  manual: `docker compose exec api ./node_modules/.bin/prisma db push`.

Perintah harian:

```sh
docker compose ps                 # status
docker compose logs -f api        # log server
docker compose restart api        # restart setelah ubah env/kode
docker compose down               # stop (data tidak hilang, DB di luar)
docker compose up -d --build      # rebuild image setelah update kode
```

Multi-stage pada `Dockerfile`:

| Stage   | Isi                                                                       |
| ------- | ------------------------------------------------------------------------- |
| `build` | `bun install --ignore-scripts` + `prisma generate` (target musl/Alpine)    |
| `run`   | Image final: source + `node_modules` (termasuk Prisma Client hasil generate) |

> Prisma 7 memakai query compiler (wasm), jadi client yang di-generate tidak
> butuh engine native saat runtime.

## Setup

```sh
bun install
cp .env.example .env      # sesuaikan DATABASE_URL & SESSION_SECRET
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

### Setup database di server / Supabase

Urutannya (semua membaca `DATABASE_URL` dari `.env`):

```sh
bun install
bun run db:push                        # sinkronkan schema (idempoten)
bun run db:generate                    # generate Prisma Client
bun run db:seed                        # isi konten + 2 akun admin dummy
bun run wall:import                    # pesan dinding dari ../fanbase-project/dist-ssr/message.json
bun run db:seed:admin -- admin@tact.id '<password-kuat>' admin   # set password admin
```

Catatan:

- `bun run db:seed` **mengosongkan** tabel konten (berita, rekap, timeline,
  event, galeri, …) lalu mengisi ulang dari snapshot — **tidak** menghapus
  `wall_messages` dan `admins`.
- `bun run wall:import` **mengganti** seluruh isi tabel `wall_messages`.
- Pakai **Supabase (Supavisor transaction mode, port 5432)** sudah aman dengan
  driver adapter. Kalau mau menambahkan `?pgbouncer=true` pada `DATABASE_URL`,
  itu hanya mematikan cache prepared statement (tidak wajib).
- Timezone sesi Supabase = **UTC**. Data tetap aman karena Prisma menulis UTC
  ke kolom `timestamp without time zone` (lihat bagian "Zona waktu").
- Ganti password akun dummy sebelum dipakai di production.

> Project ini memakai `prisma db push` (tanpa folder migrations).
> Client di-generate ke `node_modules/@prisma/client`, jadi di kode cukup
> `import { PrismaClient } from '@prisma/client'`.

### Environment

| Variabel         | Wajib | Keterangan                                        |
| ---------------- | ----- | ------------------------------------------------- |
| `DATABASE_URL`   | ya    | `postgresql://user:pass@host:5432/tact?schema=fansite` |
| `PORT`           | tidak | default `4000`                                    |
| `NODE_ENV`       | tidak | `development` / `production`                      |
| `CORS_ORIGIN`    | tidak | daftar origin dipisah koma, `*` untuk semua       |
| `SESSION_SECRET` | ya (production) | kunci HMAC penandatangan token sesi login admin |
| `IP_HASH_SALT`   | tidak | salt hash IP pesan dinding                        |

## Login admin (akun, bukan token)

Login memakai **email + password** yang disimpan di tabel `admins` (schema
`fansite`). Password di-hash dengan **scrypt** (`src/lib/password.ts`).

Kelola akun lewat CLI:

```sh
bun run db:seed:admin -- list                          # daftar akun
bun run db:seed:admin -- create <email> <password> [admin|editor]
bun run db:seed:admin -- set-password <email> <password>  # update password
bun run db:seed:admin -- set-role <email> <admin|editor>
bun run db:seed:admin -- remove <email>
```

`bun run db:seed` (seed konten) sekaligus membuat 2 akun dummy. Kredensialnya
di-hardcode di `prisma/seed.ts` (bukan di `.env`):

| Email            | Password    | Role   |
| ---------------- | ----------- | ------ |
| `admin@tact.id`  | `tact12345` | admin  |
| `editor@tact.id` | `tact12345` | editor |

> Seed hanya **membuat** akun yang belum ada — password yang sudah diganti
> tidak ditimpa saat `db:seed` dijalankan ulang.

### Update password

Dua cara:

1. **Dari dashboard** — menu akun (ikon power di kanan atas) → **Ubah
   Password**. Butuh password lama + password baru (minimal 8 karakter).
   Endpoint: `POST /api/admin/password` `{ currentPassword, newPassword }`.
2. **Dari server** — `bun run db:seed:admin -- set-password <email> <password>`.

Alur login:

1. `POST /api/admin/login` dengan `{ email, password }` → server balas
   `{ token, expiresAt, user }`. Token sesi stateless (HMAC-SHA256, berlaku
   12 jam) — tidak perlu tabel session di database.
2. Frontend menyimpan sesi di `localStorage` (`tact.adminSession`) dan
   mengirim `Authorization: Bearer <token>` untuk semua request admin.
3. `GET /api/admin/me` dipakai untuk cek sesi masih valid.
4. `POST /api/admin/password` dipakai admin untuk mengganti passwordnya sendiri.

Tidak ada lagi token statis (`ADMIN_TOKEN`) sebagai cara akses — semua request
admin harus memakai token sesi hasil login di atas.

Endpoint login dibatasi 10 percobaan per 5 menit per IP.

## Perintah

```sh
bun run dev               # server + watch
bun run start             # server tanpa watch
bun run typecheck         # tsc --noEmit
bun run db:push           # sinkronkan schema ke database (prisma db push)
bun run db:generate       # prisma generate (ke @prisma/client)
bun run db:seed           # seed dari snapshot (+ akun admin dummy)
bun run db:seed:admin     # kelola akun admin (-- list|create|set-password|set-role|remove)
bun run db:studio         # Prisma Studio
bun run content:snapshot  # ambil ulang konten dari frontend Vue
bun run rekap:snapshot    # ekstrak ulang rekap dari PDF (butuh pdftotext)
bun run wall:import       # import pesan dinding dari JSON (mengganti isi tabel)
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
| POST | `/admin/login` | `{ email, password }` → token sesi (12 jam) |
| GET | `/admin/me` | 🔒 info admin dari token sesi |
| POST | `/admin/password` | 🔒 `{ currentPassword, newPassword }` → ganti password sendiri |
| GET | `/admin/wall?status=` | 🔒 antrean moderasi |
| PATCH | `/admin/wall/:id` | 🔒 `{ status: pending\|approved\|rejected }` |
| DELETE | `/admin/wall/:id` | 🔒 hapus pesan |
| GET | `/admin/banned-words` | 🔒 daftar kata terlarang |
| POST | `/admin/banned-words` | 🔒 `{ word }` |
| DELETE | `/admin/banned-words/:id` | 🔒 hapus kata |
| GET | `/admin/stats` | 🔒 ringkasan jumlah data |
| GET | `/admin/news?page=&limit=&status=&q=` | 🔒 daftar berita (admin) |
| GET | `/admin/news/:id` | 🔒 detail berita (admin) |
| POST | `/admin/news` | 🔒 buat berita |
| PATCH | `/admin/news/:id` | 🔒 ubah berita |
| DELETE | `/admin/news/:id` | 🔒 hapus berita |
| GET | `/admin/news/tags` | 🔒 daftar tag |
| POST | `/admin/news/tags` | 🔒 buat tag `{ label }` |
| GET | `/admin/performance?page=&limit=&category=&section=&q=` | 🔒 daftar performance |
| GET | `/admin/performance/meta` | 🔒 kategori, setlist, lagu, member, section |
| GET | `/admin/performance/:id` | 🔒 detail performance |
| POST | `/admin/performance` | 🔒 buat performance (+ lagu, member) |
| PATCH | `/admin/performance/:id` | 🔒 ubah performance |
| DELETE | `/admin/performance/:id` | 🔒 hapus performance |
| GET | `/admin/event?page=&limit=&kind=&q=` | 🔒 daftar event |
| GET | `/admin/event/meta` | 🔒 jenis event + daftar performance |
| GET | `/admin/event/:id` | 🔒 detail event |
| POST | `/admin/event` | 🔒 buat event |
| PATCH | `/admin/event/:id` | 🔒 ubah event |
| DELETE | `/admin/event/:id` | 🔒 hapus event |
| GET | `/admin/event-category` | 🔒 master kategori event (+ jumlah event) |
| POST | `/admin/event-category` | 🔒 buat kategori `{ label, key?, description? }` |
| PATCH | `/admin/event-category/:id` | 🔒 ubah kategori |
| DELETE | `/admin/event-category/:id` | 🔒 hapus kategori (ditolak kalau masih dipakai) |

> Master kategori event memakai tabel `rekap_categories` dengan `scope = "event"`
> (bukan tabel terpisah). Endpoint di atas otomatis meng-filter scope tersebut.

🔒 = butuh header `Authorization: Bearer <tokenSesi>`, token dari
`POST /api/admin/login` (email + password).

Contoh:

```sh
curl localhost:4000/api/news?limit=3
curl -X POST localhost:4000/api/wall \
  -H 'content-type: application/json' \
  -d '{"name":"Trishalover","message":"Semangat terus Trisha!"}'

# login dulu untuk dapat token sesi
TOKEN=$(curl -s -X POST localhost:4000/api/admin/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@tact.id","password":"tact12345"}' | jq -r .token)
curl -H "Authorization: Bearer $TOKEN" \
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

> **Catatan dinding pesan:** `bun run db:seed` **tidak** lagi mengosongkan
> `wall_messages` (pesan dinding = data dinamis dari pengguna). Contoh pesan
> hanya dibuat kalau tabelnya masih kosong. Untuk memuat data asli dari JSON:
> `bun run wall:import` (default membaca `../fanbase-project/dist-ssr/message.json`,
> akan **mengganti** seluruh isi tabel dengan status `approved`).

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
