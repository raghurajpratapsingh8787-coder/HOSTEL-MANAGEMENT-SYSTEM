import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { dbStore } from './server/db/store';
import {
  ACCESS_COOKIE,
  apiRateLimiter,
  csrfProtection,
  registerSocketServer,
  sanitizeBodyAndQuery,
  verifyAccessToken,
} from './server/middleware/security';
import authRoutes from './server/routes/auth';
import hostelRoutes from './server/routes/hostels';
import studentRoutes from './server/routes/students';
import feeRoutes from './server/routes/fees';
import opsRoutes from './server/routes/operations';

async function bootstrap() {
  await dbStore.connectMongoIfConfigured();

  const app = express();
  const server = http.createServer(app);
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  // Helmet security headers (iframe-compatible for AI Studio preview)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      frameguard: false,
      crossOriginEmbedderPolicy: false,
    })
  );

  // Strict CORS allowlist (never wildcard * with credentials or blanket third-party domains)
  const allowedOrigins = new Set(
    [
      process.env.APP_URL,
      process.env.CORS_ORIGIN,
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]
      .filter(Boolean)
      .map((u) => {
        try {
          return new URL(u as string).origin;
        } catch {
          return u as string;
        }
      })
  );

  const isAllowedOrigin = (origin: string | undefined, requestHost?: string): boolean => {
    if (!origin) return true;
    if (allowedOrigins.has(origin)) return true;
    if (requestHost) {
      try {
        if (new URL(origin).host === requestHost) return true;
      } catch {
        return false;
      }
    }
    return false;
  };

  app.use((req, res, next) => {
    const reqHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin, reqHost)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not permitted by CORS policy'));
      },
      credentials: true,
    })(req, res, next);
  });

  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(sanitizeBodyAndQuery);

  // Socket.IO attached to the same HTTP server on port 3000
  const io = new SocketIOServer(server, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        if (isAllowedOrigin(origin)) {
          cb(null, true);
        } else {
          cb(new Error('Socket origin blocked'));
        }
      },
      credentials: true,
    },
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      const reqHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
      if (isAllowedOrigin(origin, reqHost)) {
        cb(null, true);
      } else {
        cb('Socket origin blocked', false);
      }
    },
  });

  io.use((socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token as string | undefined;
      let token = authToken;
      if (!token && socket.handshake.headers.cookie) {
        const match = socket.handshake.headers.cookie
          .split(';')
          .map((c) => c.trim())
          .find((c) => c.startsWith(`${ACCESS_COOKIE}=`));
        if (match) token = decodeURIComponent(match.slice(ACCESS_COOKIE.length + 1));
      }
      if (!token) return next(new Error('Unauthorized socket'));
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      socket.data.role = payload.role;
      next();
    } catch {
      next(new Error('Invalid socket token'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId as string;
    const role = socket.data.role as string;
    if (userId) socket.join(`user:${userId}`);
    if (role) socket.join(`role:${role}`);
  });

  registerSocketServer(io);

  // API Routes
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'AegisDorm Hostel Management API',
      database: dbStore.isMongoConnected() ? 'mongodb_atlas' : 'local_transactional',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', apiRateLimiter, csrfProtection);
  app.use('/api/auth', authRoutes);
  app.use('/api/hostels', hostelRoutes);
  app.use('/api/students', studentRoutes);
  app.use('/api/fees', feeRoutes);
  app.use('/api/ops', opsRoutes);

  // Safe API error handler (never leaks stack traces)
  app.use('/api', (err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[API Error]', err.message);
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`AegisDorm Hostel Management Server running at http://localhost:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start AegisDorm server:', err);
  process.exit(1);
});
