#!/usr/bin/env bash
# Smoke-тест после деплоя. Проверяет то, что чаще всего ломается незаметно:
# приложение отвечает, база доступна из приложения, защищённые страницы
# действительно требуют вход и не отдают HTML с данными.
#
#   ./smoke-test.sh                      # локально, http://127.0.0.1:3000
#   BASE_URL=https://staging... ./smoke-test.sh
#   BASIC_AUTH=team:secret ./smoke-test.sh   # staging закрыт Basic Auth

set -Eeuo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
BASIC_AUTH="${BASIC_AUTH:-}"
FAILED=0

auth_args=()
[[ -n "$BASIC_AUTH" ]] && auth_args=(-u "$BASIC_AUTH")

check() {
  local name="$1" expected="$2" actual="$3"
  if [[ "$actual" == "$expected" ]]; then
    printf '  ✓ %s (%s)\n' "$name" "$actual"
  else
    printf '  ✗ %s: ожидали %s, получили %s\n' "$name" "$expected" "$actual" >&2
    FAILED=1
  fi
}

echo "smoke: $BASE_URL"

# 1. Health: приложение + БД.
body="$(curl -fsS "${auth_args[@]}" "$BASE_URL/api/health" || true)"
if [[ "$body" == *'"status":"ok"'* && "$body" == *'"db":"up"'* ]]; then
  echo "  ✓ /api/health ok, база доступна"
else
  echo "  ✗ /api/health: $body" >&2
  FAILED=1
fi

# 2. Логин-страница отдаётся (значит, сборка и статика на месте).
check "/login отдаёт 200" "200" "$(curl -s -o /dev/null -w '%{http_code}' "${auth_args[@]}" "$BASE_URL/login")"

# 3. Защищённый раздел редиректит на /login, а не отдаёт 200.
check "/dashboard требует вход" "307" "$(curl -s -o /dev/null -w '%{http_code}' "${auth_args[@]}" "$BASE_URL/dashboard")"

# 4. API без сессии — 401 (JSON), а не редирект.
check "/api/brokers без сессии — 401" "401" "$(curl -s -o /dev/null -w '%{http_code}' "${auth_args[@]}" -H 'Accept: application/json' "$BASE_URL/api/brokers")"

# 5. Заголовки безопасности.
headers="$(curl -sI "${auth_args[@]}" "$BASE_URL/login")"
if echo "$headers" | grep -qi 'x-frame-options: DENY'; then
  echo "  ✓ X-Frame-Options: DENY"
else
  echo "  ✗ нет X-Frame-Options: DENY" >&2
  FAILED=1
fi
if echo "$headers" | grep -qi 'strict-transport-security'; then
  echo "  ✓ HSTS присутствует"
else
  echo "  ! HSTS нет (нормально для локальной проверки по http)"
fi

if (( FAILED )); then
  echo "smoke: ПРОВАЛ" >&2
  exit 1
fi
echo "smoke: всё в порядке"
