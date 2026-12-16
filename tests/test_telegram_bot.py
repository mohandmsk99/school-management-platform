import pytest

from telegram_service.main import create_bot


def test_bot_factory_rejects_an_empty_token() -> None:
    with pytest.raises(ValueError, match="non-empty Telegram bot token"):
        create_bot("   ")
