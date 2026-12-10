import { View } from './View.js';

export class UserView extends View {
    #userSelect = document.querySelector('#userSelect');
    #userAge = document.querySelector('#userAge');
    #userBodyType = document.querySelector('#userBodyType');
    #pastPurchasesList = document.querySelector('#pastPurchasesList');

    #purchaseTemplate;
    #onUserSelect;
    #onPurchaseRemove;
    #purchasesById = new Map();
    #readyPromise;

    constructor() {
        super();
        this.#readyPromise = this.init();
    }

    async init() {
        this.#purchaseTemplate = await this.loadTemplate('./src/view/templates/past-purchase.html');
        this.attachUserSelectListener();
    }

    ready() {
        return this.#readyPromise;
    }

    registerUserSelectCallback(callback) {
        this.#onUserSelect = callback;
    }

    registerPurchaseRemoveCallback(callback) {
        this.#onPurchaseRemove = callback;
    }

    renderUserOptions(users) {
        this.#userSelect.innerHTML = '<option value="">-- Select a user --</option>';
        const options = users
            .map((user) => {
                const countLabel = user.purchases?.length
                    ? ` (${user.purchases.length} items)`
                    : ' (cold-start)';
                return `<option value="${this.escapeHtml(user.id)}">${this.escapeHtml(user.name)}${countLabel}</option>`;
            })
            .join('');

        this.#userSelect.innerHTML += options;
    }

    renderUserDetails(user) {
        this.#userAge.value = user?.age ?? '';
        this.#userBodyType.value = user?.bodyType || 'not specified';
    }

    renderPastPurchases(pastPurchases) {
        if (!this.#purchaseTemplate) return;

        this.#purchasesById.clear();
        if (!pastPurchases || pastPurchases.length === 0) {
            this.#pastPurchasesList.innerHTML = '<p class="text-muted small">No past purchases found.</p>';
            return;
        }

        for (const product of pastPurchases) {
            this.#purchasesById.set(String(product.id), product);
        }

        const html = pastPurchases
            .map((product) =>
                this.replaceTemplate(this.#purchaseTemplate, {
                    id: product.id,
                    title: product.title,
                    category: product.category,
                    topOccasion: product.topOccasion,
                })
            )
            .join('');

        this.#pastPurchasesList.innerHTML = html;
        this.attachPurchaseClickHandlers();
    }

    addPastPurchase(product) {
        if (this.#pastPurchasesList.innerHTML.includes('No past purchases found')) {
            this.#pastPurchasesList.innerHTML = '';
        }

        this.#purchasesById.set(String(product.id), product);
        const purchaseHtml = this.replaceTemplate(this.#purchaseTemplate, {
            id: product.id,
            title: product.title,
            category: product.category,
            topOccasion: product.topOccasion,
        });

        this.#pastPurchasesList.insertAdjacentHTML('afterbegin', purchaseHtml);

        const newPurchase = this.#pastPurchasesList.firstElementChild?.querySelector('.past-purchase');
        if (newPurchase) {
            newPurchase.classList.add('past-purchase-highlight');
            setTimeout(() => newPurchase.classList.remove('past-purchase-highlight'), 1000);
        }

        this.attachPurchaseClickHandlers();
    }

    attachUserSelectListener() {
        this.#userSelect.addEventListener('change', (event) => {
            const userId = event.target.value ? String(event.target.value) : null;

            if (userId) {
                if (this.#onUserSelect) {
                    this.#onUserSelect(userId);
                }
            } else {
                this.#userAge.value = '';
                this.#userBodyType.value = '';
                this.#pastPurchasesList.innerHTML = '';
            }
        });
    }

    attachPurchaseClickHandlers() {
        const purchaseElements = document.querySelectorAll('.past-purchase');

        purchaseElements.forEach((purchaseElement) => {
            purchaseElement.onclick = () => {
                const productId = String(purchaseElement.dataset.productId);
                const product = this.#purchasesById.get(productId);
                const userId = this.getSelectedUserId();
                const element = purchaseElement.closest('.col-md-6');

                if (product && userId && this.#onPurchaseRemove) {
                    this.#onPurchaseRemove({ element, userId, product });
                }

                if (element) {
                    element.style.transition = 'opacity 0.35s ease';
                    element.style.opacity = '0';
                    setTimeout(() => {
                        element.remove();
                        if (document.querySelectorAll('.past-purchase').length === 0) {
                            this.renderPastPurchases([]);
                        }
                    }, 350);
                }
            };
        });
    }

    getSelectedUserId() {
        return this.#userSelect.value ? String(this.#userSelect.value) : null;
    }
}
