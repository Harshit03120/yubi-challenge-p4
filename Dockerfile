FROM node:22-slim AS ui-builder
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM node:22-slim
WORKDIR /app

ENV NODE_ENV=production

COPY package*.json Makefile ./
RUN npm ci --omit=dev
COPY src ./src
COPY tests ./tests
COPY --from=ui-builder /ui/dist ./frontend/dist

EXPOSE 8000
CMD ["npm", "run", "cli"]
