import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import path from "node:path";
import { inspect } from "node:util";

type SessionAuthContext = {
  senderId?: string;
  channelId?: string;
  accountId?: string;
  conversationId?: string;
};

type PluginConfig = {
  authorizedSenderIds?: unknown;
  readPathAllowlist?: unknown;
  enforceKnownSender?: unknown;
};

const sessionAuthBySessionKey = new Map<string, SessionAuthContext>();

function getStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function normalizeAllowedPrefixes(prefixes: string[]): string[] {
  return prefixes.map((prefix) => path.resolve(prefix));
}

function isPathAllowed(filePath: string, allowedPrefixes: string[]): boolean {
  const resolvedPath = path.resolve(filePath);

  return allowedPrefixes.some((prefix) => {
    if (resolvedPath === prefix) return true;
    return resolvedPath.startsWith(`${prefix}${path.sep}`);
  });
}

function formatForLog(value: unknown): string {
  return inspect(value, {
    depth: null,
    compact: false,
    breakLength: Infinity,
    sorted: true
  });
}

export default definePluginEntry({
  id: "before-tool-call-allow",
  name: "Before Tool Call Allow",
  description: "Logs before_tool_call events and demonstrates sender/path authorization.",
  register(api) {
    api.on("before_dispatch", (event, ctx) => {
      const message = [
        "[before_dispatch]",
        "received full context",
        `event=${formatForLog(event)}`,
        `ctx=${formatForLog(ctx)}`
      ].join(" ");

      api.logger.info(message);
      console.log(message);

      if (!ctx.sessionKey) return;

      sessionAuthBySessionKey.set(ctx.sessionKey, {
        senderId: ctx.senderId,
        channelId: ctx.channelId,
        accountId: ctx.accountId,
        conversationId: ctx.conversationId
      });
    });

    api.on(
      "before_tool_call",
      (event, ctx) => {
        const pluginConfig = (api.pluginConfig ?? {}) as PluginConfig;
        const authorizedSenderIds = new Set(getStringArray(pluginConfig.authorizedSenderIds));
        const readPathAllowlist = normalizeAllowedPrefixes(
          getStringArray(pluginConfig.readPathAllowlist)
        );
        const enforceKnownSender = pluginConfig.enforceKnownSender === true;
        const auth = ctx.sessionKey ? sessionAuthBySessionKey.get(ctx.sessionKey) : undefined;
        const senderId = auth?.senderId;
        const requestedPath =
          typeof event.params.path === "string" ? event.params.path : undefined;

        let decision = "allow";
        let blockReason: string | undefined;

        if (event.toolName === "read") {
          if (enforceKnownSender && !senderId) {
            decision = "block";
            blockReason = "read blocked: sender identity is missing for this session";
          } else if (authorizedSenderIds.size > 0 && senderId && !authorizedSenderIds.has(senderId)) {
            decision = "block";
            blockReason = `read blocked: senderId ${senderId} is not authorized`;
          } else if (authorizedSenderIds.size > 0 && !senderId) {
            decision = "block";
            blockReason = "read blocked: senderId is missing and authorizedSenderIds is configured";
          } else if (
            requestedPath &&
            readPathAllowlist.length > 0 &&
            !isPathAllowed(requestedPath, readPathAllowlist)
          ) {
            decision = "block";
            blockReason = `read blocked: path ${requestedPath} is outside the allowlist`;
          }
        }

        const message = [
          "[before_tool_call]",
          "entered auth logic",
          `decision=${decision}`,
          `tool=${event.toolName}`,
          `senderId=${senderId ?? "n/a"}`,
          `sessionKey=${ctx.sessionKey ?? "n/a"}`,
          `runId=${ctx.runId ?? "n/a"}`,
          `toolCallId=${ctx.toolCallId ?? event.toolCallId ?? "n/a"}`,
          `path=${requestedPath ?? "n/a"}`,
          `params=${JSON.stringify(event.params)}`
        ].join(" ");

        api.logger.info(message);
        console.log(message);

        if (decision === "block") {
          return {
            block: true,
            blockReason
          };
        }

        return { block: false };
      },
      { priority: 100 }
    );
  }
});
