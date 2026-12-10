import { View } from './View.js';

export class ModelView extends View {
    #trainModelBtn = document.querySelector('#trainModelBtn');
    #purchasesArrow = document.querySelector('#purchasesArrow');
    #purchasesDiv = document.querySelector('#purchasesDiv');
    #allUsersPurchasesList = document.querySelector('#allUsersPurchasesList');
    #runRecommendationBtn = document.querySelector('#runRecommendationBtn');
    #catalogStatusBadge = document.querySelector('#catalogStatusBadge');
    #trainingStatusText = document.querySelector('#trainingStatusText');
    #onTrainModel;
    #onRunRecommendation;

    constructor() {
        super();
        this.attachEventListeners();
    }

    registerTrainModelCallback(callback) {
        this.#onTrainModel = callback;
    }

    registerRunRecommendationCallback(callback) {
        this.#onRunRecommendation = callback;
    }

    attachEventListeners() {
        this.#trainModelBtn.addEventListener('click', () => {
            if (this.#onTrainModel) this.#onTrainModel();
        });

        this.#runRecommendationBtn.addEventListener('click', () => {
            if (this.#onRunRecommendation) this.#onRunRecommendation();
        });

        this.#purchasesDiv.addEventListener('click', () => {
            const purchasesList = this.#allUsersPurchasesList;
            const isHidden = window.getComputedStyle(purchasesList).display === 'none';

            if (isHidden) {
                purchasesList.style.display = 'block';
                this.#purchasesArrow.classList.remove('bi-chevron-down');
                this.#purchasesArrow.classList.add('bi-chevron-up');
            } else {
                purchasesList.style.display = 'none';
                this.#purchasesArrow.classList.remove('bi-chevron-up');
                this.#purchasesArrow.classList.add('bi-chevron-down');
            }
        });
    }

    setCatalogStatus(health) {
        if (!health || !health.vectorExtension) {
            this.#catalogStatusBadge.className = 'badge bg-danger';
            this.#catalogStatusBadge.textContent = 'pgvector offline';
            return;
        }
        this.#catalogStatusBadge.className = 'badge bg-primary';
        this.#catalogStatusBadge.textContent =
            `pgvector ${health.vectorDimension}d · ${health.productsCount} items · ${health.usersCount} users`;
    }

    enableRecommendButton() {
        this.#runRecommendationBtn.disabled = false;
    }

    updateTrainingProgress(progress) {
        if (progress.progress < 100) {
            this.#trainModelBtn.disabled = true;
            this.#trainModelBtn.innerHTML =
                '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Training...';
            this.#trainingStatusText.textContent = progress.message || 'Training neural re-ranker...';
        } else {
            this.#trainModelBtn.disabled = false;
            this.#trainModelBtn.innerHTML = '<i class="bi bi-cpu"></i> Train Model';
            this.#trainingStatusText.textContent = progress.message || 'Model ready for Top-K re-ranking.';
        }
    }

    renderAllUsersPurchases(users) {
        const previewUsers = users.slice(0, 30);
        const html = previewUsers
            .map((user) => {
                const purchasesHtml = (user.purchases || [])
                    .slice(0, 8)
                    .map(
                        (purchase) =>
                            `<span class="badge bg-light text-dark me-1 mb-1">${this.escapeHtml(purchase.title)}</span>`
                    )
                    .join('');
                const extraCount = (user.purchases || []).length > 8
                    ? `<span class="badge bg-secondary mb-1">+${user.purchases.length - 8}</span>`
                    : '';

                return `
                    <div class="user-purchase-summary">
                        <h6>${this.escapeHtml(user.name)} (Age: ${this.escapeHtml(user.age)})</h6>
                        <div class="purchases-badges">
                            ${purchasesHtml || '<span class="text-muted">No purchases</span>'}
                            ${extraCount}
                        </div>
                    </div>
                `;
            })
            .join('');

        const footer = users.length > previewUsers.length
            ? `<p class="text-muted small mt-2 mb-0">Showing ${previewUsers.length} of ${users.length} users.</p>`
            : '';

        this.#allUsersPurchasesList.innerHTML = html + footer;
    }
}
