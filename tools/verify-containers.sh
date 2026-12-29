#!/usr/bin/env bash
set -euo pipefail

prefix="mettles-smoke-$$"
network="$prefix"
scratch=$(mktemp -d .cache/images.XXXXXXXX)
services=("$prefix-web" "$prefix-worker" "$prefix-checker" "$prefix-db")
cleanup() {
  local status=$?
  if [[ $status -ne 0 ]]; then
    for name in "${services[@]}"; do docker logs "$name" 2>/dev/null || true; done
  fi
  docker rm -f "${services[@]}" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT

for app in web worker checker; do
  docker build -f "Dockerfile.$app" -t "mettles-$app:smoke" .
  docker run --rm --network none --entrypoint sh "mettles-$app:smoke" -ec 'test "$(id -u)" -ne 0'
done

docker run --rm --network none --entrypoint sh mettles-checker:smoke -ec '
  test "$(ls -A /app)" = checker.mjs
  if env | grep -Eqi "database|postgres"; then exit 1; fi
  if grep -Eqi "drizzle-orm|DATABASE_URL|postgres(ql)?://" /app/checker.mjs; then exit 1; fi
'

docker network create --internal "$network" >/dev/null
docker run -d --name "$prefix-db" --network "$network" --network-alias database \
  -e POSTGRES_USER=mettles -e POSTGRES_PASSWORD=mettles -e POSTGRES_DB=mettles_test postgres:17 >/dev/null
for _ in $(seq 1 45); do
  if docker exec "$prefix-db" pg_isready -h 127.0.0.1 -U mettles -d mettles_test; then break; fi
  sleep 1
done
for migration in db/migrations/*.sql; do
  docker exec -i "$prefix-db" psql -X -U mettles -d mettles_test -v ON_ERROR_STOP=1 < "$migration" > /dev/null
done
node tools/production-fixture.mjs core > "$scratch/core.env"
node tools/production-fixture.mjs checker > "$scratch/checker.env"
fixture="$(pwd)/tests/fixtures/production-fetch.mjs"

docker run -d --name "$prefix-checker" --network "$network" --network-alias checker --env-file "$scratch/checker.env" \
  mettles-checker:smoke node --import "data:text/javascript,import{setServers}from'node:dns';setServers([])" checker.mjs >/dev/null
docker run -d --name "$prefix-worker" --network "$network" --network-alias worker --env-file "$scratch/core.env" \
  --mount "type=bind,src=$fixture,dst=/fixture.mjs,readonly" \
  mettles-worker:smoke node --import /fixture.mjs worker.mjs >/dev/null
docker run -d --name "$prefix-web" --network "$network" --network-alias web --env-file "$scratch/core.env" \
  --mount "type=bind,src=$fixture,dst=/fixture.mjs,readonly" \
  mettles-web:smoke node --import /fixture.mjs apps/web/server.js >/dev/null

docker run --rm -i --network "$network" --entrypoint node mettles-checker:smoke --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
for (const host of ["checker", "worker", "web"]) {
  const path = host === "web" ? "/api/health" : "/health";
  for (let attempts = 0; ; attempts++) {
    const health = await fetch(`http://${host}:8080${path}`, { signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (health?.ok && (await health.json()).ok === true) break;
    assert.ok(attempts < 40, `${host} did not become healthy`);
    await setTimeout(1000);
  }
  console.log(`${host}: production container healthy`);
}
const result = await fetch("http://web:8080/api/checks", {
  method: "POST",
  headers: { "content-type": "application/json", origin: "https://web.mettles.test" },
  body: JSON.stringify({ domain: "smoke.example" }),
  signal: AbortSignal.timeout(5000),
});
assert.equal(result.status, 201, await result.clone().text());
const { key } = await result.json();
const checked = await fetch(`http://web:8080/api/checks/${key}/security`, { method: "POST", signal: AbortSignal.timeout(10000) });
assert.equal(checked.status, 204, await checked.text());
const tick = await fetch("http://worker:8080/tick", {
  method: "POST", headers: { "x-tasks-token": "t".repeat(40) }, signal: AbortSignal.timeout(10000),
});
assert.equal(tick.status, 200, await tick.clone().text());
assert.equal((await tick.json()).done.resultParts, 3);
console.log("non-root web, worker and checker exercised the test database and stub identity on an isolated Docker network");
NODE
done_parts=$(docker exec "$prefix-db" psql -XAt -U mettles -d mettles_test -c \
  "select count(*) from result_parts where status = 'done' and value->>'tool' = tool and jsonb_typeof(value->'data') = 'object'")
test "$done_parts" = 4
echo "Web and worker persisted all four checker results"
