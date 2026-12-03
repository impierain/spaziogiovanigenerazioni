-- Limiti di frequenza per le richieste pubbliche (nessun IP in chiaro: solo un'impronta con sale).
CREATE TABLE rate_limits (
  bucket TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX rate_limits_bucket ON rate_limits(bucket, at);
