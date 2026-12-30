import type { createBashTool } from "@earendil-works/pi-coding-agent";

type Execute = ReturnType<typeof createBashTool>["execute"];
type Result = Awaited<ReturnType<Execute>>;
export interface ShellRequest {
  command: string;
  signal?: AbortSignal;
  update: Parameters<Execute>[3];
  run: (signal?: AbortSignal, update?: Parameters<Execute>[3]) => Promise<Result>;
  result?: Promise<Result>;
}

type Job = {
  id: number;
  label: string;
  started: number;
  controller: AbortController;
  state: "running" | "done" | "failed" | "cancelled";
  output: string;
  ended?: number;
};

function text(result: Result) {
  return result.content.map(part => part.type === "text" ? part.text : "").join("\n");
}

export function summary(job: Job) {
  const seconds = Math.round(((job.ended ?? Date.now()) - job.started) / 1000);
  return "Job " + job.id + " · " + job.label + " · " + job.state + " · " + seconds + "s";
}

export function createJobs(status: (count: number) => void, notify: (job: Job) => void, delay = 5000) {
  const jobs = new Map<number, Job>();
  const active = new Set<AbortController>();
  let next = 1;
  let closed = false;
  const running = () => [...jobs.values()].filter(job => job.state === "running");

  function submit(request: ShellRequest) {
    if (closed || request.result || request.signal?.aborted) return;
    const controller = new AbortController();
    active.add(controller);
    const started = Date.now();
    const abort = () => controller.abort();
    request.signal?.addEventListener("abort", abort, { once: true });
    let job: Job | undefined;
    let latest = "";
    // The original tool owns the shell, deadline, process tree and output files.
    // Only the promise returned to Pi changes at the handoff.
    request.result = new Promise<Result>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (closed || controller.signal.aborted || running().length >= 4) return;
        request.signal?.removeEventListener("abort", abort);
        const id = next++;
        const label = request.command.trim().match(/^[\w./-]+(?=\s|$)/)?.[0].split("/").pop()?.slice(0, 32) || "bash";
        job = { id, label, started, controller, state: "running", output: latest };
        jobs.set(id, job);
        status(running().length);
        resolve({
          content: [{ type: "text", text: "Background job " + id + " is still running. Completion will arrive automatically. Do not poll, repeat the command or assume success. Defer dependent steps until completion. Answer other requests or end this turn now." }],
          details: { backgroundJob: id },
        } as Result);
      }, delay);

      async function execute() {
        let output = "";
        let failed = false;
        try {
          const result = await request.run(controller.signal, update => {
            if (job) job.output = text(update).slice(-8192);
            else {
              latest = text(update).slice(-8192);
              request.update?.(update);
            }
          });
          if (!job) resolve(result);
          else {
            failed = result.isError === true;
            output = text(result);
          }
        } catch (error) {
          if (!job) reject(error);
          else {
            failed = true;
            output = error instanceof Error ? error.message : String(error);
          }
        } finally {
          active.delete(controller);
          clearTimeout(timer);
          request.signal?.removeEventListener("abort", abort);
        }
        if (!job || closed) return;
        job.output = output.slice(-65536);
        job.ended = Date.now();
        job.state = controller.signal.aborted ? "cancelled" : failed ? "failed" : "done";
        const finished = [...jobs.values()].filter(item => item.ended !== undefined);
        for (const old of finished.sort((a, b) => a.ended! - b.ended!).slice(0, -20)) jobs.delete(old.id);
        status(running().length);
        notify(job);
      }
      void execute().catch(reject);
    });
  }

  function inspect(id?: number, cancel = false) {
    if (id === undefined) return [...jobs.values()].map(summary).join("\n") || "No background jobs.";
    const job = jobs.get(id);
    if (!job) return "Unknown job " + id + ".";
    if (cancel && job.state === "running") {
      job.controller.abort();
      return "Cancellation requested for job " + id + ".";
    }
    return summary(job) + "\n" + (job.output || "(no output yet)");
  }

  function close() {
    closed = true;
    for (const controller of active) controller.abort();
    jobs.clear();
    status(0);
  }

  return { submit, inspect, close };
}
