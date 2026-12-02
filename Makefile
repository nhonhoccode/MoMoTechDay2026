# TrustLens AI — các lệnh thường dùng
.DEFAULT_GOAL := help
COMPOSE := docker compose

.PHONY: help up down restart build logs ps test acceptance seed purge-demo migrate revision psql shell health sources model clean deploy-production

help: ## Hiện danh sách lệnh
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

up: ## Khởi động toàn bộ stack (build nếu cần)
	@test -f .env || cp .env.example .env
	$(COMPOSE) up -d --build
	@echo "→ http://localhost:8080   (API docs: http://localhost:8080/docs)"

down: ## Dừng toàn bộ stack
	$(COMPOSE) down

clean: ## Dừng và XÓA SẠCH dữ liệu (volume)
	$(COMPOSE) down -v

restart: ## Khởi động lại backend
	$(COMPOSE) restart backend

build: ## Build lại image
	$(COMPOSE) build

logs: ## Theo dõi log backend
	$(COMPOSE) logs -f backend

ps: ## Trạng thái container
	$(COMPOSE) ps

test: ## Chạy unit test trong container
	$(COMPOSE) exec backend pytest -q

acceptance: ## Chạy 14 kịch bản kiểm thử đầu-cuối
	python3 scripts/acceptance_test.py

seed: ## Seed lại dữ liệu
	$(COMPOSE) exec backend python -m app.seeds.seed

purge-demo: ## Xóa toàn bộ dữ liệu DEMO
	$(COMPOSE) exec backend python -m app.seeds.seed --purge-demo

migrate: ## Chạy migration
	$(COMPOSE) exec backend alembic upgrade head

revision: ## Tạo migration mới: make revision m="mô tả"
	$(COMPOSE) exec backend alembic revision --autogenerate -m "$(m)"

psql: ## Mở psql
	$(COMPOSE) exec db psql -U trustlens -d trustlens

shell: ## Mở shell trong container backend
	$(COMPOSE) exec backend bash

health: ## Kiểm tra health
	@curl -s localhost:8080/api/v1/health | python3 -m json.tool

sources: ## Trạng thái nguồn threat intelligence
	@curl -s localhost:8080/api/v1/system/sources | python3 -m json.tool

model: ## Chỉ số mô hình
	@curl -s localhost:8080/api/v1/system/model | python3 -m json.tool

deploy-production: ## Pull nhánh prod/v1 và deploy stack production trên VPS
	@set -eu; \
	mkdir -p "$$HOME/.cache/momotechday"; \
	exec 9>"$$HOME/.cache/momotechday/deploy.lock"; \
	flock --wait 1800 9; \
	if [ -n "$$(git status --porcelain)" ]; then \
		echo 'Refusing to deploy with local source changes.' >&2; \
		exit 1; \
	fi; \
	git fetch origin +refs/heads/prod/v1:refs/remotes/origin/prod/v1; \
	if [ "$$(git branch --show-current)" != 'prod/v1' ]; then \
		if git show-ref --verify --quiet refs/heads/prod/v1; then \
			git switch prod/v1; \
		else \
			git switch --no-track -c prod/v1 refs/remotes/origin/prod/v1; \
			git branch --set-upstream-to=origin/prod/v1 prod/v1; \
		fi; \
	fi; \
	git merge --ff-only origin/prod/v1; \
	bash scripts/deploy-production.sh
