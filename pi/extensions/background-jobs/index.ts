import { existsSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { Type } from "typebox";
import { createJobs, summary, type ShellRequest } from "./manager.js";

export default function backgroundJobs(pi: ExtensionAPI) {
  const disabled = join(getAgentDir(), "background-jobs.disabled");
  let jobs: ReturnType<typeof createJobs> | undefined;
  let unsubscribe: (() => void) | undefined;

  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    const manager = createJobs(
      count => ctx.ui.setStatus("caliperJobs", count ? ctx.ui.theme.fg("accent", "↻ " + count + (count === 1 ? " job" : " jobs")) : undefined),
      job => {
        // Result text stays in a tool response, never in an instruction.
        pi.sendMessage({
          customType: "background-job",
          content: summary(job) + (job.state === "cancelled" ? "." :
            ". Check background_job for output before reporting the result. Continue any pending dependent work unless the user changed direction."),
          display: false,
        }, { triggerTurn: job.state !== "cancelled", deliverAs: "followUp" });
        ctx.ui.notify(summary(job), job.state === "failed" ? "warning" : "info");
      },
    );
    jobs = manager;
    unsubscribe = pi.events.on("caliper:bash", data => {
      if (!existsSync(disabled)) manager.submit(data as ShellRequest);
    });
    pi.registerTool({
      name: "background_job",
      label: "Background job",
      description: "List background shell jobs or read the latest output by numeric id. Cancel only on user request. Pending jobs notify you automatically. Never poll.",
      parameters: Type.Object({ id: Type.Optional(Type.Integer({ minimum: 1 })), cancel: Type.Optional(Type.Boolean()) }),
      async execute(_id, args) {
        return { content: [{ type: "text", text: manager.inspect(args.id, args.cancel) }], details: {} };
      },
    });
  });

  pi.registerCommand("jobs", {
    description: "Background jobs · /jobs [log ID | cancel ID | off | on]",
    async handler(args, ctx) {
      if (!jobs) return ctx.ui.notify("Background jobs require interactive Pi.", "warning");
      const option = args.trim();
      if (option === "off" || option === "on") {
        if (option === "off" && !existsSync(disabled)) writeFileSync(disabled, "", { flag: "wx" });
        if (option === "on" && existsSync(disabled)) unlinkSync(disabled);
        return ctx.ui.notify("Automatic background jobs " + option + ". Existing jobs are unchanged.", "info");
      }
      const match = /^(log|cancel)\s+([1-9]\d*)$/.exec(option);
      if (match) {
        const output = jobs.inspect(Number(match[2]), match[1] === "cancel");
        return ctx.ui.notify(stripTerminalSequences(output).split("\n").slice(-24).join("\n").slice(-4000), "info");
      }
      ctx.ui.notify("Auto-background " + (existsSync(disabled) ? "off" : "on after 5s") +
        " · /jobs log ID · /jobs cancel ID · /jobs off|on\n" + jobs.inspect(), "info");
    },
  });

  pi.on("session_shutdown", () => {
    unsubscribe?.();
    jobs?.close();
    jobs = undefined;
  });
}
