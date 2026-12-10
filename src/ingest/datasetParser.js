import readline from 'node:readline';
import yauzl from 'yauzl';
import {
    buildProductTitle,
    encodeProductVector,
    encodeUserVector,
    normalizeBodyType,
    normalizeFit,
    normalizeOccasion,
    parseValidAge,
    parseValidRating,
    parseValidSize,
} from '../shared/featureEncoder.js';

export const DEFAULT_ENTRY_NAME = 'renttherunway_final_data.json';

function incrementCount(map, key) {
    if (!key) return;
    map[key] = (map[key] || 0) + 1;
}

function pickTopKey(counts, fallback) {
    let bestKey = fallback;
    let bestCount = -1;
    for (const [key, count] of Object.entries(counts)) {
        if (count > bestCount || (count === bestCount && key < bestKey)) {
            bestCount = count;
            bestKey = key;
        }
    }
    return bestKey;
}

function truncateText(text, maxLength = 110) {
    if (!text || typeof text !== 'string') return '';
    const normalized = text.replace(/\s+/g, ' ').trim();
    if (!normalized) return '';
    if (normalized.length <= maxLength) return normalized;
    return `${normalized.slice(0, maxLength - 3).trimEnd()}...`;
}

/**
 * Abre um stream de leitura diretamente para uma entrada dentro do arquivo ZIP.
 */
export function openZipEntryStream(zipPath, entryName = DEFAULT_ENTRY_NAME) {
    return new Promise((resolve, reject) => {
        yauzl.open(zipPath, { lazyEntries: true }, (openErr, zipfile) => {
            if (openErr) {
                reject(openErr);
                return;
            }

            let found = false;
            zipfile.readEntry();

            zipfile.on('entry', (entry) => {
                if (entry.fileName === entryName) {
                    found = true;
                    zipfile.openReadStream(entry, (streamErr, readStream) => {
                        if (streamErr) {
                            zipfile.close();
                            reject(streamErr);
                            return;
                        }
                        readStream.on('end', () => zipfile.close());
                        readStream.on('error', () => zipfile.close());
                        resolve(readStream);
                    });
                    return;
                }
                zipfile.readEntry();
            });

            zipfile.on('end', () => {
                if (!found) {
                    zipfile.close();
                    reject(new Error(`Arquivo '${entryName}' não encontrado em '${zipPath}'`));
                }
            });

            zipfile.on('error', (err) => {
                zipfile.close();
                reject(err);
            });
        });
    });
}

/**
 * Processa o stream NDJSON de renttherunway_final_data.json e retorna:
 * { products, users, interactions, stats }
 */
export async function parseRentTheRunwayStream(readableStream, options = {}) {
    const maxItems = Number(options.maxItems ?? 600);
    const maxUsers = Number(options.maxUsers ?? 120);
    const minUserInteractions = Number(options.minUserInteractions ?? 5);

    const itemsMap = new Map();
    const usersMap = new Map();
    const seenPairs = new Set();

    let totalRows = 0;
    let duplicatePairs = 0;
    let skippedMalformed = 0;

    const rl = readline.createInterface({
        input: readableStream,
        crlfDelay: Infinity,
    });

    for await (const rawLine of rl) {
        const line = rawLine.trim();
        if (!line) continue;
        totalRows += 1;

        let record;
        try {
            record = JSON.parse(line);
        } catch {
            skippedMalformed += 1;
            continue;
        }

        const itemId = record.item_id !== undefined && record.item_id !== null ? String(record.item_id).trim() : '';
        const userId = record.user_id !== undefined && record.user_id !== null ? String(record.user_id).trim() : '';
        const category = typeof record.category === 'string' ? record.category.trim().toLowerCase() : '';

        if (!itemId || !userId || !category) {
            skippedMalformed += 1;
            continue;
        }

        const pairKey = `${userId}::${itemId}`;
        if (seenPairs.has(pairKey)) {
            duplicatePairs += 1;
            continue;
        }
        seenPairs.add(pairKey);

        const occasion = normalizeOccasion(record['rented for']);
        const bodyType = normalizeBodyType(record['body type']);
        const fit = normalizeFit(record.fit);
        const rating = parseValidRating(record.rating);
        const age = parseValidAge(record.age);
        const size = parseValidSize(record.size);
        const reviewSnippet = truncateText(record.review_summary || record.review_text || '', 110);

        // Agrega estatísticas do item
        let itemAcc = itemsMap.get(itemId);
        if (!itemAcc) {
            itemAcc = {
                id: itemId,
                category,
                occasionCounts: {},
                bodyTypeCounts: {},
                fitCounts: {},
                sizeSum: 0,
                sizeCount: 0,
                ratingSum: 0,
                ratingCount: 0,
                ageSum: 0,
                ageCount: 0,
                reviewCount: 0,
                sampleReview: '',
            };
            itemsMap.set(itemId, itemAcc);
        }

        itemAcc.reviewCount += 1;
        incrementCount(itemAcc.occasionCounts, occasion);
        if (bodyType) incrementCount(itemAcc.bodyTypeCounts, bodyType);
        incrementCount(itemAcc.fitCounts, fit);

        if (size !== null) {
            itemAcc.sizeSum += size;
            itemAcc.sizeCount += 1;
        }
        if (rating !== null) {
            itemAcc.ratingSum += rating;
            itemAcc.ratingCount += 1;
        }
        if (age !== null) {
            itemAcc.ageSum += age;
            itemAcc.ageCount += 1;
        }
        if (reviewSnippet.length > itemAcc.sampleReview.length) {
            itemAcc.sampleReview = reviewSnippet;
        }

        // Agrega estatísticas e interações do usuário
        let userAcc = usersMap.get(userId);
        if (!userAcc) {
            userAcc = {
                id: userId,
                ageSum: 0,
                ageCount: 0,
                bodyTypeCounts: {},
                interactions: [],
            };
            usersMap.set(userId, userAcc);
        }
        if (age !== null) {
            userAcc.ageSum += age;
            userAcc.ageCount += 1;
        }
        if (bodyType) {
            incrementCount(userAcc.bodyTypeCounts, bodyType);
        }
        userAcc.interactions.push({
            userId,
            productId: itemId,
            rating,
            fit,
            rentedFor: occasion,
        });
    }

    // Seleciona top N itens por quantidade de reviews (0 = todos)
    const sortedItems = Array.from(itemsMap.values()).sort((a, b) => {
        if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
        return a.id.localeCompare(b.id);
    });

    const selectedItemAccs = maxItems > 0 ? sortedItems.slice(0, maxItems) : sortedItems;
    const selectedItemIds = new Set(selectedItemAccs.map((i) => i.id));

    const products = selectedItemAccs.map((acc) => {
        const topOccasion = pickTopKey(acc.occasionCounts, 'other');
        const dominantFit = pickTopKey(acc.fitCounts, 'fit');
        const avgRating = acc.ratingCount > 0 ? Number((acc.ratingSum / acc.ratingCount).toFixed(2)) : 9.0;
        const avgSize = acc.sizeCount > 0 ? Number((acc.sizeSum / acc.sizeCount).toFixed(1)) : 12.0;
        const avgAge = acc.ageCount > 0 ? Number((acc.ageSum / acc.ageCount).toFixed(1)) : 34.0;
        const sampleReview = acc.sampleReview || 'Great fit and comfortable fabric.';

        const embedding = encodeProductVector({
            category: acc.category,
            occasionCounts: acc.occasionCounts,
            bodyTypeCounts: acc.bodyTypeCounts,
            fitCounts: acc.fitCounts,
            avgSize,
            avgRating,
            avgAge,
        });

        return {
            id: acc.id,
            title: buildProductTitle(acc.category, topOccasion, acc.id),
            category: acc.category,
            topOccasion,
            dominantFit,
            avgRating,
            avgSize,
            avgAge,
            reviewCount: acc.reviewCount,
            sampleReview,
            embedding,
        };
    });

    const productVectorMap = new Map(products.map((p) => [p.id, p.embedding]));

    // Filtra usuários com interações dentro do catálogo selecionado
    const eligibleUsers = [];
    for (const userAcc of usersMap.values()) {
        const filteredInteractions = userAcc.interactions.filter((inter) =>
            selectedItemIds.has(inter.productId)
        );
        if (filteredInteractions.length >= minUserInteractions) {
            eligibleUsers.push({
                userAcc,
                interactions: filteredInteractions,
            });
        }
    }

    eligibleUsers.sort((a, b) => {
        if (b.interactions.length !== a.interactions.length) {
            return b.interactions.length - a.interactions.length;
        }
        return a.userAcc.id.localeCompare(b.userAcc.id);
    });

    const selectedUsersSlice = maxUsers > 0 ? eligibleUsers.slice(0, maxUsers) : eligibleUsers;

    const users = [];
    const interactions = [];

    // Usuário cold-start para demonstração (análogo ao Josézin da Silva do exemplo-01)
    const demoColdStartUser = {
        id: 'demo-cold-start',
        name: 'Josézin da Silva (Novo Usuário)',
        age: 30,
        bodyType: 'hourglass',
        isDemo: true,
    };
    users.push({
        ...demoColdStartUser,
        embedding: encodeUserVector(demoColdStartUser, []),
    });

    for (const { userAcc, interactions: userInters } of selectedUsersSlice) {
        const age = userAcc.ageCount > 0 ? Math.round(userAcc.ageSum / userAcc.ageCount) : 34;
        const bodyType = Object.keys(userAcc.bodyTypeCounts).length > 0
            ? pickTopKey(userAcc.bodyTypeCounts, null)
            : null;

        const purchasedVectors = userInters
            .map((inter) => productVectorMap.get(inter.productId))
            .filter(Boolean);

        const userObj = {
            id: userAcc.id,
            name: `Cliente #${userAcc.id}`,
            age,
            bodyType,
            isDemo: false,
        };

        users.push({
            ...userObj,
            embedding: encodeUserVector(userObj, purchasedVectors),
        });

        for (const inter of userInters) {
            interactions.push(inter);
        }
    }

    return {
        products,
        users,
        interactions,
        stats: {
            totalRows,
            duplicatePairs,
            skippedMalformed,
            totalUniqueItemsInDataset: itemsMap.size,
            totalUniqueUsersInDataset: usersMap.size,
            selectedProducts: products.length,
            selectedUsers: users.length,
            selectedInteractions: interactions.length,
        },
    };
}
