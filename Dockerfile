# --- Build Stage ---
FROM oven/bun:alpine AS build
WORKDIR /app

# Runtime libs untuk Prisma & native deps di Alpine (musl)
RUN apk add --no-cache openssl libc6-compat gcompat python3 make g++

# Copy manifest files
COPY package.json bun.lock ./

# Install dependencies (skip lifecycle scripts)
RUN bun install --ignore-scripts --frozen-lockfile

COPY . .

# Generate Prisma client untuk Alpine (musl) target
ENV PRISMA_GENERATE_SKIP_AUTOINSTALL=true
RUN ./node_modules/.bin/prisma generate

# --- Run Stage ---
FROM oven/bun:alpine AS run
WORKDIR /app

# Runtime libraries required by Prisma & native deps on Alpine
RUN apk add --no-cache openssl libc6-compat gcompat

# Copy app (source + node_modules dengan binary musl dari build stage)
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app ./

EXPOSE 4000

USER 1000:1000

# Default start command using bun
CMD ["bun", "src/index.ts"]
