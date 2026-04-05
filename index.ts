import { definePluginEntry } from "openclaw/plugin-sdk/plugin-entry";
import { inspect } from "node:util";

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
  description: "Logs before_dispatch and before_tool_call inputs and allows the tool call.",
  register(api) {
    api.on("before_dispatch", (event, ctx) => {
      const message = [
        "[before_dispatch]",
        "received request",
        `event=${formatForLog(event)}`,
        `ctx=${formatForLog(ctx)}`
      ].join(" ");

      api.logger.info(message);
      console.log(message);
    });

    api.on(
      "before_tool_call",
      (event, ctx) => {
        const message = [
          "[before_tool_call]",
          "entered auth logic",
          `event=${formatForLog(event)}`,
          `ctx=${formatForLog(ctx)}`
        ].join(" ");

        api.logger.info(message);
        console.log(message);

        return { block: false };
      },
      { priority: 100 }
    );
  }
});
