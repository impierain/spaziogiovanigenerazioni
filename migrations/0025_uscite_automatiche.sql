-- Uscite registrate in automatico: restano riconoscibili e il socio può correggere l'ora il giorno dopo.
CREATE TABLE auto_checkouts (
  out_id INTEGER PRIMARY KEY,
  in_id INTEGER NOT NULL,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  estimated_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_at INTEGER,
  corrected_at INTEGER
);
CREATE INDEX auto_checkouts_member ON auto_checkouts(member_id, resolved_at);

-- Storico: uscite esattamente due ore dopo un ingresso con promemoria inviato = automatiche.
-- Quelle degli ultimi tre giorni si possono ancora correggere; le più vecchie restano solo segnate.
INSERT INTO auto_checkouts (out_id, in_id, member_id, estimated_at, resolved_at)
SELECT o.id, i.id, o.member_id, o.at, CASE WHEN o.at > unixepoch() - 3 * 86400 THEN NULL ELSE unixepoch() END
FROM accessi i
JOIN accessi o ON o.member_id = i.member_id AND o.direction = 'OUT' AND o.at = i.at + 7200
WHERE i.direction = 'IN'
  AND EXISTS (SELECT 1 FROM reminders_sent r WHERE r.kind = 'sede' AND r.ref = CAST(i.id AS TEXT) AND r.member_id = i.member_id);

-- Notifiche push: quante ne abbiamo mandate dall'ultima volta che il telefono ha confermato di averne mostrata una.
ALTER TABLE push_subscriptions ADD COLUMN unseen INTEGER NOT NULL DEFAULT 0;
ALTER TABLE push_subscriptions ADD COLUMN last_sent_at INTEGER;
ALTER TABLE push_subscriptions ADD COLUMN last_shown_at INTEGER;
