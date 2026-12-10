import { View } from './View.js';

export class ProductView extends View {
    #productList = document.querySelector('#productList');
    #sectionTitle = document.querySelector('#productsSectionTitle');
    #backToCatalogBtn = document.querySelector('#backToCatalogBtn');
    #paginationControls = document.querySelector('#paginationControls');
    #prevPageBtn = document.querySelector('#prevPageBtn');
    #nextPageBtn = document.querySelector('#nextPageBtn');
    #pageIndicator = document.querySelector('#pageIndicator');

    #buttons;
    #productTemplate;
    #onBuyProduct;
    #onPageChange;
    #onBackToCatalog;
    #productsById = new Map();
    #readyPromise;

    constructor() {
        super();
        this.#readyPromise = this.init();
        this.attachPaginationListeners();
    }

    async init() {
        this.#productTemplate = await this.loadTemplate('./src/view/templates/product-card.html');
    }

    ready() {
        return this.#readyPromise;
    }

    onUserSelected(user) {
        this.setButtonsState(!user?.id);
    }

    registerBuyProductCallback(callback) {
        this.#onBuyProduct = callback;
    }

    registerPageChangeCallback(callback) {
        this.#onPageChange = callback;
    }

    registerBackToCatalogCallback(callback) {
        this.#onBackToCatalog = callback;
    }

    attachPaginationListeners() {
        this.#prevPageBtn.addEventListener('click', () => {
            const targetPage = Number(this.#prevPageBtn.dataset.page || 1);
            if (this.#onPageChange) this.#onPageChange(targetPage);
        });

        this.#nextPageBtn.addEventListener('click', () => {
            const targetPage = Number(this.#nextPageBtn.dataset.page || 1);
            if (this.#onPageChange) this.#onPageChange(targetPage);
        });

        this.#backToCatalogBtn.addEventListener('click', () => {
            if (this.#onBackToCatalog) this.#onBackToCatalog();
        });
    }

    updatePagination({ page, totalPages, total }) {
        this.#sectionTitle.textContent = `Products (${total})`;
        this.#backToCatalogBtn.style.display = 'none';
        this.#paginationControls.style.display = 'flex';
        this.#pageIndicator.textContent = `Page ${page} of ${totalPages}`;
        this.#prevPageBtn.disabled = page <= 1;
        this.#prevPageBtn.dataset.page = String(Math.max(1, page - 1));
        this.#nextPageBtn.disabled = page >= totalPages;
        this.#nextPageBtn.dataset.page = String(Math.min(totalPages, page + 1));
    }

    showRecommendationMode(count) {
        this.#sectionTitle.textContent = `Recommended Products (Top ${count} pgvector + TF.js)`;
        this.#backToCatalogBtn.style.display = 'inline-block';
        this.#paginationControls.style.display = 'none';
    }

    render(products, disableButtons = true) {
        if (!this.#productTemplate) return;

        this.#productsById.clear();
        for (const product of products) {
            this.#productsById.set(String(product.id), product);
        }

        const html = products
            .map((product) => {
                const scoreBadge = typeof product.score === 'number'
                    ? `<span class="badge bg-success flex-shrink-0" title="TF.js score">${(product.score * 100).toFixed(1)}%</span>`
                    : '';

                return this.replaceTemplate(
                    this.#productTemplate,
                    {
                        id: product.id,
                        title: product.title,
                        category: product.category,
                        topOccasion: product.topOccasion,
                        avgRating: product.avgRating,
                        dominantFit: product.dominantFit,
                        avgSize: product.avgSize,
                        reviewCount: product.reviewCount,
                        sampleReview: product.sampleReview || '',
                        scoreBadge,
                    },
                    { rawKeys: ['scoreBadge'] }
                );
            })
            .join('');

        this.#productList.innerHTML = html || '<p class="text-muted">No products found.</p>';
        this.attachBuyButtonListeners();
        this.setButtonsState(disableButtons);
    }

    setButtonsState(disabled) {
        this.#buttons = document.querySelectorAll('.buy-now-btn');
        this.#buttons.forEach((button) => {
            button.disabled = disabled;
        });
    }

    attachBuyButtonListeners() {
        this.#buttons = document.querySelectorAll('.buy-now-btn');
        this.#buttons.forEach((button) => {
            button.addEventListener('click', () => {
                const product = this.#productsById.get(String(button.dataset.productId));
                if (!product) return;

                const originalText = button.innerHTML;
                button.innerHTML = '<i class="bi bi-check-circle-fill"></i> Added';
                button.classList.remove('btn-primary');
                button.classList.add('btn-success');
                setTimeout(() => {
                    button.innerHTML = originalText;
                    button.classList.remove('btn-success');
                    button.classList.add('btn-primary');
                }, 500);

                if (this.#onBuyProduct) {
                    this.#onBuyProduct(product, button);
                }
            });
        });
    }
}
