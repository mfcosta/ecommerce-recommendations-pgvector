import path from 'node:path';
import express from 'express';
import { PROJECT_ROOT } from './config.js';
import { createHealthRouter } from './routes/health.js';
import { createProductsRouter } from './routes/products.js';
import { createTrainingRouter } from './routes/training.js';
import { createUsersRouter } from './routes/users.js';

export function createApp({ pool, config }) {
    const app = express();

    app.use(express.json());

    app.use('/api/health', createHealthRouter(pool));
    app.use('/api/products', createProductsRouter(pool));
    app.use('/api/users', createUsersRouter(pool, config));
    app.use('/api/training-data', createTrainingRouter(pool, config));

    const publicDir = path.join(PROJECT_ROOT, 'src', 'public');
    app.use(express.static(publicDir));

    app.use('/api', (_req, res) => {
        res.status(404).json({ error: 'Rota de API não encontrada' });
    });

    app.use((err, _req, res, _next) => {
        console.error('[server] Erro na requisição:', err);
        res.status(err.status || 500).json({
            error: err.message || 'Erro interno no servidor',
        });
    });

    return app;
}
