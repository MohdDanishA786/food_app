const { env, requireJwtSecret } = require('./config/env');
const { connectMongo } = require('./config/db');
const { app } = require('./app');

async function start() {
  requireJwtSecret();
  await connectMongo();
  console.log(`Connected to MongoDB: ${env.mongodbUri}`);

  app.listen(env.port, () => {
    console.log(`Backend server listening on http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start backend server:', err);
  process.exit(1);
});
