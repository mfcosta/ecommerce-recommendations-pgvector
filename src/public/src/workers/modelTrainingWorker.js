import 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js';
import { workerEvents } from '../events/constants.js';

let _model = null;
let _training = false;

async function configureNeuralNetAndTrain(trainData) {
    const model = tf.sequential();

    model.add(
        tf.layers.dense({
            inputShape: [trainData.inputDimension],
            units: 128,
            activation: 'relu',
        })
    );
    model.add(
        tf.layers.dense({
            units: 64,
            activation: 'relu',
        })
    );
    model.add(
        tf.layers.dense({
            units: 32,
            activation: 'relu',
        })
    );
    model.add(
        tf.layers.dense({
            units: 1,
            activation: 'sigmoid',
        })
    );

    model.compile({
        optimizer: tf.train.adam(0.005),
        loss: 'binaryCrossentropy',
        metrics: ['accuracy'],
    });

    const xsTensor = tf.tensor2d(trainData.xs);
    const ysTensor = tf.tensor2d(trainData.ys, [trainData.ys.length, 1]);

    try {
        await model.fit(xsTensor, ysTensor, {
            epochs: 40,
            batchSize: 64,
            shuffle: true,
            callbacks: {
                onEpochEnd: (epoch, logs) => {
                    postMessage({
                        type: workerEvents.trainingLog,
                        epoch,
                        loss: logs.loss,
                        accuracy: logs.acc,
                    });
                },
            },
        });
    } finally {
        xsTensor.dispose();
        ysTensor.dispose();
    }

    return model;
}

async function trainModel() {
    if (_training) return;
    _training = true;

    try {
        postMessage({
            type: workerEvents.progressUpdate,
            progress: { progress: 5, message: 'Loading vectors from PostgreSQL/pgvector...' },
        });

        const response = await fetch('/api/training-data');
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ao carregar /api/training-data`);
        }

        const trainData = await response.json();
        if (!trainData.xs || trainData.xs.length === 0) {
            throw new Error('Dataset de treino vazio no banco de dados');
        }

        postMessage({
            type: workerEvents.progressUpdate,
            progress: {
                progress: 20,
                message: `Training on ${trainData.stats.totalPairs} pairs (${trainData.inputDimension}d)...`,
            },
        });

        if (_model) {
            _model.dispose();
            _model = null;
        }

        _model = await configureNeuralNetAndTrain(trainData);

        postMessage({
            type: workerEvents.progressUpdate,
            progress: {
                progress: 100,
                message: `Trained on ${trainData.stats.totalPairs} pairs. Ready for pgvector Top-K re-ranking.`,
            },
        });
        postMessage({ type: workerEvents.trainingComplete });
    } catch (err) {
        postMessage({
            type: workerEvents.error,
            message: err.message || 'Falha durante treinamento do modelo',
        });
    } finally {
        _training = false;
    }
}

async function recommend({ user }) {
    if (!_model || !user?.id) return;

    try {
        const response = await fetch(
            `/api/users/${encodeURIComponent(user.id)}/candidates?k=50`
        );
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} ao buscar candidatos no pgvector`);
        }

        const { userVector, candidates } = await response.json();
        if (!candidates || candidates.length === 0) {
            postMessage({
                type: workerEvents.recommend,
                user,
                recommendations: [],
            });
            return;
        }

        const inputs = candidates.map((candidate) => [...userVector, ...candidate.embedding]);
        const inputTensor = tf.tensor2d(inputs);
        const predictions = _model.predict(inputTensor);
        const scores = await predictions.data();

        inputTensor.dispose();
        predictions.dispose();

        const recommendations = candidates
            .map((candidate, index) => {
                const { embedding: _ignored, ...metadata } = candidate;
                return {
                    ...metadata,
                    score: Number(scores[index]),
                };
            })
            .sort((a, b) => b.score - a.score);

        postMessage({
            type: workerEvents.recommend,
            user,
            recommendations,
        });
    } catch (err) {
        postMessage({
            type: workerEvents.error,
            message: err.message || 'Falha ao gerar recomendações',
        });
    }
}

const handlers = {
    [workerEvents.trainModel]: trainModel,
    [workerEvents.recommend]: recommend,
};

self.onmessage = (event) => {
    const { action, ...data } = event.data;
    if (handlers[action]) {
        handlers[action](data);
    }
};
