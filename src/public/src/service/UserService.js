export class UserService {
    async getUsers() {
        const response = await fetch('/api/users');
        if (!response.ok) {
            throw new Error(`Falha ao carregar usuários (${response.status})`);
        }
        return await response.json();
    }

    async getUserById(userId) {
        const response = await fetch(`/api/users/${encodeURIComponent(userId)}`);
        if (!response.ok) {
            throw new Error(`Falha ao carregar usuário ${userId} (${response.status})`);
        }
        return await response.json();
    }

    async addPurchase(userId, productId) {
        const response = await fetch(`/api/users/${encodeURIComponent(userId)}/purchases`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ productId }),
        });
        if (!response.ok) {
            throw new Error(`Falha ao registrar compra (${response.status})`);
        }
        return await response.json();
    }

    async removePurchase(userId, productId) {
        const response = await fetch(
            `/api/users/${encodeURIComponent(userId)}/purchases/${encodeURIComponent(productId)}`,
            { method: 'DELETE' }
        );
        if (!response.ok) {
            throw new Error(`Falha ao remover compra (${response.status})`);
        }
        return await response.json();
    }
}
