# syntax=docker/dockerfile:1
# Administration Wisal (équipe) : image Node autonome (sortie « standalone » de Next.js).

FROM node:22-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
# Les variables NEXT_PUBLIC_* sont figées dans le code au moment du build : elles se passent en --build-arg.
ARG NEXT_PUBLIC_API_URL=https://api.example.ma
ARG NEXT_PUBLIC_SITE_URL=https://www.example.ma
ARG NEXT_PUBLIC_MEDIA_URL=https://media.example.ma
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_MEDIA_URL=$NEXT_PUBLIC_MEDIA_URL \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build
# Commit construit, lu par wisal-doctor (A12-10) : --build-arg WISAL_COMMIT, sinon références Git du contexte
ARG WISAL_COMMIT=
RUN node scripts/version-image.mjs > VERSION

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3200 \
    HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 wisal && adduser -S -u 1001 -G wisal wisal
COPY --from=build --chown=wisal:wisal /app/.next/standalone ./
COPY --from=build --chown=wisal:wisal /app/.next/static ./.next/static
COPY --from=build --chown=wisal:wisal /app/public ./public
COPY --from=build --chown=wisal:wisal /app/VERSION ./VERSION
USER wisal
EXPOSE 3200
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3200/connexion || exit 1
CMD ["node", "server.js"]
