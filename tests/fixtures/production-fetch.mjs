// Test-only egress for production containers on a Docker network without Internet access.
import assert from "node:assert/strict";

const request = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const headers = new Headers(options?.headers);
  if (url.hostname === "metadata.google.internal") {
    assert.equal(headers.get("metadata-flavor"), "Google");
    assert.equal(url.searchParams.get("audience"), "https://checker.mettles.test");
    return new Response("fixture-cloud-identity");
  }
  if (url.hostname === "checker.mettles.test") {
    assert.equal(headers.get("authorization"), "Bearer fixture-cloud-identity");
    return request(new URL(url.pathname, "http://checker:8080"), options);
  }
  throw new Error(`Unexpected production smoke test fetch to ${url.hostname}.`);
};
