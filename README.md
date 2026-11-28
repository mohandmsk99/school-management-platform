# School Management Platform

Multi-school education platform with a shared web/API identity and authorization model, Telegram bot, and background worker.

## Workspace

- `apps/web` — Next.js web application (scaffold)
- `apps/api` — NestJS API (scaffold)
- `apps/telegram-bot` — grammY bot (scaffold)
- `apps/worker` — background worker (scaffold)
- `packages/*` — shared contracts, validation, authorization, database, and UI packages

## Requirements

- Node.js `>=22.16.0`
- pnpm `10.8.1` (pinned through `packageManager`)

## Getting started

```bash
corepack enable
corepack prepare pnpm@10.8.1 --activate
pnpm install
pnpm typecheck
pnpm test
```

Copy the relevant `.env.example` files to local environment files and provide development-only credentials. Never commit secrets. Database migrations and Neon changes are intentionally not part of this bootstrap.

## Current status

This repository is being bootstrapped incrementally. The apps and packages are initial scaffolds, not production-ready features. See `docs/` for architecture and development notes.
