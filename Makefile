.PHONY: dev down logs reseed test test-unit test-integration k8s-build k8s-up k8s-status k8s-logs k8s-down k8s-reseed

# --- Ambiente de Desenvolvimento (Docker Compose) ---
dev:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f

reseed:
	INGEST_FORCE=true docker compose run --rm ingest

test-unit:
	docker compose run --rm --no-deps app npm run test:unit

test-integration:
	docker compose exec app npm run test:integration

test: test-unit test-integration

# --- Ambiente Kubernetes (Minikube com YAML puro em k8s/) ---
k8s-build:
	docker build --target app -t ecommerce-recommender-app:local .
	docker build --target ingest -t ecommerce-recommender-ingest:local .
	minikube image load ecommerce-recommender-app:local
	minikube image load ecommerce-recommender-ingest:local

k8s-up:
	kubectl apply -f k8s/
	kubectl -n ecommerce-recommender rollout status statefulset/postgres --timeout=180s
	kubectl -n ecommerce-recommender wait --for=condition=complete job/ingest-dataset --timeout=180s
	kubectl -n ecommerce-recommender rollout status deployment/app --timeout=180s

k8s-status:
	kubectl -n ecommerce-recommender get pods,svc,pvc,job

k8s-logs:
	kubectl -n ecommerce-recommender logs -l app=app --tail=100 -f

k8s-reseed:
	kubectl -n ecommerce-recommender delete job ingest-dataset --ignore-not-found
	kubectl apply -f k8s/03-ingest-job.yaml
	kubectl -n ecommerce-recommender wait --for=condition=complete job/ingest-dataset --timeout=180s

k8s-down:
	kubectl delete -f k8s/ --ignore-not-found
