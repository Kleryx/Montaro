"""Discovery of the providers: `modules/integrations_<name>/provider.py` exports `PROVIDER`."""

from montaro_api.core.errors import AppError
from montaro_api.core.registry import load_extension, module_names
from montaro_api.modules.integrations.base import PROVIDER_NAMES, Provider
from montaro_api.modules.integrations.tokens import not_configured

PREFIX = "integrations_"


def discover() -> dict[str, Provider]:
    found: dict[str, Provider] = {}
    for module in module_names():
        if not module.startswith(PREFIX):
            continue
        ext = load_extension(module, "provider")
        provider = getattr(ext, "PROVIDER", None) if ext is not None else None
        if provider is None:
            continue
        if provider.name in found:
            raise ValueError(f"integration provider {provider.name!r} declared twice")
        found[provider.name] = provider
    return found


def get_provider(name: str) -> Provider:
    """The configured provider; `404` for an unknown name, `503` when it is not available."""
    if name not in PROVIDER_NAMES:
        raise AppError("not_found", 404, "Unknown integration.")
    provider = discover().get(name)
    if provider is None or not provider.is_configured():
        raise not_configured()
    return provider
