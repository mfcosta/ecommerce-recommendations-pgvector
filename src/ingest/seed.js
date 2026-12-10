import { getConfig } from '../server/config.js';
import { createPool, ensureSchema, waitForDatabase } from '../server/db.js';
import { VECTOR_DIMENSION, toPgVector } from '../shared/featureEncoder.js';
import { DEFAULT_ENTRY_NAME, openZipEntryStream, parseRentTheRunwayStream } from './datasetParser.js';

const BATCH_SIZE = 200;

async function insertProductsInBatches(client, products) {
    for (let i = 0; i < products.length; i += BATCH_SIZE) {
        const batch = products.slice(i, i + BATCH_SIZE);
        const values = [];
        const placeholders = batch.map((p, idx) => {
            const base = idx * 11;
            values.push(
                p.id,
                p.title,
                p.category,
                p.topOccasion,
                p.dominantFit,
                p.avgRating,
                p.avgSize,
                p.avgAge,
                p.reviewCount,
                p.sampleReview,
                toPgVector(p.embedding)
            );
            return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}::vector)`;
        });

        await client.query(
            `INSERT INTO products (
                id, title, category, top_occasion, dominant_fit,
                avg_rating, avg_size, avg_age, review_count, sample_review, embedding
            ) VALUES ${placeholders.join(', ')}
            ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                category = EXCLUDED.category,
                top_occasion = EXCLUDED.top_occasion,
                dominant_fit = EXCLUDED.dominant_fit,
                avg_rating = EXCLUDED.avg_rating,
                avg_size = EXCLUDED.avg_size,
                avg_age = EXCLUDED.avg_age,
                review_count = EXCLUDED.review_count,
                sample_review = EXCLUDED.sample_review,
                embedding = EXCLUDED.embedding`,
            values
        );
    }
}

async function insertUsersInBatches(client, users) {
    for (let i = 0; i < users.length; i += BATCH_SIZE) {
        const batch = users.slice(i, i + BATCH_SIZE);
        const values = [];
        const placeholders = batch.map((u, idx) => {
            const base = idx * 6;
            values.push(
                u.id,
                u.name,
                u.age,
                u.bodyType,
                u.isDemo,
                toPgVector(u.embedding)
            );
            return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}::vector)`;
        });

        await client.query(
            `INSERT INTO users (id, name, age, body_type, is_demo, embedding)
            VALUES ${placeholders.join(', ')}
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                age = EXCLUDED.age,
                body_type = EXCLUDED.body_type,
                is_demo = EXCLUDED.is_demo,
                embedding = EXCLUDED.embedding`,
            values
        );
    }
}

async function insertInteractionsInBatches(client, interactions) {
    for (let i = 0; i < interactions.length; i += BATCH_SIZE) {
        const batch = interactions.slice(i, i + BATCH_SIZE);
        const values = [];
        const placeholders = batch.map((inter, idx) => {
            const base = idx * 5;
            values.push(
                inter.userId,
                inter.productId,
                inter.rating,
                inter.fit,
                inter.rentedFor
            );
            return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`;
        });

        await client.query(
            `INSERT INTO user_interactions (user_id, product_id, rating, fit, rented_for)
            VALUES ${placeholders.join(', ')}
            ON CONFLICT (user_id, product_id) DO NOTHING`,
            values
        );
    }
}

async function main() {
    const startedAt = Date.now();
    const config = getConfig();
    const pool = createPool(config);

    try {
        console.log('[ingest] Aguardando PostgreSQL + pgvector ficar disponível...');
        await waitForDatabase(pool, { retries: 30, delayMs: 2000 });
        await ensureSchema(pool);

        const countRes = await pool.query('SELECT COUNT(*)::int AS count FROM products');
        const existingProducts = countRes.rows[0]?.count ?? 0;

        if (existingProducts > 0 && !config.ingestForce) {
            console.log(
                `[ingest] Banco já contém ${existingProducts} produtos e INGEST_FORCE!=true. Nenhuma alteração feita (idempotente).`
            );
            return;
        }

        console.log(
            `[ingest] Lendo '${DEFAULT_ENTRY_NAME}' de '${config.ingestZipPath}' (maxItems=${config.ingestMaxItems}, maxUsers=${config.ingestMaxUsers}, minInteractions=${config.ingestMinUserInteractions})...`
        );

        const entryStream = await openZipEntryStream(config.ingestZipPath, DEFAULT_ENTRY_NAME);
        const parsed = await parseRentTheRunwayStream(entryStream, {
            maxItems: config.ingestMaxItems,
            maxUsers: config.ingestMaxUsers,
            minUserInteractions: config.ingestMinUserInteractions,
        });

        console.log('[ingest] Estatísticas do dataset:', JSON.stringify(parsed.stats));

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            if (config.ingestForce) {
                console.log('[ingest] INGEST_FORCE=true: limpando tabelas existentes...');
                await client.query('TRUNCATE user_interactions, users, products');
            }
            await insertProductsInBatches(client, parsed.products);
            await insertUsersInBatches(client, parsed.users);
            await insertInteractionsInBatches(client, parsed.interactions);
            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }

        const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
        console.log(
            `[ingest] Concluído em ${elapsedSec}s: ${parsed.products.length} produtos, ${parsed.users.length} usuários, ${parsed.interactions.length} interações (dimensão=${VECTOR_DIMENSION}).`
        );
    } finally {
        await pool.end();
    }
}

main().catch((err) => {
    console.error('[ingest] Erro fatal na ingestão:', err);
    process.exit(1);
});
