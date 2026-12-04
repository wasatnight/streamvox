"""Official Kick application token, subscription, and signing-key access."""
import json
import time
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from cryptography.hazmat.primitives.serialization import load_pem_public_key
from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey

API = "https://api.kick.com/public/v1/"
TOKEN = "https://id.kick.com/oauth/token"
EVENT = "chat.message.sent"


class KickUnavailable(Exception):
    """Kick rejected a request or could not be reached."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(url, *, token=None, form=None, body=None):
    headers = {"Accept": "application/json"}
    content = None
    if token:
        headers["Authorization"] = "Bearer " + token
    if form is not None:
        headers["Content-Type"] = "application/x-www-form-urlencoded"
        content = urlencode(form).encode()
    if body is not None:
        headers["Content-Type"] = "application/json"
        content = json.dumps(body).encode()
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(Request(url, content, headers), timeout=4) as response:
            data = response.read(1024 * 1024 + 1)
            if len(data) > 1024 * 1024:
                raise KickUnavailable()
            return json.loads(data)
    except (HTTPError, URLError, OSError, ValueError):
        raise KickUnavailable() from None


class KickAPI:
    def __init__(self, client_id, client_secret):
        self.client_id = client_id
        self.client_secret = client_secret
        self.token = ""
        self.token_until = 0
        self.key = None
        self.key_until = 0
        self.refresh_after = 0
        self.key_lock = Lock()

    def app_token(self):
        if time.monotonic() < self.token_until:
            return self.token
        result = request(TOKEN, form={"grant_type": "client_credentials", "client_id": self.client_id,
                                     "client_secret": self.client_secret})
        try:
            self.token = result["access_token"]
            self.token_until = time.monotonic() + max(1, int(result["expires_in"]) - 60)
            return self.token
        except (TypeError, KeyError, ValueError):
            raise KickUnavailable() from None

    def ensure_subscription(self, slug, broadcaster_id=None):
        token = self.app_token()
        try:
            if broadcaster_id is None:
                channels = request(API + "channels?" + urlencode({"slug": slug}), token=token)["data"]
                broadcaster_id = next(int(channel["broadcaster_user_id"]) for channel in channels
                                      if channel["slug"].lower() == slug)
            subscriptions = request(API + "events/subscriptions?" + urlencode(
                {"broadcaster_user_id": broadcaster_id}), token=token)["data"]
            ids = {sub["id"] for sub in subscriptions if sub["event"] == EVENT and sub["version"] == 1
                   and sub["method"] == "webhook" and sub["broadcaster_user_id"] == broadcaster_id}
            if not ids:
                created = request(API + "events/subscriptions", token=token, body={
                    "broadcaster_user_id": broadcaster_id, "events": [{"name": EVENT, "version": 1}], "method": "webhook",
                })["data"]
                ids = {sub["subscription_id"] for sub in created
                       if sub["name"] == EVENT and sub["version"] == 1 and sub.get("subscription_id") and not sub.get("error")}
            if not ids:
                raise KickUnavailable()
            return broadcaster_id, ids
        except (KeyError, TypeError, ValueError, StopIteration, AttributeError, KickUnavailable):
            self.token_until = 0
            raise KickUnavailable() from None

    def public_key(self, refresh=False):
        with self.key_lock:
            now = time.monotonic()
            if self.key is not None and ((not refresh and now < self.key_until) or now < self.refresh_after):
                return self.key
            if now < self.refresh_after:
                raise KickUnavailable()
            self.refresh_after = now + 30
            try:
                pem = request(API + "public-key")["data"]["public_key"]
                key = load_pem_public_key(pem.encode("ascii"))
                if not isinstance(key, RSAPublicKey):
                    raise ValueError()
            except (ValueError, TypeError, KeyError, AttributeError):
                raise KickUnavailable() from None
            self.key = key
            self.key_until = now + 3600
            return key
