/**
 * Prisma client singleton
 */
const { PrismaClient } = require('@prisma/client');

let client = null;

function getDb() {
  if (!client) client = new PrismaClient();
  return client;
}

async function disconnectDb() {
  if (client) {
    await client.$disconnect();
    client = null;
  }
}

module.exports = { getDb, disconnectDb };
