import { resolveStableChannelMessageIngress } from "openclaw/plugin-sdk/channel-ingress-runtime";
import { createPluginRuntimeMock } from "openclaw/plugin-sdk/channel-test-helpers";
import { beforeEach, expect, it, vi } from "vitest";
import { setMattermostRuntime } from "../runtime.js";
import { resolveMattermostAccount } from "./accounts.js";
import { createMattermostPost, type MattermostClient } from "./client.js";
import { resolveMattermostMonitorInboundAccess } from "./monitor-auth.js";
import type { OpenClawConfig } from "./runtime-api.js";
const admin = "13uapnugmtri5m7boqiu9mrn8o",
  forbidden = "ct6iprafcbdwix5zcmxkamr1ww";
const cfg: OpenClawConfig = {
  channels: {
    mattermost: { groupPolicy: "open", groupAllowFrom: ["*"], dmPolicy: "open", allowFrom: ["*"] },
  },
  bindings: [
    {
      type: "route",
      agentId: "test-dev",
      match: {
        channel: "mattermost",
        accountId: "default",
        peer: { kind: "group", id: "test-dev" },
      },
    },
  ],
};
beforeEach(() => {
  const runtime = createPluginRuntimeMock();
  runtime.channel.inbound.ingress.resolveStable = resolveStableChannelMessageIngress;
  setMattermostRuntime(runtime);
});
async function access(
  channelId: string,
  commandText: string,
  config = cfg,
  kind: "group" | "direct" = "group",
) {
  return resolveMattermostMonitorInboundAccess({
    cfg: config,
    account: resolveMattermostAccount({ cfg: config, accountId: "default" }),
    channelId,
    kind,
    senderId: "test-user",
    senderName: "test-user",
    groupPolicy: "open",
    storeAllowFrom: [],
    allowTextCommands: true,
    hasControlCommand: commandText.trim().startsWith("/"),
    commandText,
  });
}
it.each(["hello", " /status", " /stop", " /approve abc allow-once", " /restart"])(
  "blocks forbidden and unknown channels before command dispatch: %s",
  async (text) => {
    for (const channel of [forbidden, "unknown"]) {
      expect((await access(channel, text)).ingress.decision).toBe("block");
    }
  },
);
it("forbidden channel wins over accidental explicit binding", async () => {
  const c = structuredClone(cfg);
  c.bindings!.push({
    type: "route",
    agentId: "test-dev",
    match: { channel: "mattermost", peer: { kind: "group", id: forbidden } },
  });
  expect((await access(forbidden, "hello", c)).ingress.decision).toBe("block");
});
it("preserves dev status and stop, restricts instance commands, permits admin channel", async () => {
  for (const text of ["hello", " /status", " /stop"]) {
    expect((await access("test-dev", text)).ingress.decision).toBe("allow");
  }
  for (const text of [" /restart", " /approve abc allow-once"]) {
    expect((await access("test-dev", text)).ingress.decision).toBe("block");
    expect((await access(admin, text)).ingress.decision).toBe("allow");
  }
  expect((await access("test-dm", "hello", cfg, "direct")).ingress.decision).toBe("block");
});
it("blocks forbidden egress before network I/O and preserves allowed posts", async () => {
  const request = vi.fn().mockResolvedValue({ id: "post" });
  const client = { request } as unknown as MattermostClient;
  await expect(
    createMattermostPost(client, { channelId: forbidden, message: "test" }),
  ).rejects.toThrow("forbidden");
  expect(request).not.toHaveBeenCalled();
  await createMattermostPost(client, { channelId: "test-dev", message: "test" });
  expect(request).toHaveBeenCalledOnce();
});

it("blocks forbidden edits, deletion, typing and uploads before mutation", async () => {
  const { updateMattermostPost, deleteMattermostPost, sendMattermostTyping, uploadMattermostFile } =
    await import("./client.js");
  const request = vi.fn().mockResolvedValue({ id: "post", channel_id: forbidden });
  const client = { request } as unknown as MattermostClient;
  await expect(updateMattermostPost(client, "post", { message: "test" })).rejects.toThrow(
    "forbidden",
  );
  await expect(deleteMattermostPost(client, "post")).rejects.toThrow("forbidden");
  expect(request.mock.calls.every((call) => call.length === 1)).toBe(true);
  request.mockClear();
  await expect(sendMattermostTyping(client, { channelId: forbidden })).rejects.toThrow("forbidden");
  await expect(
    uploadMattermostFile(client, {
      channelId: forbidden,
      buffer: Buffer.from("test"),
      fileName: "test.txt",
    }),
  ).rejects.toThrow("forbidden");
  expect(request).not.toHaveBeenCalled();
});
it("silently discards forbidden interaction callbacks before any handler or network action", async () => {
  const { createMockIncomingRequest, createMockServerResponse } =
    await import("openclaw/plugin-sdk/test-env");
  const { createMattermostInteractionHandler } = await import("./interactions.js");
  const request = vi.fn(),
    dispatchButtonClick = vi.fn(),
    handleInteraction = vi.fn();
  const handler = createMattermostInteractionHandler({
    client: { request } as unknown as MattermostClient,
    allowedSourceIps: ["127.0.0.1"],
    dispatchButtonClick,
    handleInteraction,
  });
  const req = createMockIncomingRequest([
    JSON.stringify({ channel_id: forbidden, user_id: "test", post_id: "post", context: {} }),
  ]);
  req.method = "POST";
  req.headers = {};
  Object.defineProperty(req.socket, "remoteAddress", { value: "127.0.0.1" });
  const res = createMockServerResponse();
  await handler(req, res);
  expect(res.statusCode).toBe(200);
  expect(JSON.parse(res.body ?? "null")).toEqual({});
  expect(request).not.toHaveBeenCalled();
  expect(dispatchButtonClick).not.toHaveBeenCalled();
  expect(handleInteraction).not.toHaveBeenCalled();
});
