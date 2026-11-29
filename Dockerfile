# Stage 1: build the Angular frontend.
FROM node:24-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build -- --configuration=production

# Stage 2: install backend dependencies.
FROM node:24-alpine AS backend-build
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

# Stage 3: runtime. Copy only what is needed to serve the app.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=backend-build /app/node_modules ./node_modules
COPY --from=frontend-build /app/frontend/dist/frontend/browser ./public
COPY server.ts ./
COPY openapi.json ./
RUN mkdir -p data && chown -R node:node data
USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "server.ts"]
