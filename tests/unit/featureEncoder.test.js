import test from 'node:test';
import assert from 'node:assert/strict';
import {
    BODY_TYPES,
    CATEGORIES,
    FITS,
    OCCASIONS,
    VECTOR_DIMENSION,
    buildProductTitle,
    encodeProductVector,
    encodeUserVector,
    normalizeOccasion,
    parsePgVector,
    parseValidAge,
    parseValidRating,
    toPgVector,
} from '../../src/shared/featureEncoder.js';

test('VECTOR_DIMENSION soma exatamente 89 dimensões', () => {
    assert.equal(CATEGORIES.length, 68);
    assert.equal(OCCASIONS.length, 8);
    assert.equal(BODY_TYPES.length, 7);
    assert.equal(FITS.length, 3);
    assert.equal(VECTOR_DIMENSION, 89);
});

test('normalizeOccasion mapeia party: cocktail para party e desconhecidos para other', () => {
    assert.equal(normalizeOccasion('party: cocktail'), 'party');
    assert.equal(normalizeOccasion('WEDDING'), 'wedding');
    assert.equal(normalizeOccasion('unknown_event'), 'other');
    assert.equal(normalizeOccasion(null), 'other');
});

test('parseValidAge e parseValidRating filtram outliers reais do dataset', () => {
    assert.equal(parseValidAge('116'), null);
    assert.equal(parseValidAge('10'), null);
    assert.equal(parseValidAge('28'), 28);
    assert.equal(parseValidRating(null), null);
    assert.equal(parseValidRating('10'), 10);
    assert.equal(parseValidRating('1'), null);
});

test('encodeProductVector gera vetor 89d determinístico com pesos esperados', () => {
    const vec = encodeProductVector({
        category: 'dress',
        topOccasion: 'wedding',
        bodyType: 'hourglass',
        dominantFit: 'fit',
        avgSize: 12,
        avgRating: 10,
        avgAge: 30,
    });

    assert.equal(vec.length, 89);
    const dressIdx = CATEGORIES.indexOf('dress');
    assert.ok(Math.abs(vec[dressIdx] - 0.35) < 1e-6);

    const weddingIdx = CATEGORIES.length + OCCASIONS.indexOf('wedding');
    assert.ok(Math.abs(vec[weddingIdx] - 0.25) < 1e-6);

    const formatted = toPgVector(vec);
    const parsed = parsePgVector(formatted);
    assert.equal(parsed.length, 89);
    assert.ok(Math.abs(parsed[dressIdx] - 0.35) < 1e-5);
});

test('encodeUserVector calcula média para usuários com compras e garante norma > 0 no cold-start', () => {
    const p1 = encodeProductVector({
        category: 'dress',
        topOccasion: 'wedding',
        dominantFit: 'fit',
        avgSize: 8,
        avgRating: 10,
        avgAge: 28,
    });
    const p2 = encodeProductVector({
        category: 'gown',
        topOccasion: 'formal affair',
        dominantFit: 'small',
        avgSize: 12,
        avgRating: 8,
        avgAge: 32,
    });

    const userVec = encodeUserVector({ id: 'u1', age: 30 }, [p1, p2]);
    assert.equal(userVec.length, 89);

    const dressIdx = CATEGORIES.indexOf('dress');
    const gownIdx = CATEGORIES.indexOf('gown');
    assert.ok(Math.abs(userVec[dressIdx] - 0.175) < 1e-6);
    assert.ok(Math.abs(userVec[gownIdx] - 0.175) < 1e-6);

    // Cold-start mesmo sem age nem body_type nunca pode ser vetor todo zero
    const coldZeroVec = encodeUserVector({ id: 'cold', age: null, body_type: null }, []);
    const normSq = coldZeroVec.reduce((acc, v) => acc + v * v, 0);
    assert.ok(normSq > 0, 'vetor cold-start deve ter norma positiva para pgvector <=>');
});

test('buildProductTitle formata título legível', () => {
    assert.equal(buildProductTitle('dress', 'formal affair', '126335'), 'Dress — Formal Affair (#126335)');
});
