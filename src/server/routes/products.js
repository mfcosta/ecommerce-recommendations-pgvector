import { Router } from 'express';
import { listProducts } from '../services/vectorRepository.js';

export function createProductsRouter(pool) {
    const router = Router();

    router.get('/', async (req, res, next) => {
        try {
            const page = req.query.page ? Number(req.query.page) : 1;
            const limit = req.query.limit ? Number(req.query.limit) : 24;
            const category = typeof req.query.category === 'string' ? req.query.category : '';

            const result = await listProducts(pool, { page, limit, category });
            res.json(result);
        } catch (err) {
            next(err);
        }
    });

    return router;
}
