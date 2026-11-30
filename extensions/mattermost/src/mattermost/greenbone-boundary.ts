import {
  listChatCommands,
  maybeResolveTextAlias,
  normalizeCommandBody,
} from "openclaw/plugin-sdk/command-auth-native";
import { adminChannel, forbiddenChannel } from "./greenbone-channels.js";
import type { OpenClawConfig } from "./runtime-api.js";
export { adminChannel, forbiddenChannel } from "./greenbone-channels.js";
function resolveTextCommand(raw: string, cfg: OpenClawConfig) {
  const body = normalizeCommandBody(raw).trim();
  const alias = maybeResolveTextAlias(body, cfg);
  if (!alias) {
    return null;
  }
  const command = listChatCommands().find((c) =>
    c.textAliases?.some((a) => a.toLowerCase() === alias),
  );
  return command
    ? { command, args: command.acceptsArgs ? body.slice(alias.length).trim() : "" }
    : null;
}

// Classify operations, not the registry's broad "management" category.
// Normal sender authorization and agent tool/sandbox policy still apply.
const localCommands = new Set([
  "help",
  "commands",
  "tools",
  "status",
  "tasks",
  "context",
  "whoami",
  "models",
  "export-session",
  "export-trajectory",
  "usage",
  "goal",
  "dashboard",
  "skill",
  "learn",
  "loop",
  "btw",
  "subagents",
  "agents",
  "steer",
  "tts",
  "stop",
  "reset",
  "new",
  "name",
  "compact",
  "think",
  "verbose",
  "trace",
  "fast",
  "reasoning",
  "queue",
]);

export const adminRequiredMessage =
  "This administrative command must be issued in the Big Bumble admin channel: https://mattermost.greenbone.net/the-hive/channels/the-big-bumble . Read-only status and normal session controls are available here.";

export function requiresAdminChannel(commandText: string | undefined, cfg: OpenClawConfig) {
  if (typeof commandText !== "string" || !commandText.trim()) {
    return true;
  }
  const text = commandText.trim();
  const resolved = resolveTextCommand(text, cfg);
  // Non-slash control messages are the core's stop/abort triggers.
  if (!resolved) {
    return text.startsWith("/");
  }
  const { command, args } = resolved;
  if (command.key === "diagnostics") {
    return args.trim() !== "";
  }
  if (command.key === "model") {
    if (!args.trim()) {
      return false;
    }
    if (/(?:^|\s)(?:-a|--agent|-g|--global)(?=\s|$)/i.test(args)) {
      return true;
    }
    const explicitSession = /(?:^|\s)(?:-s|--session)(?=\s|$)/i.test(args);
    return (
      !explicitSession && (cfg.agents?.defaults?.modelSelectionScope ?? "session") !== "session"
    );
  }
  // Instance config/auth/plugins/restart/update, privilege controls, and
  // cross-session binding/runtime management stay admin-only. New commands
  // need an explicit scope review instead of accidentally granting admin access.
  return !localCommands.has(command.key);
}

export function isAllowedChannel(
  cfg: OpenClawConfig,
  accountId: string,
  channelId: string,
  kind: string,
): boolean {
  if (kind === "direct" || channelId === forbiddenChannel) {
    return false;
  }
  if (channelId === adminChannel) {
    return true;
  }
  return (cfg.bindings ?? []).some(
    (binding) =>
      binding.type === "route" &&
      binding.agentId !== "main" &&
      binding.match.channel === "mattermost" &&
      (!binding.match.accountId || binding.match.accountId === accountId) &&
      (binding.match.peer?.kind === "group" || binding.match.peer?.kind === "channel") &&
      binding.match.peer.id === channelId,
  );
}
