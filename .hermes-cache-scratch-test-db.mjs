import { PrismaClient } from './src/generated/prisma-js/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
const adapter = new PrismaPg({ connectionString: 'postgresql://steeloxide@127.0.0.1:5433/steeloxide?schema=public' });
const db = new PrismaClient({ adapter });
try {
  const n = await db.session.count();
  console.log('OK session count =', n);
} catch (e) {
  console.error('FAIL message:', e.message);
  console.error('FAIL code:', e.code);
  process.exit(1);
} finally {
  await db.$disconnect();
}
