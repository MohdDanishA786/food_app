const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const { env } = require('../config/env');

function parseAnalyticsQueries(sqlText) {
  const blocks = sqlText.split(/(?=^-- Q\d{2}\b)/m).filter((b) => /^-- Q\d{2}\b/.test(b.trim()));
  return blocks.map((block) => {
    const lines = block.trim().split(/\r?\n/);
    const idMatch = lines[0].match(/^-- (Q\d{2})/);
    const qLine = lines.find((l) => l.startsWith('-- Business Question:'));
    const title = qLine ? qLine.replace('-- Business Question:', '').trim() : lines[0];
    const sql = lines
      .filter((l) => !l.trim().startsWith('--'))
      .join('\n')
      .trim();
    return {
      id: idMatch ? idMatch[1] : 'UNKNOWN',
      title,
      sql,
    };
  });
}

function main() {
  if (!fs.existsSync(env.sqliteDbPath)) {
    throw new Error(`SQLite database not found at ${env.sqliteDbPath}. Run "npm run export-sqlite" first.`);
  }

  const sqlText = fs.readFileSync(env.analyticsSqlPath, 'utf8');
  const queries = parseAnalyticsQueries(sqlText);

  if (queries.length !== 18) {
    throw new Error(`Expected 18 queries in analytics.sql, found ${queries.length}`);
  }

  const db = new DatabaseSync(env.sqliteDbPath, { readOnly: true });
  db.exec('PRAGMA foreign_keys = ON;');

  try {
    for (const q of queries) {
      const rows = db.prepare(q.sql).all();
      console.log(`\n=== ${q.id}: ${q.title} (${rows.length} row(s)) ===`);
      if (rows.length > 0) {
        console.table(rows.slice(0, 8));
        if (rows.length > 8) {
          console.log(`... (${rows.length - 8} more row(s))`);
        }
      }
    }
    console.log('\nAll 18 SQL analytics queries executed successfully.');
  } finally {
    db.close();
  }
}

main();
