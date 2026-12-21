"""Identify this process for the Windows launcher and accept authenticated recovery."""

from hashlib import sha256
import hmac
import os
from pathlib import Path
import re
import secrets
import socket

from fastapi import APIRouter, HTTPException, Request, Response


router = APIRouter(prefix="/v1/local-instance")
instance = None


class Instance:
    def __init__(self, server, busy):
        self.server = server
        self.busy = busy
        self.token = secrets.token_hex(32)
        owner = os.environ.get("STREAMVOX_DESKTOP_OWNER", "")
        self.owner = int(owner) if re.fullmatch(r"[0-9]{1,10}", owner) else 0
        self.mode = "desktop" if self.owner > 0 and os.environ.get("STREAMVOX_DESKTOP_SESSION") else "development"
        if self.mode == "development":
            self.owner = 0

    def proof(self, challenge):
        info = f"{challenge}:{self.mode}:{self.owner}"
        return hmac.new(self.token.encode("ascii"), info.encode("ascii"), sha256).hexdigest()

    def record(self):
        return f"{self.token}\n{self.mode}\n{self.owner}\n"


@router.get("")
def identify(challenge: str, request: Request):
    if instance is None or request.headers.get("origin") or not re.fullmatch(r"[0-9a-f]{32}", challenge):
        raise HTTPException(404)
    return Response(instance.proof(challenge), media_type="text/plain")


@router.post("/shutdown", status_code=204)
def shutdown(request: Request):
    token = request.headers.get("x-streamvox-instance", "").encode("utf-8")
    if instance is None or request.headers.get("origin") or not secrets.compare_digest(token, instance.token.encode("ascii")):
        raise HTTPException(404)
    if instance.mode == "development" and instance.busy():
        raise HTTPException(409, "streamvox_instance_busy")
    instance.server.should_exit = True
    return Response(status_code=204)


def run(app, busy, cleanup):
    import uvicorn

    state_directory = None
    if os.name == "nt":
        if os.environ.get("STREAMVOX_DESKTOP_SESSION"):
            state_directory = os.environ.get("STREAMVOX_DESKTOP_STATE")
        local_app_data = os.environ.get("LOCALAPPDATA")
        if not state_directory and local_app_data:
            state_directory = Path(local_app_data) / "StreamVox-VoicePreview"
    if not state_directory:
        uvicorn.run(app, host="127.0.0.1", port=4793, access_log=False, limit_concurrency=16)
        return
    global instance
    owner_file = Path(state_directory) / "service-instance"
    server = uvicorn.Server(uvicorn.Config(
        app, host="127.0.0.1", port=4793, access_log=False, limit_concurrency=16,
        timeout_graceful_shutdown=2,
    ))
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        listener.bind(("127.0.0.1", 4793))
        instance = Instance(server, busy)
        record = instance.record()
        pending = owner_file.with_name(owner_file.name + "." + str(os.getpid()) + ".part")
        try:
            pending.parent.mkdir(parents=True, exist_ok=True)
            pending.write_text(record, encoding="ascii")
            pending.replace(owner_file)
        except OSError:
            try:
                pending.unlink(missing_ok=True)
            except OSError:
                pass
        try:
            # Keep ownership of the port while cleaning up the instance record.
            with listener.dup() as serving:
                server.run(sockets=[serving])
        finally:
            try:
                cleanup()
            finally:
                try:
                    if owner_file.read_text(encoding="ascii") == record:
                        owner_file.unlink(missing_ok=True)
                except (OSError, UnicodeError):
                    pass
                instance = None
