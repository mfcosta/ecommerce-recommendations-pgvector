export class ProductController {
    #productView;
    #currentUser = null;
    #events;
    #productService;
    #currentPage = 1;
    #pageSize = 24;

    constructor({ productView, events, productService }) {
        this.#productView = productView;
        this.#productService = productService;
        this.#events = events;
        this.init();
    }

    static init(deps) {
        return new ProductController(deps);
    }

    async init() {
        await this.#productView.ready();
        this.setupCallbacks();
        this.setupEventListeners();
        await this.loadCatalogPage(1);
    }

    async loadCatalogPage(page) {
        this.#currentPage = page;
        const data = await this.#productService.getProducts({
            page: this.#currentPage,
            limit: this.#pageSize,
        });
        this.#productView.updatePagination(data);
        this.#productView.render(data.items, !this.#currentUser?.id);
    }

    setupEventListeners() {
        this.#events.onUserSelected((user) => {
            this.#currentUser = user;
            this.#productView.onUserSelected(user);
            this.#events.dispatchRecommend(user);
        });

        this.#events.onRecommendationsReady(({ recommendations }) => {
            this.#productView.showRecommendationMode(recommendations.length);
            this.#productView.render(recommendations, !this.#currentUser?.id);
        });
    }

    setupCallbacks() {
        this.#productView.registerBuyProductCallback(this.handleBuyProduct.bind(this));
        this.#productView.registerPageChangeCallback(this.loadCatalogPage.bind(this));
        this.#productView.registerBackToCatalogCallback(() => this.loadCatalogPage(this.#currentPage));
    }

    async handleBuyProduct(product) {
        if (!this.#currentUser) return;
        this.#events.dispatchPurchaseAdded({ user: this.#currentUser, product });
    }
}
