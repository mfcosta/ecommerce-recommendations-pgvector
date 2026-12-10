/**
 * Codificador determinístico de features de moda em vetores de 89 dimensões.
 * Compartilhado entre ingestão, backend pgvector e testes unitários.
 */

export const CATEGORIES = Object.freeze([
    'ballgown', 'blazer', 'blouse', 'blouson', 'bomber', 'buttondown', 'caftan',
    'cami', 'cape', 'cardigan', 'coat', 'combo', 'crewneck', 'culotte',
    'culottes', 'down', 'dress', 'duster', 'for', 'frock', 'gown', 'henley',
    'hoodie', 'jacket', 'jeans', 'jogger', 'jumpsuit', 'kaftan', 'kimono',
    'knit', 'legging', 'leggings', 'maxi', 'midi', 'mini', 'overalls',
    'overcoat', 'pant', 'pants', 'parka', 'peacoat', 'poncho', 'print',
    'pullover', 'romper', 'sheath', 'shift', 'shirt', 'shirtdress', 'skirt',
    'skirts', 'skort', 'suit', 'sweater', 'sweatershirt', 'sweatpants',
    'sweatshirt', 't-shirt', 'tank', 'tee', 'tight', 'top', 'trench',
    'trouser', 'trousers', 'tunic', 'turtleneck', 'vest',
]);

export const OCCASIONS = Object.freeze([
    'date',
    'everyday',
    'formal affair',
    'other',
    'party',
    'vacation',
    'wedding',
    'work',
]);

export const BODY_TYPES = Object.freeze([
    'apple',
    'athletic',
    'full bust',
    'hourglass',
    'pear',
    'petite',
    'straight & narrow',
]);

export const FITS = Object.freeze([
    'small',
    'fit',
    'large',
]);

export const WEIGHTS = Object.freeze({
    category: 0.35,
    occasion: 0.25,
    bodyType: 0.15,
    fit: 0.10,
    size: 0.05,
    rating: 0.05,
    age: 0.05,
});

export const VECTOR_DIMENSION =
    CATEGORIES.length + OCCASIONS.length + BODY_TYPES.length + FITS.length + 3; // 89

const CATEGORY_INDEX = new Map(CATEGORIES.map((c, idx) => [c, idx]));
const OCCASION_INDEX = new Map(OCCASIONS.map((o, idx) => [o, idx]));
const BODY_TYPE_INDEX = new Map(BODY_TYPES.map((b, idx) => [b, idx]));
const FIT_INDEX = new Map(FITS.map((f, idx) => [f, idx]));

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function normalizeScalar(value, min, max) {
    if (!Number.isFinite(value)) return 0.5;
    const span = max - min;
    if (span <= 0) return 0;
    return clamp((value - min) / span, 0, 1);
}

export function normalizeOccasion(raw) {
    if (!raw || typeof raw !== 'string') return 'other';
    const clean = raw.trim().toLowerCase();
    if (clean === 'party: cocktail') return 'party';
    return OCCASION_INDEX.has(clean) ? clean : 'other';
}

export function normalizeBodyType(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const clean = raw.trim().toLowerCase();
    return BODY_TYPE_INDEX.has(clean) ? clean : null;
}

export function normalizeFit(raw) {
    if (!raw || typeof raw !== 'string') return 'fit';
    const clean = raw.trim().toLowerCase();
    return FIT_INDEX.has(clean) ? clean : 'fit';
}

export function parseValidAge(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 14 || parsed > 95) return null;
    return Math.round(parsed);
}

export function parseValidRating(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 2 || parsed > 10) return null;
    return parsed;
}

export function parseValidSize(raw) {
    if (raw === null || raw === undefined || raw === '') return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 58) return null;
    return parsed;
}

function fillDistributionSlice(vector, offset, counts, indexMap, weight) {
    if (!counts) return;
    let total = 0;
    for (const [key, count] of Object.entries(counts)) {
        if (indexMap.has(key) && count > 0) {
            total += count;
        }
    }
    if (total <= 0) return;
    for (const [key, count] of Object.entries(counts)) {
        const idx = indexMap.get(key);
        if (idx !== undefined && count > 0) {
            vector[offset + idx] = (count / total) * weight;
        }
    }
}

function ensureNonZeroVector(vector) {
    let sumSq = 0;
    for (let i = 0; i < vector.length; i += 1) {
        sumSq += vector[i] * vector[i];
    }
    if (sumSq === 0) {
        // pgvector <=> retorna NaN para vetores inteiramente nulos
        vector[vector.length - 1] = 0.01;
    }
    return vector;
}

/**
 * Codifica um produto agregado do Rent the Runway em vetor de 89 dimensões.
 */
export function encodeProductVector(product) {
    const vector = new Array(VECTOR_DIMENSION).fill(0);
    let offset = 0;

    // 1. Categoria (68 dims, one-hot ponderado)
    const catKey = typeof product.category === 'string'
        ? product.category.trim().toLowerCase()
        : '';
    const catIdx = CATEGORY_INDEX.get(catKey);
    if (catIdx !== undefined) {
        vector[offset + catIdx] = WEIGHTS.category;
    }
    offset += CATEGORIES.length;

    // 2. Ocasiões (8 dims, distribuição ponderada)
    if (product.occasionCounts) {
        fillDistributionSlice(vector, offset, product.occasionCounts, OCCASION_INDEX, WEIGHTS.occasion);
    } else {
        const occIdx = OCCASION_INDEX.get(normalizeOccasion(product.topOccasion ?? product.top_occasion));
        if (occIdx !== undefined) {
            vector[offset + occIdx] = WEIGHTS.occasion;
        }
    }
    offset += OCCASIONS.length;

    // 3. Tipo físico (7 dims, distribuição ponderada)
    if (product.bodyTypeCounts) {
        fillDistributionSlice(vector, offset, product.bodyTypeCounts, BODY_TYPE_INDEX, WEIGHTS.bodyType);
    } else if (product.bodyType ?? product.body_type) {
        const btIdx = BODY_TYPE_INDEX.get(normalizeBodyType(product.bodyType ?? product.body_type));
        if (btIdx !== undefined) {
            vector[offset + btIdx] = WEIGHTS.bodyType;
        }
    }
    offset += BODY_TYPES.length;

    // 4. Caimento (3 dims, distribuição ponderada)
    if (product.fitCounts) {
        fillDistributionSlice(vector, offset, product.fitCounts, FIT_INDEX, WEIGHTS.fit);
    } else {
        const fitIdx = FIT_INDEX.get(normalizeFit(product.dominantFit ?? product.dominant_fit));
        if (fitIdx !== undefined) {
            vector[offset + fitIdx] = WEIGHTS.fit;
        }
    }
    offset += FITS.length;

    // 5. Três escalares normalizados: tamanho, nota e idade média
    const avgSize = product.avgSize ?? product.avg_size ?? 12;
    const avgRating = product.avgRating ?? product.avg_rating ?? 9;
    const avgAge = product.avgAge ?? product.avg_age ?? 34;

    vector[offset] = normalizeScalar(avgSize, 0, 58) * WEIGHTS.size;
    vector[offset + 1] = normalizeScalar(avgRating, 2, 10) * WEIGHTS.rating;
    vector[offset + 2] = normalizeScalar(avgAge, 14, 95) * WEIGHTS.age;

    return ensureNonZeroVector(vector);
}

/**
 * Codifica o vetor do usuário:
 * - Com histórico: média elemento a elemento dos vetores dos produtos comprados.
 * - Cold-start: vetor baseado no perfil (body_type, rating alvo, idade).
 */
export function encodeUserVector(user, purchasedProductVectors = []) {
    if (Array.isArray(purchasedProductVectors) && purchasedProductVectors.length > 0) {
        const mean = new Array(VECTOR_DIMENSION).fill(0);
        for (const prodVec of purchasedProductVectors) {
            for (let i = 0; i < VECTOR_DIMENSION; i += 1) {
                mean[i] += Number(prodVec[i] ?? 0);
            }
        }
        const count = purchasedProductVectors.length;
        for (let i = 0; i < VECTOR_DIMENSION; i += 1) {
            mean[i] /= count;
        }
        return ensureNonZeroVector(mean);
    }

    const vector = new Array(VECTOR_DIMENSION).fill(0);
    const bodyTypeOffset = CATEGORIES.length + OCCASIONS.length;
    const bodyType = normalizeBodyType(user?.body_type ?? user?.bodyType);
    if (bodyType) {
        const btIdx = BODY_TYPE_INDEX.get(bodyType);
        if (btIdx !== undefined) {
            vector[bodyTypeOffset + btIdx] = WEIGHTS.bodyType;
        }
    }

    const scalarOffset = CATEGORIES.length + OCCASIONS.length + BODY_TYPES.length + FITS.length;
    const validAge = parseValidAge(user?.age) ?? 34;
    // Rating alvo positivo (9/10) e piso mínimo na idade para evitar vetor nulo
    vector[scalarOffset + 1] = normalizeScalar(9, 2, 10) * WEIGHTS.rating;
    vector[scalarOffset + 2] = Math.max(0.005, normalizeScalar(validAge, 14, 95) * WEIGHTS.age);

    return ensureNonZeroVector(vector);
}

export function toPgVector(vector) {
    const formatted = vector.map((n) => (Number.isFinite(n) ? Number(n.toFixed(6)) : 0));
    return `[${formatted.join(',')}]`;
}

export function parsePgVector(pgVectorStr) {
    if (Array.isArray(pgVectorStr)) {
        return pgVectorStr.map(Number);
    }
    if (typeof pgVectorStr !== 'string') {
        throw new Error('Formato de vetor pgvector inválido');
    }
    const trimmed = pgVectorStr.trim();
    const inner = trimmed.startsWith('[') && trimmed.endsWith(']')
        ? trimmed.slice(1, -1)
        : trimmed;
    if (!inner) return [];
    return inner.split(',').map(Number);
}

function capitalizeWords(text) {
    return String(text || '')
        .split(/[\s_]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}

export function buildProductTitle(category, topOccasion, itemId) {
    const catLabel = capitalizeWords(category || 'Item');
    const occLabel = capitalizeWords(topOccasion || 'Other');
    return `${catLabel} — ${occLabel} (#${itemId})`;
}
