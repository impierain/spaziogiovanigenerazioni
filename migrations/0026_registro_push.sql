-- Registro delle notifiche push: una riga per notifica e dispositivo, con l'esito dell'invio e, se arriva, l'ora in cui il telefono l'ha mostrata.
CREATE TABLE push_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  sub_id INTEGER,
  service TEXT NOT NULL,
  title TEXT NOT NULL,
  tag TEXT,
  status INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  sent_at INTEGER NOT NULL DEFAULT (unixepoch()),
  shown_at INTEGER
);
CREATE INDEX push_log_member ON push_log(member_id, sent_at);
CREATE INDEX push_log_sent ON push_log(sent_at);
