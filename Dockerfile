FROM node:22-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

COPY backend/src ./src
COPY backend/scripts ./scripts
COPY backend/GiaSu2T_Final.sql ./GiaSu2T_Final.sql
COPY frontend /app/frontend

USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
