-- A customer: one company, academy, school or other organization. Everything below belongs to exactly one organization.
CREATE TABLE IF NOT EXISTS organizations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  join_code TEXT NOT NULL UNIQUE,          -- people type this once to ask to join
  base_name TEXT NOT NULL,               -- one end of every route
  base_lat REAL NOT NULL,
  base_lng REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  max_buses INTEGER NOT NULL DEFAULT 5,       -- what they pay for
  price_per_bus INTEGER NOT NULL DEFAULT 400,  -- BDT a month
  trial_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL                 -- epoch ms, like every time below
);

-- org_id NULL: signed up but joined nobody yet, or the superadmin (us).
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending')), -- pending: an admin has not let them in yet
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('rider','driver','admin','superadmin')),
  auth_id TEXT UNIQUE,
  phone TEXT,
  member_id TEXT,
  avatar_url TEXT,
  developer INTEGER NOT NULL DEFAULT 0,                         -- the debug driver: admin rights inside its own organization, and Tester mode
  priority INTEGER NOT NULL DEFAULT 0,
  CHECK (role <> 'superadmin' OR org_id IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_member_id ON users(org_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_org ON users(org_id);

-- Money received, written down by us. A customer is paid until the latest until_at. See billing.js.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id),
  amount INTEGER NOT NULL CHECK (amount >= 0), -- BDT
  method TEXT NOT NULL CHECK (method IN ('bkash','nagad','bank','cash','free')),
  reference TEXT,                            -- transaction id
  months INTEGER NOT NULL,
  buses INTEGER NOT NULL,                      -- the plan at that time
  price_per_bus INTEGER NOT NULL,
  from_at INTEGER NOT NULL,
  until_at INTEGER NOT NULL,
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (org_id, from_at)                   -- the same month is never sold twice
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_reference ON payments(method, reference) WHERE reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2563eb',
  direction TEXT                           -- 'incoming': fixed depot and base ends. Outgoing trips run it backwards
);
CREATE INDEX IF NOT EXISTS idx_routes_org ON routes(org_id);

CREATE TABLE IF NOT EXISTS stops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  seq INTEGER NOT NULL,
  via TEXT                                 -- points the path was dragged through after this stop: JSON [[lat,lng],...]
);
CREATE INDEX IF NOT EXISTS idx_stops_route ON stops(route_id, seq);

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  departure TEXT NOT NULL,                 -- 'HH:MM' from the first stop
  direction TEXT NOT NULL DEFAULT 'outbound'
);

CREATE TABLE IF NOT EXISTS buses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  plate TEXT NOT NULL,
  route_id INTEGER REFERENCES routes(id) ON DELETE SET NULL,
  driver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status TEXT,                             -- empty, seats, full or broken
  status_at INTEGER,
  icon TEXT,
  audience TEXT,
  default_route_id INTEGER REFERENCES routes(id) ON DELETE SET NULL,
  default_driver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (org_id, plate)
);

CREATE TABLE IF NOT EXISTS stop_passes (
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  stop_id INTEGER NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
  trip INTEGER NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_passes_route ON stop_passes(route_id, ts);

CREATE TABLE IF NOT EXISTS last_locations (
  bus_id INTEGER PRIMARY KEY REFERENCES buses(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  speed REAL,                             -- m/s
  heading REAL,
  ts INTEGER NOT NULL
);

-- History. Names are copied, so it stays readable after a bus or driver is deleted.
CREATE TABLE IF NOT EXISTS trip_log (
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL,
  started INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  ended INTEGER,
  driver_id INTEGER,
  driver_name TEXT,
  bus_name TEXT NOT NULL,
  plate TEXT NOT NULL,
  route_name TEXT,
  PRIMARY KEY (bus_id, started)
);
CREATE INDEX IF NOT EXISTS idx_trip_log_started ON trip_log(org_id, started);
CREATE TABLE IF NOT EXISTS stop_log (
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL,
  started INTEGER NOT NULL,
  stop_name TEXT NOT NULL,
  seq INTEGER NOT NULL,
  ts INTEGER NOT NULL,                        -- departure for the first stop, arrival for the others
  delay_sec INTEGER
);
CREATE INDEX IF NOT EXISTS idx_stop_log_trip ON stop_log(org_id, started, bus_id);

-- Trips that were started. ended_at is NULL while a trip is active.
CREATE TABLE IF NOT EXISTS dispatches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction TEXT NOT NULL DEFAULT 'incoming',
  created_at INTEGER NOT NULL,
  start_at INTEGER NOT NULL,
  expected_end INTEGER NOT NULL,
  ended_at INTEGER,
  paused_at INTEGER,
  end_reason TEXT,                         -- arrived, driver or admin
  plan TEXT                                -- what this trip really does: JSON {custom, note, audience, stops}
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dispatch_bus ON dispatches(bus_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_dispatch_driver ON dispatches(driver_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_dispatch_start ON dispatches(org_id, start_at);

-- Where a trip went: one point per 150 m or 5 minutes, deleted after 30 days.
CREATE TABLE IF NOT EXISTS trip_path (
  trip_id INTEGER NOT NULL, bus_id INTEGER NOT NULL,
  phone_ts INTEGER NOT NULL, ts INTEGER NOT NULL,  -- phone's clock; corrected to the server's
  lat REAL NOT NULL, lng REAL NOT NULL, speed REAL,
  PRIMARY KEY (trip_id, phone_ts)
);
CREATE INDEX IF NOT EXISTS idx_path_bus ON trip_path(bus_id, ts);
CREATE INDEX IF NOT EXISTS idx_path_ts ON trip_path(ts);
CREATE TABLE IF NOT EXISTS trip_events (
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  trip_id INTEGER NOT NULL, bus_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
  phone_ts INTEGER NOT NULL, ts INTEGER NOT NULL,
  type TEXT NOT NULL, value TEXT,
  PRIMARY KEY (driver_id, phone_ts, type)
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON trip_events(org_id, ts);

CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  route_id INTEGER REFERENCES routes(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notices_org ON notices(org_id, created_at);

INSERT INTO organizations (id,name,join_code,base_name,base_lat,base_lng,trial_until,created_at) VALUES (1,'Old','OLD','B',1,1,9999999999999,1);
INSERT INTO users (id,org_id,name,email,role) VALUES (1,1,'D','d@d','driver');
INSERT INTO routes (id,org_id,name) VALUES (1,1,'R');
INSERT INTO buses (id,org_id,name,plate) VALUES (1,1,'B','P');
INSERT INTO dispatches (id,org_id,route_id,bus_id,driver_id,created_at,start_at,expected_end) VALUES (7,1,1,1,1,1,1,2);
