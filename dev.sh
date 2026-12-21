#!/usr/bin/env bash
# 로컬 개발 서버 한 번에 켜기: AI(8000) + 백엔드(8080) + 프론트(5173) + 슬랙 로그인용 터널
#
#   ./dev.sh          → 4개 모두 켬 (Ctrl+C 한 번에 전부 종료)
#   로그는 .dev-logs/ai.log, backend.log, frontend.log, tunnel.log
#
# 터널이 왜 필요한가: 슬랙 로그인은 슬랙이 SLACK_REDIRECT_URI(https 공개 주소)로 되돌려 보내는데,
# 로컬 백엔드(localhost:8080)는 슬랙이 접근할 수 없어서 localtunnel로 공개 주소를 붙인다.
# localtunnel은 자주 끊기므로(→ "503 Tunnel Unavailable") 끊기면 3초 뒤 자동으로 다시 연결한다.
set -u
cd "$(dirname "$0")"
ROOT="$(pwd)"
LOG="$ROOT/.dev-logs"
mkdir -p "$LOG"

# 터널 서브도메인은 .env의 SLACK_REDIRECT_URI(https://<sub>.loca.lt)에서 꺼낸다 - 하드코딩 안 함
# (localhost 주소면 터널이 필요 없으므로 빈 값 → 터널 건너뜀)
SUBDOMAIN="$(grep -E '^SLACK_REDIRECT_URI=https://[^.]+\.loca\.lt' .env 2>/dev/null | sed -E 's#^SLACK_REDIRECT_URI=https://([^.]+)\.loca\.lt.*#\1#')"

# 이미 떠 있는 포트는 건너뜀 (두 번 실행해도 충돌 안 나게)
port_busy() { lsof -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

PIDS=()
cleanup() {
  echo; echo "🛑 서버 종료 중..."
  for pid in "${PIDS[@]}"; do pkill -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null; done
  exit 0
}
trap cleanup INT TERM

if port_busy 8000; then echo "⏭  AI 서버(8000) 이미 실행 중"; else
  (cd ai && uv run python -m uvicorn main:app --reload --port 8000) >"$LOG/ai.log" 2>&1 &
  PIDS+=($!); echo "🤖 AI 서버 시작 → localhost:8000"
fi

if port_busy 8080; then echo "⏭  백엔드(8080) 이미 실행 중"; else
  (cd backend && ./gradlew bootRun) >"$LOG/backend.log" 2>&1 &
  PIDS+=($!); echo "☕ 백엔드 시작 → localhost:8080 (첫 기동 20~40초)"
fi

if port_busy 5173; then echo "⏭  프론트(5173) 이미 실행 중"; else
  (cd frontend && npm run dev) >"$LOG/frontend.log" 2>&1 &
  PIDS+=($!); echo "🎨 프론트 시작 → http://localhost:5173"
fi

if [ -z "$SUBDOMAIN" ]; then
  echo "⏭  SLACK_REDIRECT_URI가 loca.lt 주소가 아니라 터널은 건너뜀 (localhost 직접 연결이면 정상)"
else
  # 끊기면 다시 붙는 루프
  (
    while true; do
      echo "[$(date '+%H:%M:%S')] 터널 연결 시도" >>"$LOG/tunnel.log"
      npx -y localtunnel --port 8080 --subdomain "$SUBDOMAIN" >>"$LOG/tunnel.log" 2>&1 &
      lt=$!
      # 프로세스는 살아 있는데 503만 내는 경우가 있어서, 15초마다 직접 찔러 보고 두 번 연속 503이면 끊는다
      fails=0
      while kill -0 "$lt" 2>/dev/null; do
        sleep 15
        code="$(curl -s -m 10 -o /dev/null -w '%{http_code}' "https://$SUBDOMAIN.loca.lt/api/health")"
        if [ "$code" = "503" ]; then fails=$((fails + 1)); else fails=0; fi
        if [ "$fails" -ge 2 ]; then
          echo "[$(date '+%H:%M:%S')] 터널 응답 없음(503) - 강제 종료" >>"$LOG/tunnel.log"
          pkill -P "$lt" 2>/dev/null; kill "$lt" 2>/dev/null
          break
        fi
      done
      wait "$lt" 2>/dev/null
      echo "[$(date '+%H:%M:%S')] 터널 끊김 - 3초 뒤 재연결" >>"$LOG/tunnel.log"
      sleep 3
    done
  ) &
  PIDS+=($!); echo "🔗 슬랙 로그인 터널 → https://$SUBDOMAIN.loca.lt (끊기면 자동 재연결)"
fi

echo; echo "로그: tail -f .dev-logs/*.log   |   종료: Ctrl+C"
wait
