-- ============================================================================
-- TACT.id — usulan skema database (PostgreSQL / Supabase-compatible)
-- Sumber data: src/data/*.ts, src/components/*.vue, src/views/*.vue
-- Catatan: file media (gambar/video/pdf) TIDAK disimpan di DB,
--          hanya path/URL-nya. Simpan file di object storage / CDN.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Identitas & konfigurasi situs  (src/data/site.ts, HomeView.vue)
-- ---------------------------------------------------------------------------
create table site_settings (
  id            int primary key default 1 check (id = 1),
  brand         text not null,              -- 'TACT'
  domain        text not null,              -- 'TACT.id'
  tagline       text not null,
  member_name   text not null,              -- 'Jazzlyn Agatha Trisha'
  member_short  text not null,              -- 'Trisha'
  generation    text not null,
  team          text not null,
  hero_video_url text,
  hero_caption  text,
  birthday_at   timestamptz,                -- countdown target
  calendar_embed_url text,
  updated_at    timestamptz not null default now()
);

create table nav_items (
  id         bigserial primary key,
  label      text not null,
  path       text not null unique,          -- '/', '/news', ...
  sort_order int  not null default 0,
  is_active  boolean not null default true
);

create table social_links (
  id         bigserial primary key,
  label      text not null,                 -- Instagram, X, TikTok, dst
  url        text not null,
  icon_url   text,                          -- /images/sosmed1.png
  handle     text,                          -- '@JTrisha_JKT48'
  sort_order int not null default 0,
  is_active  boolean not null default true
);

-- ---------------------------------------------------------------------------
-- 1. Profil Trisha  (src/data/profile.ts)
-- ---------------------------------------------------------------------------
create table profile_bio (
  id         bigserial primary key,
  body       text not null,                 -- satu paragraf
  sort_order int not null default 0
);

create table biodata_items (
  id         bigserial primary key,
  label      text not null,                 -- 'Tanggal lahir'
  value      text not null,                 -- '16 Februari 2011'
  icon       text,                          -- emoji
  sort_order int not null default 0
);

create table funfacts (
  id         bigserial primary key,
  body       text not null,
  category   text,                          -- hobi, fandom, makanan, ...
  sort_order int not null default 0
);

create table journey_milestones (
  id         bigserial primary key,
  year       text not null,
  title      text not null,
  body       text not null,
  image_url  text,
  sort_order int not null default 0
);

-- Event / jadwal yang tampil di slider About (heroSlides)
create table events (
  id         bigserial primary key,
  kind       text not null,                 -- 'Video Call' | 'Meet & Greet' | '2-Shot'
  title      text not null,
  image_url  text,
  starts_at  timestamptz,                   -- null = belum pasti
  ends_at    timestamptz,
  location   text,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Show / setlist / rekap  (profile.ts → rekap)
-- ---------------------------------------------------------------------------
create table setlists (
  id            bigserial primary key,
  title         text not null unique,       -- 'Pajama Drive'
  image_url     text,
  show_count    int  not null default 0,    -- 55
  shonichi_date date,
  global_center_date date,
  front_label   text,                       -- teks kartu depan ('55 kali\nPajama Drive')
  sort_order    int not null default 0,
  is_published  boolean not null default true
);

-- detail: ['Shonichi', '30 Mei 2024'], ['Unit Song', 'Tenshi no Shippo'], ...
create table setlist_details (
  id         bigserial primary key,
  setlist_id bigint not null references setlists(id) on delete cascade,
  label      text not null,
  value      text not null,
  sort_order int not null default 0
);

-- statistik ringkas (Show 110, Setlist 6, Unit Songs 13)
create table rekap_stats (
  id         bigserial primary key,
  label      text not null,
  value      int  not null,
  sort_order int not null default 0
);

-- ---------------------------------------------------------------------------
-- 3. Timeline  (src/data/timeline.ts)
-- ---------------------------------------------------------------------------
create table timeline_events (
  id         bigserial primary key,
  title      text not null,
  desc_html  text not null,                 -- mengandung <b>tanggal</b>
  event_date date,                          -- hasil ekstraksi agar bisa diurut/filter
  image_url  text,
  accent_color text,                        -- opsional; warna wheel bisa tetap di UI
  sort_order int not null default 0
);

-- ---------------------------------------------------------------------------
-- 4. Berita  (src/data/news.ts)
-- ---------------------------------------------------------------------------
create table news_tags (
  id    bigserial primary key,
  slug  text not null unique,               -- 'berita', 'show', 'merch'
  label text not null,                      -- 'Berita', 'Show', 'Merch'
  color text
);

create table news_posts (
  id           bigserial primary key,
  slug         text not null unique,
  title        text not null,
  excerpt      text,
  cover_url    text,
  tag_id       bigint references news_tags(id) on delete set null,
  published_at date not null,
  display_number int,                       -- field `n` lama
  status       text not null default 'published',  -- draft|published|archived
  views        int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index news_posts_published_idx on news_posts (published_at desc);

create table news_paragraphs (
  id         bigserial primary key,
  post_id    bigint not null references news_posts(id) on delete cascade,
  body       text not null,
  sort_order int not null default 0
);

-- ---------------------------------------------------------------------------
-- 5. Corner: game, video, book, arsip  (src/data/corner.ts)
-- ---------------------------------------------------------------------------
create table games (
  id         bigserial primary key,
  slug       text not null unique,          -- 'sapiterbang'
  title      text not null,
  description text,
  image_url  text,
  route_path text not null,                 -- '/game/sapiterbang'
  is_active  boolean not null default true,
  sort_order int not null default 0
);

create table videos (
  id          bigserial primary key,
  youtube_id  text not null unique,
  title       text,
  published_at date,
  sort_order  int not null default 0
);

create table books (
  id         bigserial primary key,
  title      text,
  cover_url  text,
  file_url   text not null,                 -- Google Drive / storage
  sort_order int not null default 0
);

create table archive_files (
  id         bigserial primary key,
  key        text not null unique,          -- show|live|offair|konser
  label      text not null,
  file_url   text not null,
  sort_order int not null default 0
);

-- ---------------------------------------------------------------------------
-- 6. Galeri  (profile.ts → galleryCategories)
-- ---------------------------------------------------------------------------
create table gallery_categories (
  id         bigserial primary key,
  key        text not null unique,          -- trishelca|trishart|show|friends
  label      text not null,
  sort_order int not null default 0
);

create table gallery_photos (
  id          bigserial primary key,
  category_id bigint references gallery_categories(id) on delete set null,
  file_url    text not null,                -- /images/galeri12.webp
  caption     text,
  taken_at    date,
  sort_order  int not null default 0,
  is_visible  boolean not null default true
);
create index gallery_photos_category_idx on gallery_photos (category_id, sort_order);

-- ---------------------------------------------------------------------------
-- 7. Hashtag  (site.ts → hashtags)
-- ---------------------------------------------------------------------------
create table hashtags (
  id          bigserial primary key,
  tag         text not null unique,         -- '#Apre21Oshi'
  description text,
  search_query text,                        -- '#Apre21Oshi @JTrisha_JKT48'
  show_in_footer boolean not null default false,
  sort_order  int not null default 0,
  is_active   boolean not null default true
);

-- ---------------------------------------------------------------------------
-- 8. TrishaBot Q&A  (src/data/bot.ts)
-- ---------------------------------------------------------------------------
create table bot_answers (
  id         bigserial primary key,
  question   text not null unique,          -- key pertanyaan
  answer     text not null,
  keywords   text[] not null default '{}',
  priority   int not null default 0
);

-- ---------------------------------------------------------------------------
-- 9. Data dinamis / user-generated
-- ---------------------------------------------------------------------------

-- Dinding pesan (sekarang via Google Apps Script di MessageWall.vue)
create table wall_messages (
  id            bigserial primary key,
  name          text not null,
  message       text not null,
  status        text not null default 'pending',  -- pending|approved|rejected
  ip_hash       text,                              -- anti-spam, tanpa IP mentah
  user_agent    text,
  created_at    timestamptz not null default now(),
  approved_at   timestamptz
);
create index wall_messages_status_idx on wall_messages (status, created_at desc);

-- Daftar kata terlarang (sekarang hardcode di MessageWall.vue)
create table banned_words (
  id      bigserial primary key,
  word    text not null unique,
  is_active boolean not null default true
);

-- Leaderboard game (sekarang hanya skor lokal di browser)
create table game_scores (
  id         bigserial primary key,
  game_id    bigint not null references games(id) on delete cascade,
  player_name text not null,
  score      int not null,
  played_at  timestamptz not null default now()
);
create index game_scores_rank_idx on game_scores (game_id, score desc);

-- Opsional: admin & audit kalau mau panel CMS
create table admins (
  id            bigserial primary key,
  email         text not null unique,
  password_hash text not null,
  role          text not null default 'editor',   -- admin|editor
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 10. Catatan implementasi
-- ---------------------------------------------------------------------------
-- * Konten yang sekarang di array TypeScript bisa langsung dipindah ke tabel
--   di atas; view tinggal fetch API/Supabase.
-- * Yang sebaiknya TETAP di kode: CSS/token tema, logika game (src/games),
--   dan warna wheel timeline (presentasi).
-- * Urutan tampil pakai kolom sort_order, bukan array index.
-- * Semua `date` yang sekarang string ("25 April 2026") perlu dinormalisasi
--   ke tipe date saat migrasi.
-- * `desc_html` di timeline menyimpan markup <b>; kalau mau aman, pecah jadi
--   event_date + desc (plain text) di UI.
