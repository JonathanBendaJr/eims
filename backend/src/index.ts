import './polyfills'; // must be first — patches Promise.withResolvers for Node.js < 22

import dotenv from 'dotenv';
dotenv.config();

import { createHttpServer } from './app';
import { startMonitoringEngine } from './services/monitoring/monitoringEngine';
import prisma from './config/database';
import { env } from './config/env';
import logger from './utils/logger';
import fs from 'fs';

// Ensure logs directory exists
if (!fs.existsSync('logs')) {
  fs.mkdirSync('logs', { recursive: true });
}

async function main() {
  try {
    // Test database connection
    await prisma.$connect();
    logger.info('Database connected successfully');

    // Start HTTP server + Socket.IO
    const { httpServer } = createHttpServer();

    httpServer.listen(env.PORT, () => {
      logger.info(`EIMS Backend running on port ${env.PORT} [${env.NODE_ENV}]`);
      logger.info(`API: http://localhost:${env.PORT}/api`);
      logger.info(`Health: http://localhost:${env.PORT}/health`);
    });

    // Start monitoring engine
    startMonitoringEngine();

    // Graceful shutdown
    const shutdown = async (signal: string) => {
      logger.info(`${signal} received, shutting down...`);
      const { stopMonitoringEngine } = await import('./services/monitoring/monitoringEngine');
      stopMonitoringEngine();
      await prisma.$disconnect();
      httpServer.close(() => {
        logger.info('Server closed');
        process.exit(0);
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err: any) {
    logger.error('Failed to start EIMS', { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

main();
