import asyncio
import json
from pathlib import Path
import sys
import time

from websockets.asyncio.server import serve

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "tts"))
import tikfinity


def fixture(msg="777", **fields):
    return json.dumps({"event": "chat", "data": {
        "msgId": msg, "roomId": "123", "uniqueId": "luna", "nickname": "Luna",
        "isModerator": True, "comment": "Saludos desde TikTok", **fields,
    }})


def test_tikfinity_accepts_flat_and_nested_chat_without_other_events():
    message = tikfinity.normalize(fixture(createTime=str(int(time.time()))), "es")
    assert message["id"] == "tiktok:123:777"
    assert message["source"] == "tiktok" and message["language"] == "es"
    assert message["roles"] == ["viewer", "mod"]
    nested = json.dumps({"event": "chat", "data": {"user": {"uniqueId": "mar", "isSubscriber": True},
        "comment": "Hello", "common": {"msgId": 50, "roomId": 9}}})
    assert tikfinity.normalize(nested, "en")["roles"] == ["viewer", "subscriber"]
    assert tikfinity.normalize(nested, "en")["id"] == "tiktok:9:50"
    assert tikfinity.normalize('{"event":"gift","data":{}}', "es") is None
    assert tikfinity.normalize(fixture(createTime=str(int(time.time()) - 60)), "es") is None
    assert tikfinity.normalize(fixture(comment=False), "es") is None
    assert tikfinity.normalize("mensaje incompleto", "es") is None


def test_local_websocket_preserves_cursor_and_deduplicates_after_reconnect(monkeypatch):
    async def scenario():
        attempts = 0
        async def provider(websocket):
            nonlocal attempts
            attempts += 1
            await websocket.send(fixture())
            if attempts == 1:
                await websocket.close()
            else:
                await websocket.send(fixture("778"))
                await websocket.wait_closed()

        async with serve(provider, "127.0.0.1", 0) as relay:
            monkeypatch.setattr(tikfinity, "PORT", relay.sockets[0].getsockname()[1])
            connection = tikfinity.Session()
            started = await connection.start("en")
            try:
                async def delivered():
                    while connection.cursor < 2:
                        await asyncio.sleep(.02)
                await asyncio.wait_for(delivered(), 5)
                status = connection.status(0, started["epoch"])
                assert status["state"] == "connected"
                assert attempts == 2
                assert [event["language"] for event in status["events"]] == ["en", "en"]
                assert connection.status(2, started["epoch"])["events"] == []
                assert connection.status(0, "other-session")["events"] == []
            finally:
                await connection.stop()
            assert connection.status()["state"] == "idle"
            assert connection.status()["epoch"] != started["epoch"]
    asyncio.run(scenario())


def test_follow_without_message_id_is_visible_and_deduplicated_even_when_alert_disabled(tmp_path, monkeypatch):
    from tiktok_alerts import Alerts, Rule
    settings = Alerts(tmp_path)
    monkeypatch.setattr(tikfinity.tiktok_alerts, "alerts", settings, raising=False)
    session = tikfinity.Session()
    # The envelope uses TikFinity's "follow" event and a flat user payload.
    raw = json.dumps({"event": "follow", "data": {"uniqueId": "luna", "nickname": "Luna"}})
    session.receive(raw, "es")
    session.receive(raw, "es")
    assert settings.poll(None) is None
    rows = session.status(0, session.epoch)["events"]
    assert len(rows) == 1
    assert rows[0]["metadata"] == {"event": "follow"}
    assert rows[0]["user"] == "Luna"
    assert rows[0]["text"] == "Empezó a seguir al creador"
    assert session.status(1, session.epoch)["events"] == []

    settings.save("follow", Rule(enabled=True, text="¡Bienvenida, {usuario}!"))
    another = json.dumps({"event": "follow", "data": {"uniqueId": "mar", "nickname": "Mar"}})
    session.receive(another, "es")
    session.receive(another, "es")
    assert session.status(1, session.epoch)["events"][0]["user"] == "Mar"
    alert = settings.poll(None)
    assert alert["text"] == "¡Bienvenida, Mar!"
    assert settings.poll(alert["id"]) is None


def test_only_completed_gifts_are_visible_and_chat_keeps_distinct_ids(tmp_path, monkeypatch):
    settings = tikfinity.tiktok_alerts.Alerts(tmp_path)
    monkeypatch.setattr(tikfinity.tiktok_alerts, "alerts", settings, raising=False)
    session = tikfinity.Session()

    def send_gift(repeat_end, count):
        session.receive(json.dumps({"event": "gift", "data": {
            "msgId": "777", "roomId": "123", "uniqueId": "luna", "giftType": 1,
            "repeatEnd": repeat_end, "repeatCount": count, "giftName": "Rose",
        }}), "en")

    send_gift(False, 2)
    assert session.cursor == 0
    send_gift(True, 3)
    send_gift(True, 3)
    session.receive(fixture(), "en")
    status = session.status(0, session.epoch)
    assert [item["id"] for item in status["events"]] == ["tiktok:123:gift:777", "tiktok:123:777"]
    assert status["events"][0]["metadata"] == {"event": "gift", "gift": "Rose", "count": 3}
    assert status["events"][0]["text"] == "Sent Rose ×3"
    assert settings.poll(None) is None
