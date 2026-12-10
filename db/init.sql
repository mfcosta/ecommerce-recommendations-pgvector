-- Habilita extensão vetorial pgvector
CREATE EXTENSION IF NOT EXISTS vector;

-- Catálogo de produtos (itens agregados do Rent the Runway)
CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    top_occasion TEXT NOT NULL,
    dominant_fit TEXT NOT NULL,
    avg_rating DOUBLE PRECISION NOT NULL,
    avg_size DOUBLE PRECISION NOT NULL,
    avg_age DOUBLE PRECISION NOT NULL,
    review_count INTEGER NOT NULL,
    sample_review TEXT NOT NULL,
    embedding vector(89) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Perfis de usuários e seu vetor médio de preferência
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    age INTEGER NOT NULL,
    body_type TEXT,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    embedding vector(89) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Histórico de compras/aluguéis persistido no banco
CREATE TABLE IF NOT EXISTS user_interactions (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    rating DOUBLE PRECISION,
    fit TEXT,
    rented_for TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, product_id)
);

-- Índice HNSW para busca aproximada por similaridade de cosseno
CREATE INDEX IF NOT EXISTS idx_products_embedding_hnsw
    ON products USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_products_category
    ON products (category);

CREATE INDEX IF NOT EXISTS idx_interactions_user
    ON user_interactions (user_id);

CREATE INDEX IF NOT EXISTS idx_interactions_product
    ON user_interactions (product_id);
