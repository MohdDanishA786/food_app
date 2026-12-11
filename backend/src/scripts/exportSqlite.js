const { connectMongo, disconnectMongo } = require('../config/db');
const { exportMongoToSqlite } = require('../services/exportService');

async function main() {
  await connectMongo();
  try {
    const result = await exportMongoToSqlite();
    console.log('SQLite export completed atomically:');
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await disconnectMongo();
  }
}

main().catch((err) => {
  console.error('SQLite export failed (previous snapshot preserved if it existed):', err);
  process.exit(1);
});
