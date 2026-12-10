import { Router } from 'express';
import { buildTrainingData } from '../services/vectorRepository.js';

export function createTrainingRouter(pool, config) {
    const router = Router();

    router.get('/', async (req, res, next) => {
        try {
            const maxPairs = req.query.maxPairs
                ? Math.min(8000, Math.max(10, Number(req.query.maxPairs)))
                : config.trainingMaxPairs;

            const data = await buildTrainingData(pool, {
                maxPairs,
                negativesPerPositive: config.trainingNegativesPerPositive,
            });
            res.json(data);
        } catch (err) {
            next(err);
        }
    });

    return router;
}
