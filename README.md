# Sistema de Recomendação de Moda com PostgreSQL + pgvector, TensorFlow.js, Docker e Kubernetes

[![PostgreSQL 17 + pgvector](https://img.shields.io/badge/PostgreSQL_17-pgvector_HNSW-336791?logo=postgresql&logoColor=white)](https://github.com/pgvector/pgvector)
[![TensorFlow.js](https://img.shields.io/badge/TensorFlow.js-4.22_Web_Worker-FF6F00?logo=tensorflow&logoColor=white)](https://www.tensorflow.org/js)
[![Node.js 22](https://img.shields.io/badge/Node.js-22_ESM-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Docker Compose](https://img.shields.io/badge/Docker-Multi--Stage-2496ED?logo=docker&logoColor=white)](https://docs.docker.com/compose/)
[![Kubernetes](https://img.shields.io/badge/Kubernetes-Minikube_YAML-326CE5?logo=kubernetes&logoColor=white)](https://kubernetes.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

Sistema completo de recomendação de moda em **dois estágios**, combinando **busca vetorial aproximada (ANN)** com **PostgreSQL 17 + `pgvector` (índice HNSW)** para recuperação de candidatos e **re-ranking neural no navegador com TensorFlow.js** rodando em **Web Worker** com visualização ao vivo via **TFVisor**.

![Arquitetura de Recomendação em 2 Estágios](docs/images/04-arquitetura-2-estagios.png)

---

## Por que uma arquitetura em 2 estágios?

Em aplicações reais de e-commerce, inferir uma rede neural contra todo o catálogo diretamente no navegador possui complexidade **O(N)** por usuário — inviável conforme o catálogo cresce para milhares de produtos.

Este projeto resolve esse gargalo separando a recomendação em duas etapas complementares:

1. **Estágio 1 — Retrieval Vetorial (Backend + `pgvector` HNSW)**:
   - O vetor de preferência de **89 dimensões** do usuário é consultado contra o índice `HNSW (vector_cosine_ops)` no PostgreSQL 17.
   - A query `ORDER BY embedding <=> $1::vector ASC LIMIT 50` filtra itens já comprados e reduz o espaço de busca de **N** produtos para os **Top-50 candidatos** mais próximos por similaridade de cosseno.
2. **Estágio 2 — Re-ranking Neural (Navegador + TensorFlow.js)**:
   - Um Web Worker treina uma rede neural densa (`178 → 128 → 64 → 32 → 1`, ativação `ReLU` + saída `Sigmoid`, otimizador `Adam`) sobre pares `[vetor_usuário(89d) || vetor_produto(89d)]`.
   - Na inferência, apenas os **50 candidatos** retornados pelo `pgvector` passam pela rede neural, mantendo a interface fluida e responsiva.
   - Cada compra ou remoção na interface dispara uma transação SQL (`POST` / `DELETE /api/users/:id/purchases`) que recalcula o embedding do usuário em tempo real no banco vetorial.

---

## Engenharia de Features: Embedding de 89 Dimensões

O módulo compartilhado [`src/shared/featureEncoder.js`](src/shared/featureEncoder.js) codifica produtos e usuários de forma determinística no mesmo espaço vetorial de **89 dimensões**:

| Bloco | Dimensões | Índices | Peso | Estratégia |
| --- | ---: | :---: | ---: | --- |
| **Categoria** | 68 | `0–67` | 0,35 | One-hot ponderado (`dress`, `gown`, `sheath`, `jumpsuit`, etc.) |
| **Ocasião (`rented for`)** | 8 | `68–75` | 0,25 | Distribuição ponderada normalizada (`party: cocktail` → `party`) |
| **Tipo físico (`body type`)** | 7 | `76–82` | 0,15 | Distribuição ponderada entre as 7 classes do dataset |
| **Caimento (`fit`)** | 3 | `83–85` | 0,10 | Distribuição entre `small`, `fit` e `large` |
| **Escalares normalizados** | 3 | `86–88` | 0,15 | `avg_size` `[0..58]`, `avg_rating` `[2..10]` e `avg_age` `[14..95]` (0,05 cada) |

- **Usuário com histórico**: centróide (média elemento a elemento) dos vetores dos produtos já alugados/comprados.
- **Cold-start (`demo-cold-start`)**: vetor construído a partir de `body_type`, idade e nota alvo `9/10`, com guarda `ensureNonZeroVector()` para evitar vetores nulos (que produzem `NaN` no operador `<=>` do `pgvector`).

![Anatomia do Embedding de 89 Dimensões](docs/images/05-anatomia-vetor-89d.png)

---

## Dataset Real: Rent the Runway

O projeto utiliza dados reais do dataset público **Rent the Runway** (*Clothing Fit Dataset for Size Recommendation*):

- **192.544 avaliações brutas** em streaming NDJSON (`192.278` pares únicos usuário × item após deduplicação de 266 duplicatas)
- **5.850 produtos únicos** distribuídos em **68 categorias**
- **105.571 usuárias únicas**, idade média de **33,85 anos** e tamanho médio **12,25**

![Radiografia Real do Dataset Rent the Runway](docs/images/06-dataset-distribuicao.png)

### Como baixar o dataset (`archive.zip`)

Por boas práticas de versionamento e direitos de distribuição, o arquivo `archive.zip` (~41,6 MB) não é commitado no Git. Antes de subir o ambiente pela primeira vez:

1. Baixe o dataset no Kaggle: [Clothing Fit Dataset for Size Recommendation](https://www.kaggle.com/datasets/rmisra/clothing-fit-dataset-for-size-recommendation)
2. Salve ou renomeie o arquivo compactado na raiz do repositório como **`archive.zip`** (contendo `renttherunway_final_data.json`).

Por padrão, o parser streaming ([`src/ingest/datasetParser.js`](src/ingest/datasetParser.js)) carrega um recorte curado rápido para desenvolvimento (`INGEST_MAX_ITEMS=600`, `INGEST_MAX_USERS=120`, `INGEST_MIN_USER_INTERACTIONS=5`). Para ingerir todos os 5.850 itens, basta definir `INGEST_MAX_ITEMS=0`.

---

## Telas da Aplicação

| Perfil, Histórico e Catálogo (`pgvector 89d`) | Treinamento em Web Worker com TFVisor (40 épocas) |
| :---: | :---: |
| ![Perfil e Catálogo](docs/images/01-app-catalogo-perfil.png) | ![Treinamento no TFVisor](docs/images/02-treinamento-tfvisor.png) |

**Re-ranking Top-50 (`pgvector` + TensorFlow.js)**

![Recomendações Re-ranqueadas](docs/images/03-recomendacoes-reranking.png)

---

## Arquitetura de Containers e Kubernetes

Os serviços são desacoplados em três responsabilidades: banco vetorial (`postgres`), job one-shot idempotente de carga (`ingest`) e servidor web/API (`app`), com imagens multi-stage definidas no [`Dockerfile`](Dockerfile) (`base`, `dev`, `app` sem `archive.zip` rodando como `USER node`, e `ingest` autocontida).

![Topologia Docker e Kubernetes](docs/images/07-topologia-docker-k8s.png)

---

## Desenvolvimento Local com Docker Compose

### Pré-requisitos
- Docker + Docker Compose v2
- Arquivo `archive.zip` na raiz do projeto (veja seção [Como baixar o dataset](#como-baixar-o-dataset-archivezip))

```bash
# 1. Subir PostgreSQL + pgvector, rodar ingestão streaming e iniciar a aplicação (hot-reload)
docker compose up -d --build

# 2. Acompanhar logs
docker compose logs -f

# 3. Acessar no navegador
# http://localhost:3000
```

> Caso a porta `3000` esteja em uso na sua máquina, informe outra porta via variável de ambiente:
> `APP_HOST_PORT=3001 docker compose up -d`

### Atalhos via `Makefile`

- `make dev` — sobe todos os containers com build
- `make test` — executa os testes unitários e de integração (`11` testes via `node --test`)
- `make test-unit` — executa apenas os testes unitários (`datasetParser` e `featureEncoder`)
- `make test-integration` — executa os testes de integração contra o PostgreSQL + `pgvector`
- `make reseed` — força reprocessamento do `archive.zip` (`INGEST_FORCE=true`)
- `make down` — derruba o ambiente Docker Compose

Para carregar todos os **5.850 itens** do catálogo completo:

```bash
INGEST_MAX_ITEMS=0 INGEST_MAX_USERS=500 INGEST_FORCE=true docker compose run --rm ingest
```

---

## Execução no Kubernetes (Minikube com YAML puro)

Os manifests em [`k8s/`](k8s/) provisionam o namespace isolado `ecommerce-recommender` com `ConfigMap`, `Secret`, `StatefulSet` + `PVC` (`1Gi`), `Job` one-shot de ingestão e `Deployment` + `Service` (`NodePort 30080`):

```bash
# 1. Iniciar o cluster Minikube
minikube start

# 2. Construir as imagens locais e carregá-las no Minikube
make k8s-build

# 3. Aplicar manifests e aguardar StatefulSet, Job de ingestão e Deployment
make k8s-up

# 4. Verificar recursos criados
make k8s-status

# 5. Abrir a aplicação no navegador
minikube service app -n ecommerce-recommender
```

---

## Endpoints da API REST

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Status do banco, extensão `vector`, dimensão e contagens |
| `GET` | `/api/products?page=1&limit=24&category=` | Catálogo paginado com filtro opcional por categoria |
| `GET` | `/api/users` | Lista usuários ordenados por histórico + usuário cold-start |
| `GET` | `/api/users/:id` | Detalhes de um usuário e seu histórico de compras |
| `GET` | `/api/users/:id/candidates?k=50` | **Estágio 1**: busca ANN Top-K no `pgvector` via `<=>` + HNSW |
| `POST` | `/api/users/:id/purchases` | Registra compra (`{ productId }`) e recalcula o vetor 89d em transação SQL |
| `DELETE` | `/api/users/:id/purchases/:productId` | Remove compra e recalcula o vetor 89d |
| `GET` | `/api/training-data?maxPairs=3000` | Gera pares balanceados `[userVec || prodVec]` (`178d`) para o Web Worker |

---

## Estrutura do Projeto

```text
.
├── compose.yaml               # Orquestração local (postgres, ingest, app)
├── Dockerfile                 # Multi-stage: base, dev, app, ingest
├── Makefile                   # Atalhos para Docker Compose, testes e Minikube
├── db/
│   └── init.sql               # Extensão vector, tabelas e índice HNSW
├── k8s/                       # Manifests YAML puros (00-namespace .. 04-app)
├── docs/images/               # Diagramas, gráficos do dataset e prints da UI
├── src/
│   ├── shared/
│   │   └── featureEncoder.js  # Codificador determinístico de 89 dimensões
│   ├── ingest/
│   │   ├── datasetParser.js   # Parser streaming do archive.zip (yauzl)
│   │   └── seed.js            # Carga idempotente em lotes no PostgreSQL
│   ├── server/
│   │   ├── app.js, config.js, db.js, index.js
│   │   ├── routes/            # health, products, users, training
│   │   └── services/
│   │       └── vectorRepository.js
│   └── public/                # Frontend MVC + Web Worker TensorFlow.js + TFVisor
└── tests/
    ├── unit/                  # Testes de featureEncoder e datasetParser
    └── integration/           # Testes end-to-end da API contra pgvector
```

---

## Licença

Distribuído sob a licença **MIT**. Consulte [`LICENSE`](./LICENSE) para mais detalhes.
