-- Penzi schema (D1 / SQLite)
-- Run: npm run db:init:local   (local dev)
--      npm run db:init         (remote)

DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS matches;
DROP TABLE IF EXISTS likes;
DROP TABLE IF EXISTS reports;
DROP TABLE IF EXISTS blocks;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS email_tokens;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS coach_picks;
DROP TABLE IF EXISTS config;
DROP TABLE IF EXISTS users;

CREATE TABLE users (
  id                  TEXT PRIMARY KEY,
  email               TEXT UNIQUE,
  password_hash       TEXT,
  password_salt       TEXT,
  name                TEXT NOT NULL,
  age                 INTEGER NOT NULL,
  gender              TEXT NOT NULL,              -- 'female' | 'male' | 'other'
  county              TEXT NOT NULL,
  looking_for         TEXT NOT NULL,              -- 'Serious' | 'Friendship' | 'Marriage'
  interests           TEXT NOT NULL DEFAULT '[]', -- JSON array of strings
  bio                 TEXT,
  photos              TEXT NOT NULL DEFAULT '[]', -- JSON array of R2 keys
  email_verified      INTEGER NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'none', -- none | pending | verified | rejected
  is_premium          INTEGER NOT NULL DEFAULT 0,
  premium_until       TEXT,
  boost_until         TEXT,
  is_demo             INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_users_discover ON users (verification_status, is_demo, created_at);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,   -- sha256 of the cookie token
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE email_tokens (
  id         TEXT PRIMARY KEY,   -- sha256 of the token in the link
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose    TEXT NOT NULL DEFAULT 'verify_email',
  expires_at TEXT NOT NULL,
  used_at    TEXT
);

CREATE TABLE likes (
  id         TEXT PRIMARY KEY,
  from_user  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (from_user, to_user)
);

CREATE TABLE matches (
  id         TEXT PRIMARY KEY,
  user_a     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unmatched  INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_a, user_b)
);

CREATE TABLE messages (
  id         TEXT PRIMARY KEY,
  match_id   TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL DEFAULT 'text',  -- text | photo | voice
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_messages_match ON messages (match_id, created_at);

CREATE TABLE blocks (
  id         TEXT PRIMARY KEY,
  blocker    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (blocker, blocked)
);

CREATE TABLE reports (
  id         TEXT PRIMARY KEY,
  reporter   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason     TEXT NOT NULL,
  details    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE payments (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product       TEXT NOT NULL,   -- premium_week | premium_month | boost_super | boost_mega
  amount_kes    INTEGER NOT NULL,
  provider      TEXT NOT NULL DEFAULT 'instasend', -- instasend | mpesa
  payer_ref     TEXT,            -- phone number or till the customer pays from
  provider_ref  TEXT,            -- Instasend transaction id
  status        TEXT NOT NULL DEFAULT 'pending',   -- pending | paid | failed
  poll_attempts INTEGER NOT NULL DEFAULT 0,
  checked_at    TEXT,            -- last status poll
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at       TEXT
);

CREATE INDEX idx_payments_pending ON payments (status, created_at);

CREATE TABLE coach_picks (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coach      TEXT NOT NULL,   -- 'Mia' | 'Mike'
  pick_user  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message    TEXT NOT NULL,
  pick_date  TEXT NOT NULL,   -- YYYY-MM-DD
  UNIQUE (user_id, pick_date)
);

CREATE TABLE config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Site copy that must stay truthful. Edit these to match reality.
-- ---------------------------------------------------------------------------
INSERT INTO config (key, value) VALUES
  ('social_proof', 'Join verified singles across Kenya'),
  ('payment_provider', 'instasend'),
  ('payment_field_label', 'M-Pesa Number'),
  ('payment_field_placeholder', 'e.g. 0712 345 678'),
  ('premium_week_kes', '150'),
  ('premium_month_kes', '500'),
  ('boost_super_kes', '50'),
  ('boost_mega_kes', '100');

-- ---------------------------------------------------------------------------
-- Demo profiles. is_demo = 1, no credentials, illustrated avatars only.
-- These exist so the app is not empty. They are labelled as demo in the UI.
-- ---------------------------------------------------------------------------
INSERT INTO users (id, name, age, gender, county, looking_for, interests, bio, is_demo, verification_status) VALUES
  ('demo_wanjiru', 'Wanjiru', 27, 'female', 'Nairobi', 'Marriage',   '["Gospel music","Cooking","Hiking","Church"]',        'Nairobi girl who loves long walks and longer conversations.', 1, 'verified'),
  ('demo_achieng', 'Achieng', 24, 'female', 'Kisumu',  'Serious',    '["Travel","Afrobeats","Reading","Coffee"]',           'Lakeside born. Looking for something real, no games.',        1, 'verified'),
  ('demo_njeri',   'Njeri',   29, 'female', 'Nakuru',  'Marriage',   '["Farming","Family","Gospel music","Road trips"]',    'Down to earth. Family first. Let us build something.',        1, 'none'),
  ('demo_amina',   'Amina',   26, 'female', 'Mombasa', 'Serious',    '["Beach","Swahili food","Fitness","Movies"]',         'Coast girl with big dreams and a bigger laugh.',              1, 'none'),
  ('demo_faith',   'Faith',   23, 'female', 'Eldoret', 'Friendship', '["Running","Music","Photography"]',                   'New in town, looking for genuine friends first.',             1, 'none'),
  ('demo_brian',   'Brian',   30, 'male',   'Nairobi', 'Marriage',   '["Gym","Business","Football","Gospel music"]',        'Building quietly. Looking for a partner, not a project.',     1, 'verified'),
  ('demo_otieno',  'Otieno',  28, 'male',   'Kisumu',  'Serious',    '["Fishing","Music","Cooking","Travel"]',              'Simple man, serious intentions.',                             1, 'none'),
  ('demo_kiptoo',  'Kiptoo',  31, 'male',   'Eldoret', 'Marriage',   '["Running","Farming","Church","Reading"]',            'Runs at dawn, reads at night. Looking for my person.',        1, 'none');
