"""Authenticated, single-owner Charl Voicebox gateway (Python 3.10+)."""
import base64
import binascii
import hmac
import json
import os
from pathlib import Path
import re
import secrets
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.error import HTTPError, URLError
from urllib.request import Request, ProxyHandler, HTTPRedirectHandler, build_opener

SUPABASE = "https://eakartbmmbsfdmrjmkee.supabase.co"
MODEL = "qwen-tts-1.7B"
AUDIO_LIMIT = 4_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


OPENER = build_opener(ProxyHandler({}), NoRedirect())


class ClientError(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


class Voicebox:
    def __init__(self, port, api_key):
        self.base = f"http://127.0.0.1:{port}"
        self.headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}

    def call(self, path, payload=None, *, file_data=None, method=None, audio=False):
        headers = self.headers.copy()
        if file_data:
            payload, content_type = file_data
            headers["Content-Type"] = content_type
        elif payload is not None:
            payload = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
        try:
            with OPENER.open(Request(self.base + path, payload, headers, method=method), timeout=50) as reply:
                data = reply.read(AUDIO_LIMIT + 1)
                if audio:
                    if not reply.headers.get_content_type().startswith("audio/") or not 0 < len(data) <= AUDIO_LIMIT:
                        raise ClientError(502, "음성 서버가 지정된 크기의 MP3를 반환하지 않았습니다.")
                    return data
                return json.loads(data)
        except HTTPError as error:
            if error.code == 409:
                raise ClientError(503, "실행 PC에서 Voicebox 모델의 준비 상태를 확인해 주세요.") from error
            raise ClientError(502, "Voicebox 요청이 실패했습니다.") from error

    def register(self, clips, transcript, extension):
        profile = self.call("/profiles", {
            "name": "찰 출판사 · 내 목소리", "language": "ko",
            "voice_type": "cloned", "default_engine": "qwen",
        })["id"]
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", profile):
            raise ClientError(502, "Voicebox가 올바른 프로필을 반환하지 않았습니다.")
        boundary = "charl-" + secrets.token_hex(16)
        body = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="reference_text"\r\n\r\n{transcript}\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.{extension}"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n"
        ).encode() + clips + f"\r\n--{boundary}--\r\n".encode()
        try:
            self.call(f"/profiles/{profile}/samples", file_data=(body, f"multipart/form-data; boundary={boundary}"))
        except Exception:
            try:
                self.call(f"/profiles/{profile}", method="DELETE")
            except (ClientError, OSError, ValueError):
                pass
            raise
        return profile

    def speech(self, profile, text):
        return self.call("/v1/audio/speech", {
            "model": MODEL, "voice": profile, "input": text, "response_format": "mp3"
        }, audio=True)


def authorize(token, key, owner):
    if not re.fullmatch(r"Bearer [A-Za-z0-9._-]+", token):
        raise ClientError(401, "로그인해 주세요.")
    request = Request(SUPABASE + "/auth/v1/user", headers={"apikey": key, "Authorization": token})
    try:
        with OPENER.open(request, timeout=5) as reply:
            user = json.load(reply)
    except HTTPError as error:
        raise ClientError(401, "로그인 세션을 확인해 주세요.") from error
    if user.get("id") != owner:
        raise ClientError(403, "내 목소리 사용 권한이 없는 계정입니다.")


def process(body, profile_file, box):
    action = body.get("action")
    profile = profile_file.read_text().strip() if profile_file.is_file() else ""
    if profile and not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", profile):
        raise ClientError(503, "관리자가 저장된 Voicebox 프로필을 확인해야 합니다.")
    if action == "status":
        box.call("/health")
        return {"ready": bool(profile)}
    if action == "register":
        if profile:
            raise ClientError(409, "이미 등록된 내 목소리가 있습니다.")
        transcript = body.get("transcript")
        extension = body.get("extension")
        encoded = body.get("recording")
        if (body.get("consent") is not True or not isinstance(transcript, str) or
                not 1 <= len(transcript.strip()) <= 1000 or extension not in ("wav", "mp3", "m4a") or
                not isinstance(encoded, str)):
            raise ClientError(400, "본인 녹음과 실제로 읽은 문장을 확인해 주세요.")
        try:
            recording = base64.b64decode(encoded, validate=True)
        except binascii.Error as error:
            raise ClientError(400, "녹음 파일을 읽을 수 없습니다.") from error
        if not 0 < len(recording) <= 2_000_000:
            raise ClientError(413, "녹음 파일은 2MB 이하여야 합니다.")
        profile = box.register(recording, transcript.strip(), extension)
        temporary = profile_file.with_suffix(".tmp")
        temporary.write_text(profile)
        temporary.replace(profile_file)
        return {"ready": True}
    if action not in ("preview", "narrate"):
        raise ClientError(400, "잘못된 음성 요청입니다.")
    text = body.get("text")
    limit = 250 if action == "preview" else 2000
    if not isinstance(text, str) or not 1 <= len(text.strip()) <= limit:
        raise ClientError(400, f"낭독할 문장을 {limit}자 이내로 입력해 주세요.")
    if not profile:
        raise ClientError(409, "본인 목소리를 먼저 등록해 주세요.")
    return box.speech(profile, text.strip())


def main():
    secret = os.environ["CHARL_VOICE_GATEWAY_SECRET"]
    if not re.fullmatch(r"[\x21-\x7e]{32,}", secret):
        raise ValueError("중계 서버 비밀값은 32자 이상의 ASCII 문자열이어야 합니다.")
    owner = os.environ["CHARL_VOICE_OWNER_ID"]
    key = os.environ["CHARL_SUPABASE_PUBLISHABLE_KEY"]
    data_dir = Path(os.environ["CHARL_VOICE_DATA_DIR"])
    data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    box = Voicebox(int(os.environ.get("CHARL_VOICEBOX_PORT", "17493")), os.environ.get("CHARL_VOICEBOX_API_KEY"))

    class Handler(BaseHTTPRequestHandler):
        timeout = 10

        def reply(self, status, data):
            if isinstance(data, bytes):
                media_type = "audio/mpeg"
            else:
                media_type = "application/json"
                data = json.dumps(data, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", media_type)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_POST(self):
            try:
                given = self.headers.get("X-Charl-Gateway", "").encode()
                if self.path != "/voice" or not hmac.compare_digest(given, secret.encode()):
                    raise ClientError(403, "중계 서버 인증이 필요합니다.")
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 3_000_000:
                    raise ClientError(413, "음성 요청 크기가 허용 범위를 벗어났습니다.")
                authorize(self.headers.get("Authorization", ""), key, owner)
                body = json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    raise ClientError(400, "잘못된 음성 요청입니다.")
                result = process(body, data_dir / "profile-id", box)
            except ClientError as error:
                self.reply(error.status, {"error": str(error)})
            except (TimeoutError, URLError, OSError, KeyError, ValueError):
                self.reply(502, {"error": "음성 서버 요청을 완료하지 못했습니다."})
            else:
                self.reply(200, result)

    port = int(os.environ.get("CHARL_VOICE_GATEWAY_PORT", "8753"))
    with HTTPServer(("127.0.0.1", port), Handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
