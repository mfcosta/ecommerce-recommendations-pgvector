import { Router } from 'express';
import { getHealth } from '../services/vectorRepository.js';

export function createHealthRouter(pool) {
    const router = Router();

    router.get('/', async (_req, res, next) => {
        try {
            const health = await getHealth(pool);
            res.json(health);
        } catch (err) {
            next(err);
        }
    });

    return router;
}
