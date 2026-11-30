.PHONY: setup up down logs check test e2e
setup:
	python3 scripts/setup_env.py
up:
	docker compose up --build -d --wait --wait-timeout 180
down:
	docker compose down
logs:
	docker compose logs --tail=100 -f
check:
	npm run check
	cd apps/api && .venv/bin/ruff check . && .venv/bin/mypy app
test:
	npm test
	cd apps/api && .venv/bin/pytest
e2e:
	npm run test:e2e
