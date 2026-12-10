import { Router } from 'express';
import {
    addPurchase,
    findTopKCandidates,
    getUserById,
    listUsers,
    removePurchase,
} from '../services/vectorRepository.js';

export function createUsersRouter(pool, config) {
    const router = Router();

    router.get('/', async (_req, res, next) => {
        try {
            const users = await listUsers(pool);
            res.json(users);
        } catch (err) {
            next(err);
        }
    });

    router.get('/:id', async (req, res, next) => {
        try {
            const user = await getUserById(pool, req.params.id);
            if (!user) {
                res.status(404).json({ error: 'Usuário não encontrado' });
                return;
            }
            res.json(user);
        } catch (err) {
            next(err);
        }
    });

    router.get('/:id/candidates', async (req, res, next) => {
        try {
            const k = req.query.k ? Number(req.query.k) : config.topKDefault;
            const excludePurchased = req.query.excludePurchased !== 'false';

            const result = await findTopKCandidates(pool, req.params.id, { k, excludePurchased });
            if (!result) {
                res.status(404).json({ error: 'Usuário não encontrado' });
                return;
            }
            res.json(result);
        } catch (err) {
            next(err);
        }
    });

    router.post('/:id/purchases', async (req, res, next) => {
        try {
            const productId = req.body?.productId;
            if (!productId || typeof productId !== 'string') {
                res.status(400).json({ error: 'Campo productId é obrigatório' });
                return;
            }

            const result = await addPurchase(pool, req.params.id, productId);
            if (result.error) {
                res.status(result.status).json({ error: result.error });
                return;
            }
            res.status(201).json(result.user);
        } catch (err) {
            next(err);
        }
    });

    router.delete('/:id/purchases/:productId', async (req, res, next) => {
        try {
            const result = await removePurchase(pool, req.params.id, req.params.productId);
            if (result.error) {
                res.status(result.status).json({ error: result.error });
                return;
            }
            res.json(result.user);
        } catch (err) {
            next(err);
        }
    });

    return router;
}
