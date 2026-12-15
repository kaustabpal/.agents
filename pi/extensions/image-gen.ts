/**
 * Image Generation Tool (mflux / MLX)
 *
 * Registers a `generate_image` tool the model can call to render images locally
 * with mflux (Apple MLX). Model weights are loaded only when the tool runs: each
 * call spawns a fresh mflux process, which loads the (cached on-disk) weights,
 * generates one image, then exits and frees the GPU memory.
 *
 * Exact-size behavior: mflux requires width/height that are multiples of 16 and
 * silently rounds down otherwise. This tool renders at the next multiple-of-16
 * >= the requested size, then cover-crops to the exact requested dimensions, and
 * converts to JPEG when the result exceeds maxBytes (default 300 KB).
 *
 * Usage:
 *   Copy this file to ~/.pi/agent/extensions/ (global) or .pi/extensions/ (project)
 *   Then reload with /reload, or test with `pi -e ./image-gen.ts`
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import { mkdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve, isAbsolute, extname, dirname, basename } from "node:path";

// Curated model set, all runnable within a 16 GB Apple Silicon machine at 4-bit.
interface ModelSpec {
  bin: string; // mflux binary name
  args: string[]; // extra CLI args, e.g. --model <name>
  defaultSteps: number;
}

const MODELS: Record<string, ModelSpec> = {
  "z-image-turbo": { bin: "mflux-generate-z-image-turbo", args: [], defaultSteps: 8 },
  "flux2-klein-4b": { bin: "mflux-generate-flux2", args: ["--model", "flux2-klein-4b"], defaultSteps: 4 },
  "flux-dev": { bin: "mflux-generate", args: ["--model", "dev"], defaultSteps: 20 },
  "flux-schnell": { bin: "mflux-generate", args: ["--model", "schnell"], defaultSteps: 4 },
};

const DEFAULT_MODEL = "z-image-turbo";
const DEFAULT_OUTPUT_DIR = join(homedir(), "Downloads");
const DEFAULT_MAX_BYTES = 300 * 1024; // caliper-web og card budget
const JPEG_QUALITY = "82";

const imageSchema = Type.Object({
  prompt: Type.String({
    minLength: 3,
    description:
      "A detailed text description of the image to generate. Include subject, scene, style, lighting, palette, composition, and quality cues. The richer the prompt, the better the result.",
  }),
  model: Type.Optional(StringEnum(Object.keys(MODELS) as [string, ...string[]])),
  width: Type.Optional(
    Type.Integer({ minimum: 256, maximum: 2048, description: "Exact target width in pixels (default 1024)" }),
  ),
  height: Type.Optional(
    Type.Integer({ minimum: 256, maximum: 2048, description: "Exact target height in pixels (default 1024)" }),
  ),
  steps: Type.Optional(
    Type.Integer({ minimum: 1, maximum: 100, description: "Sampling steps. Fewer steps = faster, lower fidelity." }),
  ),
  seed: Type.Optional(
    Type.Integer({ minimum: 0, description: "Seed for reproducible output. Omit for a random image." }),
  ),
  output: Type.Optional(
    Type.String({
      description:
        "Output file path (absolute, or relative to the working directory). Omit to auto-name the file in ~/Downloads. The file's extension selects the format (.png or .jpg).",
    }),
  ),
  format: Type.Optional(
    StringEnum(["png", "jpg"] as const),
  ),
  maxBytes: Type.Optional(
    Type.Integer({
      minimum: 1024,
      description: "Keep the output under this many bytes by converting to JPEG if needed. Default 307200 (300 KB).",
    }),
  ),
  returnImage: Type.Optional(
    Type.Boolean({
      description:
        "Embed the generated image in the tool result so the model can view it. Default true. Set false for a lightweight path-only result.",
    }),
  ),
});

type ImageToolInput = Static<typeof imageSchema>;

// Many-16 helper: mflux requires multiples of 16; we render larger then crop to be exact.
function snapUp(n: number): number {
  return Math.ceil(n / 16) * 16;
}

// mflux is installed by `uv tool install` into ~/.local/bin, which is not always on
// the PATH pi's exec uses. Point at the absolute binary for reliability.
function resolveBinary(bin: string): string {
  return join(homedir(), ".local", "bin", bin);
}

export default function imageGenExtension(pi: ExtensionAPI) {
  async function runSips(args: string[]): Promise<{ ok: boolean; out: string }> {
    const r = await pi.exec("sips", args, { timeout: 60 * 1000, maxBuffer: 8 * 1024 * 1024 });
    return { ok: r.code === 0, out: (r.stderr || r.stdout || "").slice(-1500) };
  }

  async function cvtSips(src: string, dest: string, format: "png" | "jpeg"): Promise<{ ok: boolean; out: string }> {
    const args = ["-s", "format", format];
    if (format === "jpeg") args.push("-s", "formatOptions", JPEG_QUALITY);
    args.push(src, "--out", dest);
    return runSips(args);
  }

  pi.registerTool({
    name: "generate_image",
    label: "Generate Image",
    description:
      "Generate an image locally from a text prompt using Apple MLX (mflux). Runs entirely on this machine; model weights load on demand and free when finished. Your requested size comes out pixel-exact (mflux is rendered at a compatible multiple of 16 then cropped), and output is converted to JPEG if it exceeds maxBytes. Pass a rich prompt for good results.",
    promptSnippet: "Generate an image from a text prompt using the local mflux/MLX model",
    promptGuidelines: [
      "Use generate_image when the user asks for an image, a visual, a thumbnail, a share card, or a concept render.",
      "Pass a detailed prompt: subject, scene, style, palette, lighting, and composition. Ask the user or infer style from context rather than using a bare two-word prompt.",
      "The requested width/height is honored exactly. For a social/og card use 1200x630; for a wide banner use 1500x500. Pass output with a .jpg extension to guarantee a small file, or set maxBytes to force JPEG when over budget.",
      "On a 16 GB Mac, keep the default model (z-image-turbo) or flux2-klein-4b; flux-dev is slower and heavier.",
    ],
    parameters: imageSchema,
    executionMode: "sequential", // heavy GPU work — never run two concurrently
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },

    async execute(_toolCallId, params, signal, onUpdate, ctx) {
      const input = params as ImageToolInput;

      if (signal?.aborted) {
        return { content: [{ type: "text", text: "Cancelled." }], details: {} };
      }

      const modelKey = (input.model ?? DEFAULT_MODEL) as keyof typeof MODELS;
      const model = MODELS[modelKey] ?? MODELS[DEFAULT_MODEL];
      const cwd = ctx?.cwd ?? homedir();
      const targetW = input.width ?? 1024;
      const targetH = input.height ?? 1024;
      const steps = input.steps ?? model.defaultSteps;
      const seed = input.seed;
      const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;

      onUpdate?.({
        content: [{ type: "text", text: `Loading ${modelKey} weights (on demand) and generating…` }],
        details: { status: "starting" },
      });

      const outPath = await resolveOutputPath(input.output, cwd, modelKey, seed);
      await mkdir(dirname(outPath), { recursive: true });

      // mflux must get multiples of 16. Snap up so we can crop down to the exact request.
      const renderW = snapUp(targetW);
      const renderH = snapUp(targetH);
      const rawExt = ".png";
      const rawPath = join(dirname(outPath), `.${basename(outPath, extname(outPath))}_raw${rawExt}`);

      const binAbs = resolveBinary(model.bin);
      const args = [
        ...model.args,
        "--prompt", input.prompt,
        "--width", String(renderW),
        "--height", String(renderH),
        "--steps", String(steps),
        "--quantize", "4", // 4-bit is the safe default for 16 GB unified memory
        "--low-ram",
        "--output", rawPath,
      ];
      if (seed !== undefined) args.push("--seed", String(seed));

      const started = Date.now();
      let result;
      try {
        result = await pi.exec(binAbs, args, {
          signal,
          timeout: 20 * 60 * 1000,
          maxBuffer: 64 * 1024 * 1024,
        });
      } catch (err) {
        return {
          content: [{ type: "text", text: `Image generation failed: ${(err as Error).message}` }],
          details: { status: "error", error: (err as Error).message },
          isError: true,
        };
      }

      if (signal?.aborted) {
        return { content: [{ type: "text", text: "Image generation cancelled." }], details: { status: "cancelled" } };
      }

      if (result.code !== 0 || result.killed || result.truncated) {
        const msg = (result.stderr || result.stdout || "").slice(-2000);
        return {
          content: [{ type: "text", text: `Image generation failed (exit ${result.code}).\n${msg}` }],
          details: { status: "error", code: result.code, stderr: result.stderr },
          isError: true,
        };
      }

      // 1) Cover-crop the raw render to the exact requested dimensions into a temp PNG.
      //    (sips preserves the source format and ignores the dest extension, so we always crop to PNG.)
      const cropPath = withExt(outPath, "_crop.png");
      const crop = await runSips(args2SipsCrop(renderW, renderH, targetW, targetH, rawPath, cropPath));
      if (!crop.ok) {
        return {
          content: [{ type: "text", text: `Image generated but could not be cropped to ${targetW}x${targetH}.\n${crop.out}` }],
          details: { status: "error", stderr: crop.out, path: outPath },
          isError: true,
        };
      }

      // 2) Decide the final format: respect an explicit format / requested extension, but drop to JPEG
      //    when the cropped PNG would exceed the size budget.
      let wantJpeg = input.format === "jpg" || /\.[jJ][pP][gG]$/.test(outPath);
      if (!wantJpeg) {
        const cropInfo = await stat(cropPath).catch(() => null);
        if (cropInfo && cropInfo.size > maxBytes) wantJpeg = true;
      }
      const finalPath = wantJpeg ? withExt(outPath, ".jpg") : withExt(outPath, ".png");

      // 3) Explicitly re-encode into the target format (sips will not switch format on its own).
      const enc = await cvtSips(cropPath, finalPath, wantJpeg ? "jpeg" : "png");
      if (!enc.ok) {
        return {
          content: [{ type: "text", text: `Image cropped to ${targetW}x${targetH} but could not be encoded.\n${enc.out}` }],
          details: { status: "error", stderr: enc.out, path: finalPath },
          isError: true,
        };
      }

      const finalInfo = await stat(finalPath).catch(() => null);
      const seconds = Math.round((Date.now() - started) / 1000);
      const mime = wantJpeg ? "image/jpeg" : "image/png";

      const content: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }> = [
        {
          type: "text",
          text:
            `Generated ${modelKey} exactly ${targetW}x${targetH} (rendered at ${renderW}x${renderH} then cropped), ` +
            `${steps} steps, 4-bit (${seconds}s).\nSaved to: ${finalPath}` +
            (finalInfo ? `\nSize: ${Math.round(finalInfo.size / 1024)} KB` : ""),
        },
      ];

      if (input.returnImage !== false) {
        try {
          const buf = await readFile(finalPath);
          content.push({ type: "image", data: buf.toString("base64"), mimeType: mime });
        } catch {
          // image unreadable — still return the path
        }
      }

      return {
        content,
        details: {
          status: "ok",
          path: finalPath,
          model: modelKey,
          width: targetW,
          height: targetH,
          renderWidth: renderW,
          renderHeight: renderH,
          steps,
          seed: seed ?? null,
          bytes: finalInfo?.size ?? null,
          mimeType: mime,
          seconds,
        },
      };
    },
  });

  function args2SipsCrop(renderW: number, renderH: number, targetW: number, targetH: number, src: string, dest: string): string[] {
    // Center cover-crop to targetW x targetH; if render is already exact, just copy in the target format.
    if (renderW === targetW && renderH === targetH) {
      return ["-s", "format", extname(dest).slice(1) === "jpg" ? "jpeg" : "png", src, "--out", dest];
    }
    return ["--cropToHeightWidth", String(targetH), String(targetW), src, "--out", dest];
  }
}

// Resolve the output path: honor an explicit path (and its format), otherwise auto-name in ~/Downloads.
async function resolveOutputPath(
  output: string | undefined,
  cwd: string,
  model: string,
  seed: number | undefined,
): Promise<string> {
  if (output) {
    return isAbsolute(output) ? output : resolve(cwd, output);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
  const seedPart = seed !== undefined ? `_s${seed}` : "";
  return join(DEFAULT_OUTPUT_DIR, `${stamp}${seedPart}_${model}.png`);
}

function withExt(p: string, ext: string): string {
  return join(dirname(p), basename(p, extname(p)) + ext);
}
