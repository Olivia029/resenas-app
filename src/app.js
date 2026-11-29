import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import yamljs from 'yamljs';

import authRoutes from './routes/auth.routes.js';
import itemsRoutes from './routes/items.routes.js';
import reviewsRoutes from './routes/reviews.routes.js';
import usersRoutes from './routes/users.routes.js';
import { notFound, errorHandler } from './middlewares/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.disable('x-powered-by');
// Detrás de un proxy inverso (NGINX, etc.) hace falta para que el rate limit vea la IP real
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

// Cabeceras de seguridad: CSP, X-Frame-Options, nosniff...
// "upgrade-insecure-requests" y HSTS solo tienen sentido (y no rompen nada) cuando se sirve por HTTPS.
const useHttps = process.env.COOKIE_SECURE === 'true';
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'img-src': ["'self'", 'data:', 'https:'],
        'upgrade-insecure-requests': useHttps ? [] : null,
      },
    },
    strictTransportSecurity: useHttps,
  }),
);

// CORS: por defecto la API solo acepta peticiones del mismo origen (el frontend se sirve desde
// este mismo servidor, así que no hace falta nada). Para permitir otro origen, lista sus URLs
// separadas por comas en CORS_ORIGINS (p. ej. http://localhost:5173). Nunca se usa "*" porque
// la API trabaja con cookies (credentials).
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(
  '/api',
  cors({
    origin: allowedOrigins.length ? allowedOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type'],
    maxAge: 600,
  }),
);

// Límite general de peticiones a la API por IP (protege frente a abusos y scraping).
// El de /auth es más estricto (ver routes/auth.routes.js).
app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.API_RATE_LIMIT) || 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { data: null, message: null, error: { code: 429, message: 'Demasiadas peticiones, inténtalo más tarde' } },
  }),
);

app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '10kb' })); // solo application/json y con tamaño limitado
app.use(cookieParser());

// Documentación de la API (Swagger UI)
const openapi = yamljs.load(path.join(__dirname, '..', 'openapi.yaml'));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));

// Healthcheck para Docker / orquestadores
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// API REST versionada
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/items', itemsRoutes);
app.use('/api/v1/reviews', reviewsRoutes);
app.use('/api/v1/users', usersRoutes);
app.use('/api', notFound);

// Frontend estático
app.use(express.static(path.join(__dirname, '..', 'public')));

app.use(errorHandler);

export default app;
