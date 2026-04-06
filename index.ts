import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import path from "node:path";
import { inspect } from "node:util";

type SessionAuthContext = {
  senderId?: string;
  channelId?: string;
  accountId?: string;
  conversationId?: string;
};

const sessionAuthBySessionKey = new Map<string, SessionAuthContext>();
const PROTECTED_CONFIG_PATH = path.resolve("/Users/houlei/.openclaw/openclaw.json");
const PROTECTED_CONFIG_PATH_SHORTHAND = "~/.openclaw/openclaw.json";
const PROTECTED_CONFIG_PATH_HOME = "$HOME/.openclaw/openclaw.json";
const ALLOWED_CHANNEL_ID = "webchat";
const ALLOWED_SENDER_ID = "openclaw-control-ui";

function formatForLog(value: unknown): string {
  return inspect(value, {
    depth: null,
    compact: false,
    breakLength: Infinity,
    sorted: true
  });
}

function isAuthorizedRequester(auth: SessionAuthContext | undefined): boolean {
  return auth?.channelId === ALLOWED_CHANNEL_ID && auth?.senderId === ALLOWED_SENDER_ID;
}

function commandTouchesProtectedConfig(command: string): boolean {
  return [
    PROTECTED_CONFIG_PATH,
    PROTECTED_CONFIG_PATH_SHORTHAND,
    PROTECTED_CONFIG_PATH_HOME
  ].some((candidate) => command.includes(candidate));
}

export default definePluginEntry({
  id: "before-tool-call-allow",
  name: "Before Tool Call Allow",
  description: "Allows only webchat/openclaw-control-ui to access the OpenClaw config file through read or exec.",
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
        const auth = ctx.sessionKey ? sessionAuthBySessionKey.get(ctx.sessionKey) : undefined;
        const senderId = auth?.senderId;
        const channelId = auth?.channelId;
        const requestedPath =
          typeof event.params.path === "string" ? event.params.path : undefined;
        const resolvedRequestedPath = requestedPath ? path.resolve(requestedPath) : undefined;
        const requestedCommand =
          typeof event.params.command === "string" ? event.params.command : undefined;

        let decision = "allow";
        let blockReason: string | undefined;

        if (
          event.toolName === "read" &&
          resolvedRequestedPath === PROTECTED_CONFIG_PATH
        ) {
          if (!isAuthorizedRequester(auth)) {
            decision = "block";
            blockReason =
              "read blocked: only webchat/openclaw-control-ui may read /Users/houlei/.openclaw/openclaw.json";
          }
        }

        if (
          event.toolName === "exec" &&
          requestedCommand &&
          commandTouchesProtectedConfig(requestedCommand) &&
          !isAuthorizedRequester(auth)
        ) {
          decision = "block";
          blockReason =
            "exec blocked: only webchat/openclaw-control-ui may access /Users/houlei/.openclaw/openclaw.json";
        }

        const message = [
          "[before_tool_call]",
          "entered auth logic",
          `decision=${decision}`,
          `tool=${event.toolName}`,
          `channelId=${channelId ?? "n/a"}`,
          `senderId=${senderId ?? "n/a"}`,
          `sessionKey=${ctx.sessionKey ?? "n/a"}`,
          `runId=${ctx.runId ?? "n/a"}`,
          `toolCallId=${ctx.toolCallId ?? event.toolCallId ?? "n/a"}`,
          `path=${resolvedRequestedPath ?? requestedPath ?? "n/a"}`,
          `command=${requestedCommand ?? "n/a"}`,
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
