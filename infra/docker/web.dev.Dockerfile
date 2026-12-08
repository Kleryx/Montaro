# Imaginea de dezvoltare pentru aplicația web. Codul se montează din repo în /app.
FROM node:26-alpine

RUN corepack enable

WORKDIR /app
EXPOSE 3000
CMD ["sh", "-c", "pnpm install --frozen-lockfile && pnpm --filter @montaro/web dev"]
