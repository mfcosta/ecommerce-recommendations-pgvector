import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../../src/server/app.js';
import { getConfig } from '../../src/server/config.js';
import { createPool } from '../../src/server/db.js';
import { VECTOR_DIMENSION } from '../../src/shared/featureEncoder.js';

let server;
let baseUrl;
let pool;

test.before(async () => {
    const config = getConfig();
    pool = createPool(config);
    const app = createApp({ pool, config });

    await new Promise((resolve) => {
        server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
        });
    });
});

test.after(async () => {
    if (server) {
        await new Promise((resolve) => server.close(resolve));
    }
    if (pool) {
        await pool.end();
    }
});

test('GET /api/health confirma conexão com PostgreSQL e extensão pgvector', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.status, 'ok');
    assert.equal(body.vectorExtension, true);
    assert.equal(body.vectorDimension, VECTOR_DIMENSION);
    assert.ok(body.productsCount > 0, 'productsCount deve estar populado');
    assert.ok(body.usersCount > 1, 'usersCount deve conter usuários ingeridos + demo');
});

test('GET /api/products pagina catálogo de moda do Rent the Runway', async () => {
    const res = await fetch(`${baseUrl}/api/products?page=1&limit=12`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.page, 1);
    assert.equal(body.limit, 12);
    assert.equal(body.items.length, 12);
    assert.ok(body.total >= 12);
    assert.ok(body.categories.length > 0);
    assert.ok(body.items[0].title);
    assert.ok(body.items[0].category);
});

test('Busca vetorial HNSW, compra e remoção atualizam o embedding do usuário no pgvector', async () => {
    // 1. Pega um produto do catálogo
    const prodRes = await fetch(`${baseUrl}/api/products?page=1&limit=1`);
    const prodData = await prodRes.json();
    const product = prodData.items[0];
    assert.ok(product?.id);

    // 2. Estado inicial do usuário demo-cold-start
    const candBeforeRes = await fetch(`${baseUrl}/api/users/demo-cold-start/candidates?k=5`);
    assert.equal(candBeforeRes.status, 200);
    const candBefore = await candBeforeRes.json();
    assert.equal(candBefore.vectorDimension, VECTOR_DIMENSION);
    assert.equal(candBefore.candidates.length, 5);
    assert.ok(typeof candBefore.candidates[0].vectorSimilarity === 'number');
    assert.equal(candBefore.candidates[0].embedding.length, VECTOR_DIMENSION);

    // 3. Registra compra no PostgreSQL e valida recálculo do vetor do usuário
    const buyRes = await fetch(`${baseUrl}/api/users/demo-cold-start/purchases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.id }),
    });
    assert.equal(buyRes.status, 201);
    const updatedUser = await buyRes.json();
    assert.ok(updatedUser.purchases.some((p) => p.id === product.id));

    const candAfterRes = await fetch(`${baseUrl}/api/users/demo-cold-start/candidates?k=5`);
    assert.equal(candAfterRes.status, 200);
    const candAfter = await candAfterRes.json();
    assert.notDeepEqual(candAfter.userVector, candBefore.userVector);
    assert.ok(
        candAfter.candidates.every((c) => c.id !== product.id),
        'produto recém-comprado deve ser excluído dos candidatos recomendados'
    );

    // 4. Remove a compra para restaurar estado cold-start original
    const delRes = await fetch(
        `${baseUrl}/api/users/demo-cold-start/purchases/${encodeURIComponent(product.id)}`,
        { method: 'DELETE' }
    );
    assert.equal(delRes.status, 200);
    const restoredUser = await delRes.json();
    assert.equal(restoredUser.purchases.length, 0);

    const candRestoredRes = await fetch(`${baseUrl}/api/users/demo-cold-start/candidates?k=5`);
    const candRestored = await candRestoredRes.json();
    assert.deepEqual(candRestored.userVector, candBefore.userVector);
});

test('GET /api/training-data retorna pares positivos e negativos com dimensão 178', async () => {
    const res = await fetch(`${baseUrl}/api/training-data?maxPairs=120`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.vectorDimension, 89);
    assert.equal(body.inputDimension, 178);
    assert.ok(body.xs.length > 0 && body.xs.length <= 120);
    assert.equal(body.xs.length, body.ys.length);
    assert.equal(body.xs[0].length, 178);
    assert.ok(body.stats.positives > 0);
    assert.ok(body.stats.negatives > 0);
});
