use crate::core::{Config, Kind, Span};
use rusqlite::{params, Connection, Result};
use std::path::Path;

const KINDS: [Kind; 5] = [Kind::On, Kind::Active, Kind::Hands, Kind::App, Kind::Code];

pub fn open(path: &Path) -> Result<Connection> {
    let db = Connection::open(path)?;
    db.execute_batch(
        "PRAGMA journal_mode=WAL;
         CREATE TABLE IF NOT EXISTS span(id INTEGER PRIMARY KEY, kind INTEGER NOT NULL, app TEXT NOT NULL,
                                         start INTEGER NOT NULL, end INTEGER NOT NULL);
         CREATE INDEX IF NOT EXISTS span_end ON span(end);
         CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL);",
    )?;
    Ok(db)
}

/// Recent spans, plus the highest id in the whole table.
pub fn load(db: &Connection, since: i64) -> Result<(Vec<Span>, i64)> {
    let mut q = db.prepare("SELECT id, kind, app, start, end FROM span WHERE end >= ? ORDER BY id")?;
    let spans = q
        .query_map([since], |r| {
            Ok(Span {
                id: r.get(0)?,
                kind: KINDS[r.get::<_, usize>(1)?.min(4)],
                app: r.get(2)?,
                start: r.get(3)?,
                end: r.get(4)?,
                dirty: false,
            })
        })?
        .collect::<Result<_>>()?;
    let max = db.query_row("SELECT COALESCE(MAX(id), 0) FROM span", [], |r| r.get(0))?;
    Ok((spans, max))
}

pub fn save(db: &mut Connection, spans: &mut [Span]) -> Result<()> {
    let tx = db.transaction()?;
    for s in spans.iter().filter(|s| s.dirty) {
        tx.execute(
            "INSERT OR REPLACE INTO span VALUES (?, ?, ?, ?, ?)",
            params![s.id, s.kind as i64, s.app, s.start, s.end],
        )?;
    }
    tx.commit()?;
    spans.iter_mut().for_each(|s| s.dirty = false);
    Ok(())
}

pub fn load_config(db: &Connection) -> Config {
    db.query_row("SELECT json FROM config", [], |r| r.get::<_, String>(0))
        .ok()
        .and_then(|j| serde_json::from_str::<Config>(&j).ok())
        .unwrap_or_default()
        .sane()
}

pub fn save_config(db: &Connection, cfg: &Config) -> Result<()> {
    let json = serde_json::to_string(cfg).expect("config is plain data");
    db.execute("INSERT OR REPLACE INTO config VALUES (1, ?)", [json]).map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spans_and_config_survive_a_restart() {
        let mut db = open(Path::new(":memory:")).unwrap();
        let mut spans = vec![Span { id: 7, kind: Kind::App, app: "VS Code".into(), start: 10, end: 20, dirty: true }];
        save(&mut db, &mut spans).unwrap();
        spans[0].end = 30;
        spans[0].dirty = true;
        save(&mut db, &mut spans).unwrap();
        let (back, max) = load(&db, 25).unwrap();
        assert_eq!((back.len(), back[0].end, back[0].kind, max), (1, 30, Kind::App, 7));
        assert_eq!(load(&db, 31).unwrap().1, 7);

        save_config(&db, &Config { rest_min: 9, ..Default::default() }).unwrap();
        assert_eq!(load_config(&db).rest_min, 9);
    }
}
