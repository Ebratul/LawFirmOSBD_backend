# tools: migrations, the first Super Admin and the storage check. It has every dependency.
FROM node:24-alpine AS tools
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
USER node

FROM node:24-alpine AS packages
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# api: what runs all day.
FROM node:24-alpine AS api
ENV NODE_ENV=production
WORKDIR /app
COPY --from=packages /app/node_modules ./node_modules
COPY --from=tools /app/dist ./dist
COPY package.json ./
USER node
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s CMD wget -q -O /dev/null http://127.0.0.1:5000/api/v1/health
CMD ["node", "dist/server.js"]
