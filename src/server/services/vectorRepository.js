import {
    VECTOR_DIMENSION,
    encodeUserVector,
    parsePgVector,
    toPgVector,
} from '../../shared/featureEncoder.js';

function mapProductRow(row) {
    return {
        id: row.id,
        title: row.title,
        category: row.category,
        topOccasion: row.top_occasion,
        dominantFit: row.dominant_fit,
        avgRating: Number(row.avg_rating),
        avgSize: Number(row.avg_size),
        avgAge: Number(row.avg_age),
        reviewCount: Number(row.review_count),
        sampleReview: row.sample_review,
    };
}

function createMulberry32(seed) {
    let state = seed >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export async function getHealth(pool) {
    const [extRes, countsRes] = await Promise.all([
        pool.query("SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS has_vector"),
        pool.query(`
            SELECT
                (SELECT COUNT(*)::int FROM products) AS products_count,
                (SELECT COUNT(*)::int FROM users) AS users_count,
                (SELECT COUNT(*)::int FROM user_interactions) AS interactions_count
        `),
    ]);

    const counts = countsRes.rows[0];
    return {
        status: 'ok',
        database: 'connected',
        vectorExtension: Boolean(extRes.rows[0]?.has_vector),
        vectorDimension: VECTOR_DIMENSION,
        productsCount: counts.products_count,
        usersCount: counts.users_count,
        interactionsCount: counts.interactions_count,
    };
}

export async function listProducts(pool, { page = 1, limit = 24, category = '' } = {}) {
    const safePage = Math.max(1, Number(page) || 1);
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 24));
    const offset = (safePage - 1) * safeLimit;
    const cleanCategory = typeof category === 'string' ? category.trim().toLowerCase() : '';

    const whereClause = cleanCategory ? 'WHERE category = $1' : '';
    const countParams = cleanCategory ? [cleanCategory] : [];
    const listParams = cleanCategory
        ? [cleanCategory, safeLimit, offset]
        : [safeLimit, offset];

    const listQuery = cleanCategory
        ? `SELECT id, title, category, top_occasion, dominant_fit, avg_rating, avg_size, avg_age, review_count, sample_review
           FROM products ${whereClause}
           ORDER BY review_count DESC, id ASC
           LIMIT $2 OFFSET $3`
        : `SELECT id, title, category, top_occasion, dominant_fit, avg_rating, avg_size, avg_age, review_count, sample_review
           FROM products
           ORDER BY review_count DESC, id ASC
           LIMIT $1 OFFSET $2`;

    const [totalRes, rowsRes, catsRes] = await Promise.all([
        pool.query(`SELECT COUNT(*)::int AS total FROM products ${whereClause}`, countParams),
        pool.query(listQuery, listParams),
        pool.query('SELECT DISTINCT category FROM products ORDER BY category ASC'),
    ]);

    const total = totalRes.rows[0]?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / safeLimit));

    return {
        items: rowsRes.rows.map(mapProductRow),
        page: safePage,
        limit: safeLimit,
        total,
        totalPages,
        categories: catsRes.rows.map((r) => r.category),
    };
}

export async function listUsers(pool) {
    const [usersRes, interactionsRes] = await Promise.all([
        pool.query(`
            SELECT u.id, u.name, u.age, u.body_type, u.is_demo,
                   COUNT(ui.product_id)::int AS purchase_count
            FROM users u
            LEFT JOIN user_interactions ui ON ui.user_id = u.id
            GROUP BY u.id
            ORDER BY u.is_demo DESC, purchase_count DESC, u.id ASC
        `),
        pool.query(`
            SELECT ui.user_id, p.id, p.title, p.category, p.top_occasion, p.dominant_fit,
                   p.avg_rating, p.avg_size, p.avg_age, p.review_count, p.sample_review
            FROM user_interactions ui
            JOIN products p ON p.id = ui.product_id
            ORDER BY ui.created_at DESC, p.id ASC
        `),
    ]);

    const purchasesByUser = new Map();
    for (const row of interactionsRes.rows) {
        if (!purchasesByUser.has(row.user_id)) {
            purchasesByUser.set(row.user_id, []);
        }
        purchasesByUser.get(row.user_id).push(mapProductRow(row));
    }

    return usersRes.rows.map((u) => ({
        id: u.id,
        name: u.name,
        age: Number(u.age),
        bodyType: u.body_type,
        isDemo: Boolean(u.is_demo),
        purchases: purchasesByUser.get(u.id) || [],
    }));
}

export async function getUserById(pool, userId) {
    const userRes = await pool.query(
        'SELECT id, name, age, body_type, is_demo FROM users WHERE id = $1',
        [userId]
    );
    if (userRes.rows.length === 0) {
        return null;
    }

    const u = userRes.rows[0];
    const purchasesRes = await pool.query(
        `SELECT p.id, p.title, p.category, p.top_occasion, p.dominant_fit,
                p.avg_rating, p.avg_size, p.avg_age, p.review_count, p.sample_review
         FROM user_interactions ui
         JOIN products p ON p.id = ui.product_id
         WHERE ui.user_id = $1
         ORDER BY ui.created_at DESC, p.id ASC`,
        [userId]
    );

    return {
        id: u.id,
        name: u.name,
        age: Number(u.age),
        bodyType: u.body_type,
        isDemo: Boolean(u.is_demo),
        purchases: purchasesRes.rows.map(mapProductRow),
    };
}

async function recomputeUserEmbedding(client, userRow) {
    const vectorsRes = await client.query(
        `SELECT p.embedding::text AS embedding_text
         FROM user_interactions ui
         JOIN products p ON p.id = ui.product_id
         WHERE ui.user_id = $1`,
        [userRow.id]
    );

    const purchasedVectors = vectorsRes.rows.map((r) => parsePgVector(r.embedding_text));
    const newVector = encodeUserVector(userRow, purchasedVectors);

    await client.query(
        'UPDATE users SET embedding = $2::vector WHERE id = $1',
        [userRow.id, toPgVector(newVector)]
    );
    return newVector;
}

export async function addPurchase(pool, userId, productId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const userRes = await client.query(
            'SELECT id, name, age, body_type, is_demo FROM users WHERE id = $1',
            [userId]
        );
        if (userRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return { error: 'Usuário não encontrado', status: 404 };
        }

        const prodRes = await client.query(
            'SELECT id, top_occasion, dominant_fit, avg_rating FROM products WHERE id = $1',
            [productId]
        );
        if (prodRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return { error: 'Produto não encontrado', status: 404 };
        }

        const prod = prodRes.rows[0];
        await client.query(
            `INSERT INTO user_interactions (user_id, product_id, rating, fit, rented_for)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, product_id) DO NOTHING`,
            [userId, productId, prod.avg_rating, prod.dominant_fit, prod.top_occasion]
        );

        await recomputeUserEmbedding(client, userRes.rows[0]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }

    return { user: await getUserById(pool, userId) };
}

export async function removePurchase(pool, userId, productId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const userRes = await client.query(
            'SELECT id, name, age, body_type, is_demo FROM users WHERE id = $1',
            [userId]
        );
        if (userRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return { error: 'Usuário não encontrado', status: 404 };
        }

        await client.query(
            'DELETE FROM user_interactions WHERE user_id = $1 AND product_id = $2',
            [userId, productId]
        );

        await recomputeUserEmbedding(client, userRes.rows[0]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }

    return { user: await getUserById(pool, userId) };
}

/**
 * Busca ANN Top-K candidatos no pgvector passando o vetor do usuário como literal ($1::vector)
 * para garantir uso do índice HNSW.
 */
export async function findTopKCandidates(pool, userId, { k = 50, excludePurchased = true } = {}) {
    const safeK = Math.min(200, Math.max(1, Number(k) || 50));

    const userRes = await pool.query(
        'SELECT id, embedding::text AS embedding_text FROM users WHERE id = $1',
        [userId]
    );
    if (userRes.rows.length === 0) {
        return null;
    }

    const userVectorText = userRes.rows[0].embedding_text;
    const userVector = parsePgVector(userVectorText);

    const purchasedRes = await pool.query(
        'SELECT product_id FROM user_interactions WHERE user_id = $1',
        [userId]
    );
    const purchasedIds = purchasedRes.rows.map((r) => r.product_id);

    const candidatesRes = await pool.query(
        `SELECT p.id, p.title, p.category, p.top_occasion, p.dominant_fit,
                p.avg_rating, p.avg_size, p.avg_age, p.review_count, p.sample_review,
                p.embedding::text AS embedding_text,
                (1 - (p.embedding <=> $1::vector)) AS vector_similarity
         FROM products p
         WHERE ($3::boolean = false OR NOT (p.id = ANY($2::text[])))
         ORDER BY p.embedding <=> $1::vector ASC
         LIMIT $4`,
        [userVectorText, purchasedIds, Boolean(excludePurchased && purchasedIds.length > 0), safeK]
    );

    const candidates = candidatesRes.rows.map((row) => ({
        ...mapProductRow(row),
        vectorSimilarity: Number(Number(row.vector_similarity).toFixed(4)),
        embedding: parsePgVector(row.embedding_text),
    }));

    return {
        userId,
        vectorDimension: VECTOR_DIMENSION,
        userVector,
        candidates,
    };
}

/**
 * Monta dataset balanceado (positivos + negativos amostrados) a partir dos vetores no Postgres
 * para treinamento da rede neural TensorFlow.js no Web Worker.
 */
export async function buildTrainingData(pool, { maxPairs = 3000, negativesPerPositive = 2 } = {}) {
    const [usersRes, interactionsRes, productsRes] = await Promise.all([
        pool.query(`
            SELECT u.id, u.embedding::text AS embedding_text
            FROM users u
            WHERE EXISTS (SELECT 1 FROM user_interactions ui WHERE ui.user_id = u.id)
            ORDER BY u.id ASC
        `),
        pool.query('SELECT user_id, product_id FROM user_interactions ORDER BY user_id ASC, product_id ASC'),
        pool.query('SELECT id, embedding::text AS embedding_text FROM products ORDER BY id ASC'),
    ]);

    const userVectors = new Map(
        usersRes.rows.map((r) => [r.id, parsePgVector(r.embedding_text)])
    );
    const productList = productsRes.rows.map((r) => ({
        id: r.id,
        vector: parsePgVector(r.embedding_text),
    }));
    const productVectors = new Map(productList.map((p) => [p.id, p.vector]));

    const userPositives = new Map();
    for (const row of interactionsRes.rows) {
        if (!userVectors.has(row.user_id) || !productVectors.has(row.product_id)) continue;
        if (!userPositives.has(row.user_id)) {
            userPositives.set(row.user_id, new Set());
        }
        userPositives.get(row.user_id).add(row.product_id);
    }

    const xs = [];
    const ys = [];
    const rng = createMulberry32(42);

    const maxPositiveBudget = Math.max(1, Math.floor(maxPairs / (1 + negativesPerPositive)));
    const allPositivePairs = [];

    for (const [userId, prodSet] of userPositives.entries()) {
        for (const productId of prodSet) {
            allPositivePairs.push({ userId, productId });
        }
    }

    // Embaralhamento determinístico para distribuir vários usuários dentro do orçamento
    for (let i = allPositivePairs.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rng() * (i + 1));
        [allPositivePairs[i], allPositivePairs[j]] = [allPositivePairs[j], allPositivePairs[i]];
    }

    const selectedPositives = allPositivePairs.slice(0, maxPositiveBudget);
    let positivesCount = 0;
    let negativesCount = 0;

    for (const { userId, productId } of selectedPositives) {
        const uVec = userVectors.get(userId);
        const pVec = productVectors.get(productId);
        if (!uVec || !pVec) continue;

        xs.push([...uVec, ...pVec]);
        ys.push(1);
        positivesCount += 1;

        const purchasedSet = userPositives.get(userId);
        let sampledNegs = 0;
        let attempts = 0;
        const maxAttempts = negativesPerPositive * 10;

        while (sampledNegs < negativesPerPositive && attempts < maxAttempts && productList.length > 0) {
            attempts += 1;
            const candidate = productList[Math.floor(rng() * productList.length)];
            if (purchasedSet.has(candidate.id)) continue;

            xs.push([...uVec, ...candidate.vector]);
            ys.push(0);
            sampledNegs += 1;
            negativesCount += 1;
        }
    }

    return {
        vectorDimension: VECTOR_DIMENSION,
        inputDimension: VECTOR_DIMENSION * 2,
        xs,
        ys,
        stats: {
            usersCount: userPositives.size,
            positives: positivesCount,
            negatives: negativesCount,
            totalPairs: xs.length,
        },
    };
}
