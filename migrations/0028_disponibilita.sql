-- Disponibilità ad aprire la sede: si inseriscono nell'app o nel Google Calendar condiviso e si aggiornano a vicenda.
CREATE TABLE availability (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id TEXT REFERENCES members(id) ON DELETE SET NULL,
  label TEXT NOT NULL DEFAULT '',
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'app' CHECK (source IN ('app', 'calendar')),
  gcal_id TEXT UNIQUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (ends_at > starts_at AND ends_at - starts_at <= 86400)
);
CREATE INDEX availability_start ON availability(starts_at);
CREATE INDEX availability_member ON availability(member_id, starts_at);
