import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

export function getConfig(env = process.env) {
    const pgHost = env.POSTGRES_HOST || 'postgres';
    const pgPort = Number(env.POSTGRES_PORT || 5432);
    const pgDb = env.POSTGRES_DB || 'recommender';
    const pgUser = env.POSTGRES_USER || 'recommender';
    const pgPassword = env.POSTGRES_PASSWORD || 'recommender_dev_pass';

    const databaseUrl =
        env.DATABASE_URL ||
        `postgresql://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPassword)}@${pgHost}:${pgPort}/${pgDb}`;

    return {
        port: Number(env.PORT || 3000),
        databaseUrl,
        topKDefault: Number(env.TOP_K_DEFAULT || 50),
        trainingMaxPairs: Number(env.TRAINING_MAX_PAIRS || 3000),
        trainingNegativesPerPositive: Number(env.TRAINING_NEGATIVES_PER_POSITIVE || 2),
        ingestZipPath: env.INGEST_ZIP_PATH || path.join(PROJECT_ROOT, 'archive.zip'),
        ingestMaxItems: Number(env.INGEST_MAX_ITEMS ?? 600),
        ingestMaxUsers: Number(env.INGEST_MAX_USERS ?? 120),
        ingestMinUserInteractions: Number(env.INGEST_MIN_USER_INTERACTIONS ?? 5),
        ingestForce: env.INGEST_FORCE === 'true',
    };
}
