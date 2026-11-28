import { PrismaClient } from '@prisma/client';
import { env } from './env';

process.env.DATABASE_URL = env.DATABASE_URL;

const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export default prisma;
