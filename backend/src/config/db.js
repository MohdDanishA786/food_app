const mongoose = require('mongoose');
const { env } = require('./env');

async function connectMongo() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }
  await mongoose.connect(env.mongodbUri);
  return mongoose.connection;
}

async function disconnectMongo() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

module.exports = { connectMongo, disconnectMongo };
