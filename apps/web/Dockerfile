# Built from the repository root: the Nx workspace files live there, not in apps/web.

# Build stage: Node and node_modules stay out of the image that runs.
FROM node:26-slim AS build
WORKDIR /app

# Dependencies first, so editing code does not reinstall them.
COPY package.json package-lock.json .npmrc ./
RUN npm ci

COPY nx.json tsconfig.base.json ./
COPY apps/web apps/web
# The daemon and cache only help repeated local builds; here they would be dead weight.
RUN NX_DAEMON=false npx nx build web --skip-nx-cache

FROM nginx:1.29-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/apps/web/browser /usr/share/nginx/html
EXPOSE 80
