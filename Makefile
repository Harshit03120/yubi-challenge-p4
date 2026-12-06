.PHONY: test run serve build-ui

build-ui:
	cd frontend && npm ci && npm run build

test:
	npm test

run:
	npm run run

serve:
	npm run serve
