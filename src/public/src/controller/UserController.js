export class UserController {
    #userService;
    #userView;
    #events;

    constructor({ userView, userService, events }) {
        this.#userView = userView;
        this.#userService = userService;
        this.#events = events;
    }

    static init(deps) {
        return new UserController(deps);
    }

    async renderUsers() {
        await this.#userView.ready();
        const users = await this.#userService.getUsers();

        this.#userView.renderUserOptions(users);
        this.setupCallbacks();
        this.setupPurchaseObserver();

        this.#events.dispatchUsersUpdated({ users });
    }

    setupCallbacks() {
        this.#userView.registerUserSelectCallback(this.handleUserSelect.bind(this));
        this.#userView.registerPurchaseRemoveCallback(this.handlePurchaseRemove.bind(this));
    }

    setupPurchaseObserver() {
        this.#events.onPurchaseAdded(async (data) => this.handlePurchaseAdded(data));
    }

    async handleUserSelect(userId) {
        const user = await this.#userService.getUserById(userId);
        this.#events.dispatchUserSelected(user);
        return this.displayUserDetails(user);
    }

    async handlePurchaseAdded({ user, product }) {
        const updatedUser = await this.#userService.addPurchase(user.id, product.id);
        const added = updatedUser.purchases.find((p) => p.id === product.id) || product;
        this.#userView.addPastPurchase(added);

        const users = await this.#userService.getUsers();
        this.#events.dispatchUsersUpdated({ users });
    }

    async handlePurchaseRemove({ userId, product }) {
        await this.#userService.removePurchase(userId, product.id);
        const users = await this.#userService.getUsers();
        this.#events.dispatchUsersUpdated({ users });
    }

    async displayUserDetails(user) {
        this.#userView.renderUserDetails(user);
        this.#userView.renderPastPurchases(user.purchases);
    }

    getSelectedUserId() {
        return this.#userView.getSelectedUserId();
    }
}
