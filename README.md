# School Management Platform

A multi-school education platform designed around strict school-data isolation, verified identity, academic administration, assessments, and school-specific Telegram integration.

## Project status

The repository is being established from an initial documentation-only baseline. The default branch currently does not contain the application source code or a recognized application build manifest. Product requirements and the delivery sequence are documented, but they must not be mistaken for implemented or deployed features.

## Start here

- [Project baseline](docs/PROJECT_BASELINE.md) — approved product requirements, security principles, current repository findings, and delivery sequence.

## Development and safety

- Build and validate changes on isolated development branches.
- Keep secrets out of source control.
- Use least privilege and deny-by-default authorization.
- Review database migrations and access-control changes before applying them.
- Do not deploy untested changes to production.
