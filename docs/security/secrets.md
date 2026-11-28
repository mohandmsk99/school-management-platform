# Secrets handling

- Never commit passwords, database URLs, Telegram bot tokens, session secrets, or API keys.
- Use environment-specific secret storage in deployment environments.
- Do not expose server environment variables to browser bundles.
- The Telegram bot must fail closed when its token is missing.
- Database access must use a least-privilege runtime role after its design and RLS policies are implemented and tested.
