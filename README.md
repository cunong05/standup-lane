# Standup Lane

A shared daily standup board for a team. Create a board, share one link, and every
teammate posts once a day: what they did yesterday, what they will do today, and
any blockers. Posts group by day, posts with blockers stand out, and only the author
can delete their own post.

## How it uses Netlify Database

All shared state lives in Netlify Database, the managed Postgres that Netlify
provisions for this site. The `boards` and `posts` tables are created by the SQL
migrations in `netlify/database/migrations/`, which Netlify applies automatically
on deploy. Every function reads the connection with `getDatabase()` from
`@netlify/database` and queries with parameterized `db.sql` templates.

The database enforces the rules that matter:

- one post per person per board per day, via a `UNIQUE(board_id, name, day)` constraint
- posts always belong to a real board, via a foreign key
- posts are listed newest day first, via an index on `(board_id, day, created_at)`

## API

- `POST /api/create-board` with `{ name }` creates a board and returns its short code and share link.
- `GET /api/get-board?id=CODE` returns the board and its posts, grouped by day.
- `POST /api/add-post` with `{ boardId, name, yesterday, today, blockers? }` adds one standup for today. A second post from the same name on the same day is rejected with a 400 error.
- `POST /api/delete-post` with `{ boardId, postId, name }` deletes a post only when the name matches the author.

All validation and rules run server side in the Netlify Functions, never only in the browser.
