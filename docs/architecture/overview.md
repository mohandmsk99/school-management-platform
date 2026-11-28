# Architecture overview

The platform starts as a modular monorepo: Next.js web app, NestJS API, grammY Telegram bot, and a background worker. All clients must use the API and shared authorization services; clients never connect directly to Neon.

Multi-school authorization is based on the authenticated global user, active school membership, current roles, and resource-specific assignments or parent links. Database RLS and composite foreign keys are required before production use.

This document is a scaffold. Detailed module boundaries and data contracts will be added in subsequent accepted stages.
