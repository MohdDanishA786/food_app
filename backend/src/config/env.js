const path = require('path');
const dotenv = require('dotenv');

const ROOT_DIR = path.resolve(__dirname, '../../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

function resolveFromRoot(targetPath, fallbackRelative) {
  const raw = targetPath || fallbackRelative;
  return path.isAbsolute(raw) ? raw : path.resolve(ROOT_DIR, raw);
}

const env = {
  rootDir: ROOT_DIR,
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/online_food_delivery',
  sqliteDbPath: resolveFromRoot(process.env.SQLITE_DB_PATH, './database/reporting.db'),
  schemaSqlPath: path.join(ROOT_DIR, 'database', 'schema.sql'),
  analyticsSqlPath: path.join(ROOT_DIR, 'database', 'analytics.sql'),
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
};

function requireJwtSecret() {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is required. Copy .env.example to .env and set JWT_SECRET.');
  }
  return env.jwtSecret;
}

module.exports = { env, requireJwtSecret };
