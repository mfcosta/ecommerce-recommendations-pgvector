export class ProductService {
    async getProducts({ page = 1, limit = 24, category = '' } = {}) {
        const params = new URLSearchParams({
            page: String(page),
            limit: String(limit),
        });
        if (category) {
            params.set('category', category);
        }
        const response = await fetch(`/api/products?${params.toString()}`);
        if (!response.ok) {
            throw new Error(`Falha ao carregar produtos (${response.status})`);
        }
        return await response.json();
    }

    async getHealth() {
        const response = await fetch('/api/health');
        if (!response.ok) {
            throw new Error(`Falha ao verificar status (${response.status})`);
        }
        return await response.json();
    }
}
