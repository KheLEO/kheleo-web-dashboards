// @vitest-environment node
import { createServer } from "node:http";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ baseUrl: "" }));
vi.mock("@/server/env", () => ({
  getEnvironment: () => ({ NEST_API_URL: state.baseUrl }),
}));
import { callNest } from "@/server/api/nest-client";

const server = createServer((request, response) => {
  let body = "";
  request.setEncoding("utf8");
  request.on("data", (chunk: string) => {
    body += chunk;
  });
  request.on("end", () => {
    const emptyJson = request.headers["content-type"] === "application/json" && body === "";
    response.writeHead(emptyJson ? 400 : 200, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ body, contentType: request.headers["content-type"] ?? null }));
  });
});

beforeAll(async () => {
  vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server has no TCP address");
  state.baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

it.each(["GET", "POST", "DELETE"])(
  "sends bodyless %s without an empty JSON declaration",
  async (method: string) => {
    const result = await callNest({ method, path: "bodyless" });
    expect(result).toMatchObject({ body: "" });
    expect(result).not.toMatchObject({ contentType: "application/json" });
  },
);

it("preserves JSON content type and body for payloads", async () => {
  await expect(
    callNest({ method: "POST", path: "payload", body: '{"name":"athlete"}' }),
  ).resolves.toEqual({
    body: '{"name":"athlete"}',
    contentType: "application/json",
  });
});
