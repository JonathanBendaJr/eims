import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import { env } from './config/env';
import routes from './routes/index';
import { errorHandler, notFound } from './middleware/errorHandler';
import logger from './utils/logger';
import rateLimit from 'express-rate-limit';

export function createApp() {
  const app = express();

  // Security middleware
  app.use(helmet({
    contentSecurityPolicy: false, // Frontend handles CSP
  }));

  app.use(cors({
    origin: [env.FRONTEND_URL, 'http://localhost:5173', 'http://localhost:3000'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));

  // General rate limiting
  app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('combined', {
      stream: { write: (msg: string) => logger.info(msg.trim()) },
    }));
  }

  // Health check (also available at /api/health for convenience)
  const healthHandler = (_: express.Request, res: express.Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString(), service: env.APP_SHORT_NAME });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  app.use('/api', routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export function createHttpServer() {
  const app = createApp();
  const httpServer = createServer(app);

  const io = new SocketServer(httpServer, {
    cors: {
      origin: [env.FRONTEND_URL, 'http://localhost:5173', 'http://localhost:3000'],
      credentials: true,
    },
    path: '/ws',
  });

  // Store io reference for broadcast
  (global as any).__io = io;

  io.on('connection', (socket) => {
    logger.debug('Socket connected', { id: socket.id });

    socket.on('subscribe:monitoring', () => {
      socket.join('monitoring');
    });

    socket.on('disconnect', () => {
      logger.debug('Socket disconnected', { id: socket.id });
    });
  });

  return { httpServer, io };
}

export function broadcastMonitoringUpdate(data: any) {
  const io: SocketServer | undefined = (global as any).__io;
  if (io) {
    io.to('monitoring').emit('monitoring:update', data);
  }
}

export function broadcastStatusChange(data: {
  resourceId: string;
  resourceName: string;
  resourceType: string;
  previousStatus: string;
  newStatus: string;
}) {
  const io: SocketServer | undefined = (global as any).__io;
  if (io) {
    io.to('monitoring').emit('resource:status_change', { ...data, timestamp: new Date().toISOString() });
  }
}
