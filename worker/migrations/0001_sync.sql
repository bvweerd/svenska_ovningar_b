-- Progress per sync code and site. id = SHA-256 of the sync code (the code itself is stored nowhere).
-- WITHOUT ROWID: one write per save (counts towards the free limit of D1).
CREATE TABLE IF NOT EXISTS progress (
  id TEXT NOT NULL,
  site TEXT NOT NULL,
  rev INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated INTEGER NOT NULL,
  PRIMARY KEY (id, site)
) WITHOUT ROWID;
