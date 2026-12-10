export class ModelController {
    #modelView;
    #userService;
    #productService;
    #events;
    #currentUser = null;
    #alreadyTrained = false;

    constructor({ modelView, userService, productService, events }) {
        this.#modelView = modelView;
        this.#userService = userService;
        this.#productService = productService;
        this.#events = events;
        this.init();
    }

    static init(deps) {
        return new ModelController(deps);
    }

    async init() {
        this.setupCallbacks();
        try {
            const health = await this.#productService.getHealth();
            this.#modelView.setCatalogStatus(health);
        } catch (err) {
            console.error('[ModelController] Falha ao consultar health:', err);
            this.#modelView.setCatalogStatus(null);
        }
    }

    setupCallbacks() {
        this.#modelView.registerTrainModelCallback(this.handleTrainModel.bind(this));
        this.#modelView.registerRunRecommendationCallback(this.handleRunRecommendation.bind(this));

        this.#events.onUserSelected((user) => {
            this.#currentUser = user;
            if (!this.#alreadyTrained) return;
            this.#modelView.enableRecommendButton();
        });

        this.#events.onTrainingComplete(() => {
            this.#alreadyTrained = true;
            if (!this.#currentUser) return;
            this.#modelView.enableRecommendButton();
        });

        this.#events.onUsersUpdated(async (data) => {
            return this.refreshUsersPurchaseData(data);
        });

        this.#events.onProgressUpdate((progress) => {
            this.handleTrainingProgressUpdate(progress);
        });
    }

    async handleTrainModel() {
        this.#events.dispatchTrainModel({});
    }

    handleTrainingProgressUpdate(progress) {
        this.#modelView.updateTrainingProgress(progress);
    }

    async handleRunRecommendation() {
        if (!this.#currentUser) return;
        const updatedUser = await this.#userService.getUserById(this.#currentUser.id);
        this.#events.dispatchRecommend(updatedUser);
    }

    async refreshUsersPurchaseData({ users }) {
        this.#modelView.renderAllUsersPurchases(users);
    }
}
