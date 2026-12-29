# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY . .
# Every copy of the app must use the same key, or a form rendered by one copy
# cannot be submitted to another. Next.js puts it into the build, so it comes in
# as a build secret and never as a build argument (those stay in the image history).
ARG DEPLOYMENT_VERSION
ENV NEXT_TELEMETRY_DISABLED=1
RUN --mount=type=secret,id=actions_key,env=NEXT_SERVER_ACTIONS_ENCRYPTION_KEY \
    DEPLOYMENT_VERSION=$DEPLOYMENT_VERSION npx next build
RUN npx esbuild scripts/migrate.ts --bundle --platform=node --external:pg-native --outfile=migrate.cjs

# One image for both jobs, so the app and its migrations always come from the
# same commit:
#   node server.js    the app (default)
#   node migrate.cjs  applies the migrations, then exits
FROM node:22-bookworm-slim AS app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static .next/static
COPY --from=build /app/migrate.cjs ./
COPY db/migrations db/migrations
USER node
EXPOSE 3000
CMD ["node", "server.js"]
