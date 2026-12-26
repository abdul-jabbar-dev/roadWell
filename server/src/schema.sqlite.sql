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
  trial_stopped INTEGER, -- when the owner cancelled the free time
  trial_until INTEGER NOT NULL DEFAULT 0,
  trial_phone TEXT,                          -- 01XXXXXXXXX, of the person who started the trial
  trade_license TEXT,                        -- one company, one account
  slots_used INTEGER NOT NULL DEFAULT 0,     -- the most places for vehicles that were ever taken, see busplaces.js
  swapped_at INTEGER,                        -- when a vehicle last took the place of another
  price_per_day INTEGER,                     -- agreed for the enterprise plan, BDT for a bus for a day
  rules TEXT,                                -- JSON {"rest": {"level": "warn", "value": 30}}; NULL: as in rules.js
  costs INTEGER NOT NULL DEFAULT 0,          -- show costs, prices and cash on delivery
  secure_parcels INTEGER NOT NULL DEFAULT 0, -- a new parcel needs the code of its receiver
  duty TEXT, -- JSON {on, shifts: [{name, from, to}]}, see duty.js
  created_at INTEGER NOT NULL                 -- epoch ms, like every time below
);

-- One phone number starts one free trial. Empty for a customer that we made ourselves.
CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_trial_phone ON organizations(trial_phone);
CREATE UNIQUE INDEX IF NOT EXISTS idx_organizations_trade_license ON organizations(trade_license);

-- A part of an organization with its own buses, routes and people. Not required: branch_id NULL anywhere below
-- means "of the whole organization", and only its company admins work with that.
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,                      -- short, for lists: UTR-01
  address TEXT NOT NULL DEFAULT '',
  join_code TEXT NOT NULL UNIQUE,          -- riders who type this one ask to join this branch
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')), -- paused: no new trips
  created_at INTEGER NOT NULL,
  UNIQUE (org_id, code)
);

-- Companies that rent out vehicles with or without a driver. See fleet.js.
CREATE TABLE IF NOT EXISTS vendors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  target INTEGER NOT NULL DEFAULT 95,          -- percent of trips that must be on time
  penalty INTEGER NOT NULL DEFAULT 0,          -- BDT for each point below the target, a month
  rate INTEGER NOT NULL DEFAULT 0,             -- BDT we pay for a trip
  created_at INTEGER NOT NULL,
  UNIQUE (org_id, name)
);

-- org_id NULL: signed up but joined nobody yet, or the superadmin (us).
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_phone TEXT,                          -- a driver's number for trips; NULL: the fixed one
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
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,          -- of a rider or driver
  admin_level TEXT NOT NULL DEFAULT 'company' CHECK (admin_level IN ('company','branch','dispatcher','vendor')), -- counts only for role admin; see scope.js
  track_all INTEGER NOT NULL DEFAULT 0,                         -- a branch admin or dispatcher who may follow the buses of every branch
  vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,          -- whose driver, or whose login (admin_level vendor)
  driver_type TEXT NOT NULL DEFAULT 'permanent' CHECK (driver_type IN ('permanent','contract','temporary')),
  access_until INTEGER,                    -- after this the account no longer gets in; NULL: no end
  guest INTEGER NOT NULL DEFAULT 0,        -- a driver from outside, see instant.js
  CHECK (role <> 'superadmin' OR org_id IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_member_id ON users(org_id, member_id) WHERE member_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_org ON users(org_id);

-- Where a branch admin or dispatcher works.
CREATE TABLE IF NOT EXISTS user_branches (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, branch_id)
);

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
  plan TEXT,                                 -- daily, monthly, enterprise; NULL: from before there were plans
  days INTEGER,
  kind TEXT NOT NULL DEFAULT 'period',       -- or 'add': more buses in a period that runs
  lines TEXT,                                -- the bill: JSON [{kind, amount, ...}]
  UNIQUE (org_id, from_at)                   -- the same month is never sold twice
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_reference ON payments(method, reference) WHERE reference IS NOT NULL;

-- The owner's panel (owner.js): what the owner did. Only the panel reads these.
CREATE TABLE IF NOT EXISTS owner_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  what TEXT NOT NULL,
  org_id INTEGER,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS owner_requests (
  file_id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL,
  state TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS routes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#2563eb',
  direction TEXT,                          -- 'incoming': fixed depot and base ends. Outgoing trips run it backwards
  rules TEXT,                              -- JSON: what may drive on it, and what gets on by itself
  bill INTEGER                             -- BDT that is billed for a trip on it
);
CREATE INDEX IF NOT EXISTS idx_routes_org ON routes(org_id);

CREATE TABLE IF NOT EXISTS stops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  seq INTEGER NOT NULL,
  via TEXT,                                -- points the path was dragged through after this stop: JSON [[lat,lng],...]
  back TEXT                                -- where it is on the way back, across a divided road: JSON [lat,lng]; NULL: the same place
);
CREATE INDEX IF NOT EXISTS idx_stops_route ON stops(route_id, seq);

CREATE TABLE IF NOT EXISTS schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  departure TEXT NOT NULL,                 -- 'HH:MM' from the first stop
  direction TEXT NOT NULL DEFAULT 'outbound'
);

-- Kinds of vehicle of an organization, and what one carries. See transport.js.
CREATE TABLE IF NOT EXISTS transport_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('passenger','parcel','mixed')),
  seats INTEGER,                            -- NULL for parcel
  load_kg INTEGER,                          -- NULL for passenger
  needs TEXT NOT NULL DEFAULT '[]',        -- JSON: seats (riders book one), cod (takes cash on delivery), code (receiver tells a code)
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','draft')),
  created_at INTEGER NOT NULL,
  UNIQUE (org_id, name)
);

CREATE TABLE IF NOT EXISTS buses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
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
  type_id INTEGER REFERENCES transport_types(id) ON DELETE SET NULL,
  seats_out TEXT,                          -- seats out of service: JSON ["3C"]
  vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
  km_per_l REAL,                           -- what it should drive on a litre
  service_due INTEGER,                     -- when the next service is
  blocked INTEGER NOT NULL DEFAULT 0,      -- no trips, for example because a paper has ended
  guest INTEGER NOT NULL DEFAULT 0,        -- a vehicle from outside, see instant.js
  off_at INTEGER,                          -- deactivated: only its history is left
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
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  bus_id INTEGER NOT NULL,
  started INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  ended INTEGER,
  driver_id INTEGER,
  driver_name TEXT,
  bus_name TEXT NOT NULL,
  plate TEXT NOT NULL,
  route_name TEXT,
  trip_type TEXT,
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
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  route_id INTEGER REFERENCES routes(id) ON DELETE CASCADE, -- NULL: no fixed route, the stops are only in `plan`
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  direction TEXT NOT NULL DEFAULT 'incoming',
  created_at INTEGER NOT NULL,
  start_at INTEGER NOT NULL,
  expected_end INTEGER NOT NULL,
  ended_at INTEGER,
  paused_at INTEGER,
  end_reason TEXT,                         -- arrived, driver or admin
  trip_type TEXT NOT NULL DEFAULT 'passenger' CHECK (trip_type IN ('passenger','parcel','mixed','charter')),
  seats INTEGER,                              -- offered on this trip; NULL: not counted
  load_kg INTEGER,                            -- the most it may carry; NULL: no parcels
  walk_on INTEGER NOT NULL DEFAULT 0,         -- people on board without a booking, counted by the driver
  got_off INTEGER NOT NULL DEFAULT 0,         -- people who left on the way: their seat is free again, the report still counts them
  parcels_back INTEGER NOT NULL DEFAULT 0,    -- parcels it carried but did not deliver, and that are off it again
  back_kg REAL NOT NULL DEFAULT 0,
  plan TEXT,                               -- what this trip really does: JSON {custom, note, audience, stops, title, capacity, needs}
  km REAL                                  -- driven; written after the trip, see fleet.js
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_dispatch_bus ON dispatches(bus_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_dispatch_driver ON dispatches(driver_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_dispatch_start ON dispatches(org_id, start_at);

-- Who has which seat on a trip. The name is copied, like in the history.
CREATE TABLE IF NOT EXISTS trip_seats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  trip_id INTEGER NOT NULL REFERENCES dispatches(id) ON DELETE CASCADE,
  seat TEXT NOT NULL,                      -- 1A
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, -- NULL: a guest that the office wrote down
  name TEXT NOT NULL,
  member_id TEXT,
  stop_name TEXT,                          -- where they get on
  state TEXT NOT NULL DEFAULT 'reserved' CHECK (state IN ('reserved','boarded','absent')),
  created_at INTEGER NOT NULL,
  boarded_at INTEGER
);
-- An absent person gives the seat back.
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_seats_seat ON trip_seats(trip_id, seat) WHERE state <> 'absent';
CREATE UNIQUE INDEX IF NOT EXISTS idx_trip_seats_user ON trip_seats(trip_id, user_id) WHERE user_id IS NOT NULL AND state <> 'absent';
CREATE INDEX IF NOT EXISTS idx_trip_seats_person ON trip_seats(user_id);
CREATE INDEX IF NOT EXISTS idx_trip_seats_org ON trip_seats(org_id);

CREATE TABLE IF NOT EXISTS parcels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  trip_id INTEGER REFERENCES dispatches(id) ON DELETE SET NULL,
  route_id INTEGER REFERENCES routes(id) ON DELETE SET NULL, -- the route it should go with
  direction TEXT CHECK (direction IN ('incoming','outgoing')), -- NULL: either way
  item TEXT NOT NULL,
  weight_kg REAL NOT NULL CHECK (weight_kg > 0),
  sender_name TEXT NOT NULL,
  sender_phone TEXT NOT NULL DEFAULT '',
  receiver_name TEXT NOT NULL,
  receiver_phone TEXT NOT NULL,
  pickup TEXT NOT NULL,
  dropoff TEXT NOT NULL,
  cod_amount INTEGER NOT NULL DEFAULT 0 CHECK (cod_amount >= 0), -- BDT to take from the receiver
  cash_taken INTEGER,                        -- BDT the driver took
  code TEXT NOT NULL,                      -- the receiver tells it to the driver, who never sees it here
  secure INTEGER NOT NULL DEFAULT 0,       -- 1: the driver must type the code
  code_tries INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','on_trip','delivered','failed')),
  note TEXT NOT NULL DEFAULT '',           -- why it could not be delivered
  received_by TEXT,
  proof_photo TEXT, proof_sign TEXT,       -- names of private files, see files.js
  instant_id INTEGER REFERENCES instant_trips(id) ON DELETE SET NULL, -- the link it was ordered with: it gets on when that trip starts
  loaded_at INTEGER,                       -- when the driver counted the goods
  load_note TEXT NOT NULL DEFAULT '', load_file INTEGER REFERENCES files(id) ON DELETE SET NULL, -- what the driver says when the count differs
  got_note TEXT NOT NULL DEFAULT '', got_file INTEGER REFERENCES files(id) ON DELETE SET NULL,   -- the same at the hand-over
  differs INTEGER NOT NULL DEFAULT 0,      -- 1: a count differs, 2: and the office has seen it
  done_at INTEGER,
  created_at INTEGER NOT NULL
);
-- The goods in a parcel, see goods.js.
CREATE TABLE IF NOT EXISTS parcel_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  parcel_id INTEGER NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0),       -- ordered
  unit TEXT NOT NULL DEFAULT 'piece',
  loaded REAL,                             -- counted by the driver; NULL: not yet
  received REAL,                           -- counted with the receiver
  file_id INTEGER REFERENCES files(id) ON DELETE SET NULL -- what it looks like
);
CREATE INDEX IF NOT EXISTS idx_parcel_items_parcel ON parcel_items(parcel_id);
CREATE INDEX IF NOT EXISTS idx_parcels_instant ON parcels(instant_id);
CREATE INDEX IF NOT EXISTS idx_parcels_org ON parcels(org_id, status);
CREATE INDEX IF NOT EXISTS idx_parcels_trip ON parcels(trip_id);
CREATE INDEX IF NOT EXISTS idx_parcels_branch ON parcels(branch_id);

-- Private files, see media.js. The bytes are in the storage of files.js; `name` finds them there.
-- What loses its bus or person is deleted by the daily clean-up.
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('logo','avatar','bus','bus_paper','person_paper','receipt','cost','goods')),
  bus_id INTEGER REFERENCES buses(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  size INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',          -- "Fitness certificate", or the transaction id of a receipt
  wish TEXT,                               -- of a receipt: what they say they paid for
  until_at INTEGER,                         -- when a paper stops being valid
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_org ON files(org_id, kind);

-- Where a trip went: one point per 150 m or 5 minutes, deleted after 30 days.
CREATE TABLE IF NOT EXISTS trip_path (
  trip_id INTEGER NOT NULL, bus_id INTEGER NOT NULL,
  phone_ts INTEGER NOT NULL, ts INTEGER NOT NULL,  -- phone's clock; corrected to the server's
  lat REAL NOT NULL, lng REAL NOT NULL, speed REAL,
  PRIMARY KEY (trip_id, phone_ts)
);
CREATE INDEX IF NOT EXISTS idx_path_bus ON trip_path(bus_id, ts);
CREATE INDEX IF NOT EXISTS idx_path_ts ON trip_path(ts);
-- The same way in one short text, two days after the trip and for good: see track.js.
CREATE TABLE IF NOT EXISTS trip_track (
  trip_id INTEGER PRIMARY KEY REFERENCES dispatches(id) ON DELETE CASCADE,
  points TEXT NOT NULL
);
-- Which riders see a route, a vehicle or a trip (sight.js). No row: everybody sees what carries people.
CREATE TABLE IF NOT EXISTS sight (
  kind TEXT NOT NULL CHECK (kind IN ('route','bus','trip')),
  ref_id INTEGER NOT NULL,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  others TEXT NOT NULL DEFAULT 'all' CHECK (others IN ('all','none')),
  new_after INTEGER,                          -- riders with a higher id came later and do not see it
  show_to TEXT NOT NULL DEFAULT '[]', hide_from TEXT NOT NULL DEFAULT '[]', -- ids of riders
  PRIMARY KEY (kind, ref_id)
);
-- The link of a route: who opens it sees the route from then on (sight.js). No row: it has none.
CREATE TABLE IF NOT EXISTS route_links (
  route_id INTEGER PRIMARY KEY REFERENCES routes(id) ON DELETE CASCADE,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS trip_events (
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  trip_id INTEGER NOT NULL, bus_id INTEGER NOT NULL, driver_id INTEGER NOT NULL,
  phone_ts INTEGER NOT NULL, ts INTEGER NOT NULL,
  type TEXT NOT NULL, value TEXT,
  PRIMARY KEY (driver_id, phone_ts, type)
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON trip_events(org_id, ts);

-- Who is on which trip right now (see riders.js). Gone when they get off or the trip ends; here only so that a restart forgets nobody.
CREATE TABLE IF NOT EXISTS riding (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  trip_id INTEGER NOT NULL,
  bus_id INTEGER NOT NULL,
  since INTEGER NOT NULL,
  state TEXT NOT NULL                      -- JSON {sure, proven, told}
);

-- The office duty of drivers (duty.js), for organizations that turn it on. The shift is copied: changing it later changes no old duty.
CREATE TABLE IF NOT EXISTS duties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  driver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                       -- 'YYYY-MM-DD', on which the shift began: a night belongs to one day
  shift TEXT, plan_from INTEGER, plan_to INTEGER,  -- NULL: the organization has no shifts
  in_at INTEGER NOT NULL,
  out_at INTEGER,                              -- NULL: on duty
  auto INTEGER NOT NULL DEFAULT 0,         -- 1: began by itself with a trip
  forgot INTEGER NOT NULL DEFAULT 0        -- 1: nobody checked out, so out_at is a guess
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_duties_open ON duties(driver_id) WHERE out_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_duties_day ON duties(org_id, day);
CREATE INDEX IF NOT EXISTS idx_duties_driver ON duties(driver_id, in_at);
CREATE INDEX IF NOT EXISTS idx_duties_branch ON duties(branch_id);

CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  route_id INTEGER REFERENCES routes(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notices_org ON notices(org_id, created_at);

-- Trips that repeat. planner.js makes a planned run from one 12 hours ahead, and the trip itself shortly before it leaves:
-- a trip keeps its bus and driver busy, a planned run does not.
CREATE TABLE IF NOT EXISTS trip_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, -- who made it
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  direction TEXT NOT NULL DEFAULT 'incoming' CHECK (direction IN ('incoming','outgoing')),
  bus_id INTEGER REFERENCES buses(id) ON DELETE SET NULL,      -- NULL: chosen for each run
  driver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,   -- NULL: the same
  days TEXT NOT NULL,                      -- '0123456', 0 is Sunday
  departure TEXT NOT NULL,                 -- 'HH:MM'
  from_date TEXT, until_date TEXT,         -- 'YYYY-MM-DD', both included; NULL: no limit
  skip_holidays INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trip_plans_org ON trip_plans(org_id);
CREATE TABLE IF NOT EXISTS planned_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES trip_plans(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  start_at INTEGER NOT NULL,
  bus_id INTEGER REFERENCES buses(id) ON DELETE SET NULL,
  driver_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','started','skipped','missed')),
  trip_id INTEGER REFERENCES dispatches(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '',           -- why it could not start yet
  UNIQUE (plan_id, date)                   -- the same run is never made twice
);
CREATE INDEX IF NOT EXISTS idx_planned_runs_org ON planned_runs(org_id, start_at);
CREATE INDEX IF NOT EXISTS idx_planned_runs_waiting ON planned_runs(start_at) WHERE state = 'waiting';

CREATE TABLE IF NOT EXISTS holidays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE CASCADE, -- NULL: for everyone
  date TEXT NOT NULL,
  name TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_holidays_org ON holidays(org_id, date);
CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE CASCADE, -- NULL: for everyone
  name TEXT NOT NULL,
  starts TEXT NOT NULL                     -- 'HH:MM'
);
CREATE INDEX IF NOT EXISTS idx_shifts_org ON shifts(org_id);

CREATE TABLE IF NOT EXISTS fuel_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  changed_at INTEGER,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  litres REAL NOT NULL CHECK (litres > 0),
  cost INTEGER NOT NULL CHECK (cost >= 0),     -- BDT
  odometer INTEGER,
  trip_id INTEGER REFERENCES dispatches(id) ON DELETE SET NULL, -- the trip on which the driver paid it
  file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,      -- a picture of the receipt
  at INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fuel_logs_org ON fuel_logs(org_id, at);
CREATE INDEX IF NOT EXISTS idx_fuel_logs_bus ON fuel_logs(bus_id, at);
CREATE TABLE IF NOT EXISTS trip_costs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  changed_at INTEGER,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  bus_id INTEGER NOT NULL REFERENCES buses(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('allowance','toll','case','maintenance','other')),
  amount INTEGER NOT NULL CHECK (amount > 0),  -- BDT
  note TEXT NOT NULL DEFAULT '',
  trip_id INTEGER REFERENCES dispatches(id) ON DELETE SET NULL,
  file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  at INTEGER NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trip_costs_org ON trip_costs(org_id, at);
CREATE INDEX IF NOT EXISTS idx_trip_costs_bus ON trip_costs(bus_id, at);
CREATE INDEX IF NOT EXISTS idx_fuel_logs_trip ON fuel_logs(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_costs_trip ON trip_costs(trip_id);

-- How things belong together, and who changed it. See rules.js, relations.js and activity.js.
CREATE INDEX IF NOT EXISTS idx_parcels_route ON parcels(route_id);
-- The regular riders of a route.
CREATE TABLE IF NOT EXISTS route_riders (
  route_id INTEGER NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL, -- where they get on or off
  direction TEXT CHECK (direction IN ('incoming','outgoing')), -- NULL: both ways
  created_at INTEGER NOT NULL,
  PRIMARY KEY (route_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_route_riders_user ON route_riders(user_id);
CREATE INDEX IF NOT EXISTS idx_route_riders_org ON route_riders(org_id);
CREATE INDEX IF NOT EXISTS idx_route_riders_stop ON route_riders(stop_id);
-- What people changed. Names are copied, so it stays readable. Deleted after half a year.
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  user_name TEXT NOT NULL,
  text TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_org ON activity(org_id, id);
CREATE INDEX IF NOT EXISTS idx_activity_at ON activity(at);
CREATE INDEX IF NOT EXISTS idx_activity_branch ON activity(branch_id);
CREATE INDEX IF NOT EXISTS idx_activity_user ON activity(user_id);
-- What a line of it is about: a trip, its bus and its driver, for example.
CREATE TABLE IF NOT EXISTS activity_items (
  kind TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  activity_id INTEGER NOT NULL REFERENCES activity(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  PRIMARY KEY (kind, item_id, activity_id)
);
CREATE INDEX IF NOT EXISTS idx_activity_items_line ON activity_items(activity_id);

-- Locations with a name, to choose from while a route or trip is made: a branch, a depot, a factory. Changing one changes no route.
CREATE TABLE IF NOT EXISTS places (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE CASCADE, -- NULL: for every branch
  name TEXT NOT NULL,
  kind TEXT NOT NULL,                      -- see places.js
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_places_org ON places(org_id);

-- One trip of a vehicle and driver from outside, over a private link. The trip is made when the driver starts. See instant.js.
CREATE TABLE IF NOT EXISTS instant_trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  type_id INTEGER REFERENCES transport_types(id) ON DELETE SET NULL,
  vehicle TEXT NOT NULL DEFAULT '',        -- what the office knows; the driver fills in the rest
  plate TEXT NOT NULL DEFAULT '',
  driver_name TEXT NOT NULL DEFAULT '',
  driver_phone TEXT NOT NULL DEFAULT '',
  to_name TEXT NOT NULL DEFAULT '',
  to_lat REAL,                              -- NULL: nobody knows where it goes
  to_lng REAL,
  note TEXT NOT NULL DEFAULT '',
  riders INTEGER NOT NULL DEFAULT 0,         -- riders see it on their map
  token_hash TEXT NOT NULL UNIQUE,         -- of the link; the link itself is not kept
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,                 -- it must be started before
  cancelled_at INTEGER,
  trip_id INTEGER REFERENCES dispatches(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_instant_org ON instant_trips(org_id, created_at);
CREATE INDEX IF NOT EXISTS idx_instant_trip ON instant_trips(trip_id);

-- Notifications (push.js, reminders.js): the devices that allowed them, the keys of this server, and what was said already.
CREATE TABLE IF NOT EXISTS push_subs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,           -- where the browser's own service takes it
  p256dh TEXT NOT NULL, auth TEXT NOT NULL, -- only this device can read what is sent
  lang TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('bn','en')),
  stop_id INTEGER REFERENCES stops(id) ON DELETE SET NULL, -- a rider's alert, with the minutes to walk there
  walk INTEGER NOT NULL DEFAULT 0,
  direction TEXT CHECK (direction IN ('incoming','outgoing')),
  told_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subs(user_id);
CREATE INDEX IF NOT EXISTS idx_push_subs_stop ON push_subs(stop_id) WHERE stop_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY CHECK (id = 1), public_key TEXT NOT NULL, private_key TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reminders_sent (key TEXT PRIMARY KEY, at INTEGER NOT NULL);

-- The 6-digit code of a running trip, see ridecode.js.
CREATE TABLE IF NOT EXISTS ride_codes (
  trip_id INTEGER PRIMARY KEY REFERENCES dispatches(id) ON DELETE CASCADE,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  off INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ride_codes_code ON ride_codes(code);

-- A rider asks for a trip; the office says yes or no. See requests.js.
CREATE TABLE IF NOT EXISTS trip_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  rider_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  rider_name TEXT NOT NULL,                -- copied, like in the history
  places TEXT NOT NULL,
  start_at INTEGER NOT NULL,                   -- from when
  vehicle TEXT NOT NULL DEFAULT '',        -- what kind is wanted
  note TEXT NOT NULL DEFAULT '',
  route_id INTEGER REFERENCES routes(id) ON DELETE SET NULL, -- the one the rider chose, then the one the office gave
  state TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','yes','no','cancelled')),
  reason TEXT NOT NULL DEFAULT '',
  plan_id INTEGER REFERENCES trip_plans(id) ON DELETE SET NULL, -- the run that was made for it
  decided_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decided_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trip_requests_org ON trip_requests(org_id, created_at);
CREATE INDEX IF NOT EXISTS idx_trip_requests_rider ON trip_requests(rider_id);
