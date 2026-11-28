# Development setup

1. Install Node.js 22.16 or newer.
2. Enable Corepack and activate pnpm 10.8.1.
3. Run `pnpm install` from the repository root.
4. Start an app using its workspace script.
5. Use development-only environment variables; never commit `.env` files or credentials.

Neon migrations and production connectivity are deliberately excluded from the initial scaffold.
