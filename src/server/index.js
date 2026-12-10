import { createApp } from './app.js';
import { getConfig } from './config.js';
import { createPool, ensureSchema, waitForDatabase } from './db.js';

async function start() {
    const config = getConfig();
    const pool = createPool(config);

    console.log('[server] Conectando ao PostgreSQL + pgvector...');
    await waitForDatabase(pool, { retries: 30, delayMs: 2000 });
    await ensureSchema(pool);

    const app = createApp({ pool, config });
    const server = app.listen(config.port, '0.0.0.0', () => {
        console.log(`[server] Aplicação ouvindo em http://0.0.0.0:${config.port}`);
    });

    const shutdown = async (signal) => {
        console.log(`[server] Recebido ${signal}, encerrando...`);
        server.close(async () => {
            await pool.end();
            process.exit(0);
        });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
    console.error('[server] Falha ao iniciar servidor:', err);
    process.exit(1);
});
