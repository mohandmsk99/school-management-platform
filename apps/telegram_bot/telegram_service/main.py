from aiogram import Bot


def create_bot(token: str) -> Bot:
    normalized_token = token.strip()
    if not normalized_token:
        raise ValueError("A non-empty Telegram bot token is required")

    return Bot(token=normalized_token)
