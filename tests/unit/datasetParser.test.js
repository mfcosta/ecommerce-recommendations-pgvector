import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { parseRentTheRunwayStream } from '../../src/ingest/datasetParser.js';
import { VECTOR_DIMENSION } from '../../src/shared/featureEncoder.js';

test('parseRentTheRunwayStream agrega itens, deduplica pares e cria usuário cold-start', async () => {
    const sampleLines = [
        JSON.stringify({
            item_id: '100',
            user_id: 'u1',
            category: 'dress',
            'rented for': 'wedding',
            'body type': 'hourglass',
            fit: 'fit',
            rating: '10',
            age: '28',
            size: 8,
            review_summary: 'Perfect wedding dress!',
        }),
        // Par duplicado (u1, 100) deve ser ignorado
        JSON.stringify({
            item_id: '100',
            user_id: 'u1',
            category: 'dress',
            'rented for': 'wedding',
            fit: 'fit',
            rating: '8',
            age: '28',
            size: 8,
        }),
        JSON.stringify({
            item_id: '200',
            user_id: 'u1',
            category: 'gown',
            'rented for': 'party: cocktail',
            'body type': 'pear',
            fit: 'small',
            rating: null,
            age: '116', // outlier deve ser ignorado na média
            size: 12,
            review_text: 'Ran slightly small at the waist.',
        }),
        // Linha malformada deve ser contabilizada sem quebrar o parser
        '{invalid json',
    ];

    const stream = Readable.from(sampleLines.map((l) => `${l}\n`));
    const result = await parseRentTheRunwayStream(stream, {
        maxItems: 10,
        maxUsers: 10,
        minUserInteractions: 2,
    });

    assert.equal(result.stats.totalRows, 4);
    assert.equal(result.stats.duplicatePairs, 1);
    assert.equal(result.stats.skippedMalformed, 1);
    assert.equal(result.products.length, 2);
    assert.equal(result.users.length, 2); // demo-cold-start + u1
    assert.equal(result.interactions.length, 2);

    const demoUser = result.users.find((u) => u.id === 'demo-cold-start');
    assert.ok(demoUser);
    assert.equal(demoUser.isDemo, true);
    assert.equal(demoUser.embedding.length, VECTOR_DIMENSION);

    const prod200 = result.products.find((p) => p.id === '200');
    assert.ok(prod200);
    assert.equal(prod200.topOccasion, 'party');
    assert.equal(prod200.avgAge, 34); // fallback pois 116 é outlier
    assert.equal(prod200.avgRating, 9); // fallback pois rating=null
    assert.equal(prod200.embedding.length, VECTOR_DIMENSION);
});
