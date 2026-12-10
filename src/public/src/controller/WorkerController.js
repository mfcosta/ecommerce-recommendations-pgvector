import { workerEvents } from '../events/constants.js';

export class WorkerController {
    #worker;
    #events;
    #alreadyTrained = false;

    constructor({ worker, events }) {
        this.#worker = worker;
        this.#events = events;
        this.init();
    }

    async init() {
        this.setupCallbacks();
    }

    static init(deps) {
        return new WorkerController(deps);
    }

    setupCallbacks() {
        this.#events.onTrainModel(() => {
            this.#alreadyTrained = false;
            this.triggerTrain();
        });

        this.#events.onTrainingComplete(() => {
            this.#alreadyTrained = true;
        });

        this.#events.onRecommend((data) => {
            if (!this.#alreadyTrained || !data?.id) return;
            this.triggerRecommend(data);
        });

        const eventsToIgnoreLogs = new Set([
            workerEvents.progressUpdate,
            workerEvents.trainingLog,
            workerEvents.tfVisData,
            workerEvents.tfVisLogs,
            workerEvents.trainingComplete,
        ]);

        this.#worker.onmessage = (event) => {
            if (!eventsToIgnoreLogs.has(event.data.type)) {
                console.log('[worker]', event.data);
            }

            if (event.data.type === workerEvents.progressUpdate) {
                this.#events.dispatchProgressUpdate(event.data.progress);
            } else if (event.data.type === workerEvents.trainingComplete) {
                this.#events.dispatchTrainingComplete(event.data);
            } else if (event.data.type === workerEvents.tfVisData) {
                this.#events.dispatchTFVisorData(event.data.data);
            } else if (event.data.type === workerEvents.trainingLog) {
                this.#events.dispatchTFVisLogs(event.data);
            } else if (event.data.type === workerEvents.recommend) {
                this.#events.dispatchRecommendationsReady(event.data);
            } else if (event.data.type === workerEvents.error) {
                console.error('[worker] Erro:', event.data.message);
                this.#events.dispatchProgressUpdate({
                    progress: 100,
                    message: `Error: ${event.data.message}`,
                });
            }
        };
    }

    triggerTrain() {
        this.#worker.postMessage({ action: workerEvents.trainModel });
    }

    triggerRecommend(user) {
        this.#worker.postMessage({ action: workerEvents.recommend, user });
    }
}
