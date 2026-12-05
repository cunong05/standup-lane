CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id),
  name TEXT NOT NULL,
  yesterday TEXT NOT NULL,
  today TEXT NOT NULL,
  blockers TEXT NOT NULL DEFAULT '',
  day DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(board_id, name, day)
);

CREATE INDEX IF NOT EXISTS posts_board_day_idx ON posts (board_id, day DESC, created_at ASC);
