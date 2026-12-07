"""Notification settings, read from `MONTARO_NOTIFICATIONS_*` environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings

from montaro_api.core.config import module_settings_config


class NotificationSettings(BaseSettings):
    model_config = module_settings_config("notifications")

    expo_push_url: str = "https://exp.host/--/api/v2/push/send"
    expo_receipts_url: str = "https://exp.host/--/api/v2/push/getReceipts"
    # Optional: only needed when the Expo project enforces push security.
    expo_access_token: str | None = None
    daily_limit: int = 20


@lru_cache
def get_notification_settings() -> NotificationSettings:
    return NotificationSettings()
