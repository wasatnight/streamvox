import json
from pathlib import Path
import sys
from uuid import uuid4

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import obs
import streamvox
import tikfinity
import tiktok_alerts


def test_alerts_deliver_follow_and_completed_streak_once_with_private_media(tmp_path, monkeypatch):
    settings = tiktok_alerts.Alerts(tmp_path)
    monkeypatch.setattr(tiktok_alerts, "alerts", settings)
    monkeypatch.setattr(obs, "bridge", obs.Bridge())
    client = TestClient(streamvox.app, base_url="http://127.0.0.1:4783", headers={"X-StreamVox": "local"})
    base = "/v1/tiktok/alerts"
    assert not client.get(base).json()["follow"]["enabled"]
    assert client.post(base + "/follow", json={"enabled": True, "text": "Follow de {usuario}"}).status_code == 200
    assert client.post(base + "/gift", json={"enabled": True, "text": "{usuario}: {regalo} x{cantidad}"}).status_code == 200
    assert client.post(base + "/gift/media/video", content=b"<script>alert(0)</script>").status_code == 422
    wav = b"RIFF\x24\x00\x00\x00WAVEfmt "
    assert client.post(base + "/gift/media/audio", content=wav).status_code == 200
    assert tiktok_alerts.Alerts(tmp_path).settings("gift")["audio"] == "WAV"

    session = tikfinity.Session()
    def send(kind, **fields):
        session.receive(json.dumps({"event": kind, "data": {"nickname": "Luna", "uniqueId": "luna", **fields}}), "es")

    send("follow", msgId="123")
    send("follow", msgId="123")
    send("gift", msgId="124", giftType=1, repeatEnd=False, repeatCount=1, giftName="Rosa")
    send("gift", msgId="124", giftType=1, repeatEnd=True, repeatCount=3, giftName="Rosa")
    send("gift", msgId="124", giftType=1, repeatEnd=True, repeatCount=3, giftName="Rosa")
    activity = session.status(0, session.epoch)["events"]
    assert session.cursor == 2
    assert [item["metadata"]["event"] for item in activity] == ["follow", "gift"]
    assert activity[1]["metadata"] == {"event": "gift", "gift": "Rosa", "count": 3}

    token = client.post("/v1/obs/link").json()["url"].split("#")[1]
    headers = {"Authorization": "Bearer " + token}
    receiver = {"id": str(uuid4())}
    follow = client.post("/obs/receiver", json=receiver, headers=headers).json()["alert"]
    assert follow["text"] == "Follow de Luna"
    gift = client.post("/obs/receiver", json=dict(receiver, alert=follow["id"]), headers=headers).json()["alert"]
    assert gift["text"] == "Luna: Rosa x3"
    asset = "/obs/alert-media/gift/audio?consumer=" + receiver["id"]
    assert client.get(asset).status_code == 403
    assert client.get(asset, headers=headers).content == wav
    assert "alert" not in client.post("/obs/receiver", json=dict(receiver, alert=gift["id"]), headers=headers).json()
    assert client.post("/v1/obs/alert-test/gift").status_code == 204
    assert client.post("/obs/receiver", json=receiver, headers=headers).json()["alert"]["kind"] == "gift"
    assert client.delete(base + "/gift/media/audio").status_code == 204
    assert client.get(base + "/gift/media/audio").status_code == 404
