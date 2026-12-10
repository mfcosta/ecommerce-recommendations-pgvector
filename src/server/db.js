import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { PROJECT_ROOT } from './config.js';

const { Pool } = pg;

export function createPool(config) {
    return new Pool({
        connectionString: config.databaseUrl,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 5000,
    });
}

export async function waitForDatabase(pool, { retries = 30, delayMs = 2000 } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= retries; attempt += 1) {
        try {
            await pool.query('SELECT 1');
            return;
        } catch (err) {
            lastError = err;
            console.log(`[db] Aguardando PostgreSQL (${attempt}/${retries}): ${err.message}`);
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
    }
    throw lastError;
}

export async function ensureSchema(pool) {
    const schemaPath = path.join(PROJECT_ROOT, 'db', 'init.sql');
    const sql = await fs.readFile(schemaPath, 'utf8');
    await pool.query(sql);
}
