from hashlib import sha256
import hmac
from pathlib import Path
import sys
from types import SimpleNamespace

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import desktop_instance
import streamvox


def test_instance_proves_ownership_and_only_accepts_local_idle_recovery(monkeypatch):
    monkeypatch.delenv("STREAMVOX_DESKTOP_OWNER", raising=False)
    monkeypatch.delenv("STREAMVOX_DESKTOP_SESSION", raising=False)
    server = SimpleNamespace(should_exit=False)
    busy = True
    owner = desktop_instance.Instance(server, lambda: busy)
    monkeypatch.setattr(desktop_instance, "instance", owner)
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4783", headers={"X-StreamVox": "local"})
    challenge = "f" * 32
    proof = hmac.new(owner.token.encode(), f"{challenge}:development:0".encode(), sha256).hexdigest()
    path = "/v1/local-instance"
    assert client.get(path, params={"challenge": challenge}).text == proof
    assert client.get(path, params={"challenge": challenge}, headers={"Origin": "http://127.0.0.1:5173"}).status_code == 404
    assert client.post(path + "/shutdown").status_code == 404
    auth = {"X-StreamVox-Instance": owner.token}
    assert client.post(path + "/shutdown", headers=auth).status_code == 409
    assert not server.should_exit
    busy = False
    assert client.post(path + "/shutdown", headers=auth).status_code == 204
    assert server.should_exit
