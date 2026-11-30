import hashlib
import ipaddress
import json
from urllib.parse import urlsplit

from fastapi import HTTPException

from app.core.config import get_settings
from app.schemas import ProjectCreate


def target_configuration(configuration: ProjectCreate) -> tuple[str, str]:
    settings = get_settings()
    try:
        base = urlsplit(configuration.base_url)
        route = urlsplit(configuration.route)
        if base.scheme not in {"http", "https"} or not base.hostname:
            raise ValueError
        if base.username or base.password or base.query or base.fragment:
            raise ValueError
        if route.scheme or route.netloc or not configuration.route.startswith("/"):
            raise ValueError
        if configuration.route.startswith("//") or "\\" in configuration.route or route.fragment:
            raise ValueError
        fixture = (
            settings.allow_fixture_target
            and base.hostname == settings.fixture_host
            and base.port == settings.fixture_port
        )
        if not fixture:
            if base.port not in {None, 80, 443}:
                raise ValueError
            if base.hostname in {"localhost", "metadata.google.internal"}:
                raise ValueError
            try:
                if not ipaddress.ip_address(base.hostname).is_global:
                    raise ValueError
            except ValueError as exc:
                # A non-IP hostname is validated again and DNS-pinned by the egress proxy.
                if ":" in base.hostname or base.hostname.replace(".", "").isdigit():
                    raise ValueError from exc
            if "." not in base.hostname:
                raise ValueError
        url = configuration.base_url.rstrip("/") + configuration.route
        identity = {
            "url": url,
            "width": configuration.viewport_width,
            "height": configuration.viewport_height,
            "browser": "chromium",
            "ready": configuration.ready_selector,
            "masks": configuration.mask_selectors,
        }
        return url, hashlib.sha256(json.dumps(identity, sort_keys=True).encode()).hexdigest()
    except (ValueError, TypeError) as exc:
        raise HTTPException(422, "Target URL or route is not permitted") from exc
