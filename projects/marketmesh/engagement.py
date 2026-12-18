import secrets
import sqlite3
import re
from contextlib import closing
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo


class Engagement:
    def __init__(self, path, markets):
        self.path = Path(path)
        self.markets = set(markets)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self.connect()) as database, database:
            database.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS likes (
                    market TEXT NOT NULL, visitor TEXT NOT NULL,
                    PRIMARY KEY (market, visitor));
                CREATE TABLE IF NOT EXISTS views (
                    market TEXT NOT NULL, visitor TEXT NOT NULL, day TEXT NOT NULL,
                    PRIMARY KEY (market, visitor, day));
                CREATE TABLE IF NOT EXISTS site_visitors (
                    visitor TEXT PRIMARY KEY, first_seen TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS view_events (
                    event_id TEXT PRIMARY KEY, visitor TEXT NOT NULL,
                    market TEXT, kind TEXT NOT NULL, day TEXT NOT NULL);
                CREATE INDEX IF NOT EXISTS view_events_market ON view_events(market);
            """)
            database.execute("INSERT OR IGNORE INTO metadata VALUES ('secret', ?)", (secrets.token_hex(32),))
            self.secret = database.execute("SELECT value FROM metadata WHERE key='secret'").fetchone()[0].encode()
            database.execute("INSERT OR IGNORE INTO metadata VALUES ('site_visitors_since', ?)",
                             (datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat(),))
            database.execute("INSERT OR IGNORE INTO metadata VALUES ('site_views_since', ?)",
                             (datetime.now(ZoneInfo("Asia/Seoul")).date().isoformat(),))

    def site_views(self):
        with closing(self.connect()) as database:
            count, visits = database.execute("""SELECT COUNT(*),
                COUNT(CASE WHEN kind='page' THEN 1 END) FROM view_events""").fetchone()
            since = database.execute("SELECT value FROM metadata WHERE key='site_views_since'").fetchone()[0]
        return {"views": count, "visits": visits, "visitBasis": "page_load",
                "since": since, "basis": "page_and_click"}

    def record_events(self, visitor, events, day):
        if not isinstance(events, list) or not 1 <= len(events) <= 20:
            raise ValueError("Provide 1–20 view events")
        rows = []
        for event in events:
            if not isinstance(event, dict) or not isinstance(event.get("id"), str) or not re.fullmatch(r"[a-f0-9-]{32,64}", event["id"]):
                raise ValueError("Invalid event ID")
            if event.get("kind") not in ("page", "click"):
                raise ValueError("Invalid event kind")
            market = event.get("market")
            if market is not None:
                if not isinstance(market, str):
                    raise ValueError("Invalid market")
                self.validate(market)
            rows.append((event["id"], visitor, market, event["kind"], day))
        with closing(self.connect()) as database, database:
            database.executemany("""INSERT INTO view_events VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(event_id) DO UPDATE SET market=excluded.market
                WHERE view_events.visitor=excluded.visitor
                    AND view_events.kind='page' AND excluded.kind='page'
                    AND view_events.market IS NULL AND excluded.market IS NOT NULL
            """, rows)
        result = self.site_views()
        result["markets"] = {market: self.stats(market, visitor) for market in {row[2] for row in rows} if market}
        return result

    def site_stats(self):
        with closing(self.connect()) as database:
            count = database.execute("SELECT COUNT(*) FROM site_visitors").fetchone()[0]
            since = database.execute("SELECT value FROM metadata WHERE key='site_visitors_since'").fetchone()[0]
        return {"visitors": count, "since": since, "basis": "browser"}

    def site_visit(self, visitor, day):
        with closing(self.connect()) as database, database:
            database.execute("INSERT OR IGNORE INTO site_visitors VALUES (?, ?)", (visitor, day))
        return self.site_stats()

    def connect(self):
        return sqlite3.connect(self.path, timeout=10)

    def validate(self, market):
        if market not in self.markets:
            raise KeyError(market)

    def stats(self, market, visitor=None):
        self.validate(market)
        with closing(self.connect()) as database:
            counts = database.execute("""SELECT
                (SELECT COUNT(*) FROM views WHERE market=?) +
                (SELECT COUNT(*) FROM view_events WHERE market=?),
                (SELECT COUNT(*) FROM likes WHERE market=?),
                EXISTS(SELECT 1 FROM likes WHERE market=? AND visitor=?)
            """, (market, market, market, market, visitor)).fetchone()
        return {"views": counts[0], "likes": counts[1], "liked": bool(counts[2])}

    def view(self, market, visitor, day):
        self.validate(market)
        with closing(self.connect()) as database, database:
            database.execute("INSERT OR IGNORE INTO views VALUES (?, ?, ?)", (market, visitor, day))
        return self.stats(market, visitor)

    def like(self, market, visitor, liked):
        self.validate(market)
        if type(liked) is not bool:
            raise ValueError("liked must be a boolean")
        with closing(self.connect()) as database, database:
            if liked:
                database.execute("INSERT OR IGNORE INTO likes VALUES (?, ?)", (market, visitor))
            else:
                database.execute("DELETE FROM likes WHERE market=? AND visitor=?", (market, visitor))
        return self.stats(market, visitor)
