/**
 * Image Generation Tool (mflux / MLX — tuned for FLUX.2 Klein 4B & Caliper art style)
 *
 * Registers a `generate_image` tool the model can call to render images locally
 * with mflux (Apple MLX). Model weights are loaded only when the tool runs: each
 * call spawns a fresh mflux process, generates one image, then exits and frees
 * unified memory.
 *
 * Configuration:
 *   Reads ~/.pi/agent/configs/image-gen.json (symlinked from ~/.agents/pi/configs/image-gen.json
 *   by setup.sh) and falls back to built-in defaults for an Apple M2 16 GB machine.
 *
 * Caliper defaults:
 *   - Uses FLUX.2 Klein 4B (`flux2-klein-4b-edit` with reference conditioning,
 *     `flux2-klein-4b` for raw text-only renders), 4-bit quantized, `--low-ram`,
 *     and `--compute-precision float16` (recommended by mflux for Apple M1/M2 GPUs).
 *   - In `style: "caliper"` (default), anchors Image 1 on a Caliper studio plate
 *     when the caller does not pass `referenceImages`, wraps bare scene prompts with
 *     Caliper three-ink pixel-manga + street-photo framing rules (without duplicating
 *     full `art.py shot` prompts), and finishes the output through `art.py finish`
 *     onto the exact 3-ink palette (#0F0E13, #A0A0A0, #FFFFFF) and square pixel grid.
 *   - Pass `style: "none"` for raw non-Caliper renders, or `finish: "off"` to inspect
 *     raw FLUX.2 Klein pixels before finishing manually.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import { existsSync, readFileSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve, isAbsolute, extname, dirname, basename } from "node:path";

interface ModelSpec {
  bin: string; // mflux binary name in ~/.local/bin
  modelArg?: string; // value for --model
  defaultSteps: number;
  kind: "img2img" | "edit";
  supportsGuidance: boolean;
  supportsComputePrecision: boolean;
  isFlux2Klein4b: boolean;
}

const MODELS: Record<string, ModelSpec> = {
  "flux2-klein-4b-edit": {
    bin: "mflux-generate-flux2-edit",
    modelArg: "flux2-klein-4b",
    defaultSteps: 4,
    kind: "edit",
    supportsGuidance: false,
    supportsComputePrecision: true,
    isFlux2Klein4b: true,
  },
  "flux2-klein-4b": {
    bin: "mflux-generate-flux2",
    modelArg: "flux2-klein-4b",
    defaultSteps: 4,
    kind: "img2img",
    supportsGuidance: false,
    supportsComputePrecision: true,
    isFlux2Klein4b: true,
  },
  "flux2-klein-base-4b-edit": {
    bin: "mflux-generate-flux2-edit",
    modelArg: "flux2-klein-base-4b",
    defaultSteps: 20,
    kind: "edit",
    supportsGuidance: true,
    supportsComputePrecision: true,
    isFlux2Klein4b: false,
  },
  "flux2-klein-base-4b": {
    bin: "mflux-generate-flux2",
    modelArg: "flux2-klein-base-4b",
    defaultSteps: 20,
    kind: "img2img",
    supportsGuidance: true,
    supportsComputePrecision: true,
    isFlux2Klein4b: false,
  },
  "z-image-turbo": {
    bin: "mflux-generate-z-image-turbo",
    defaultSteps: 8,
    kind: "img2img",
    supportsGuidance: false,
    supportsComputePrecision: false,
    isFlux2Klein4b: false,
  },
  "z-image": {
    bin: "mflux-generate-z-image",
    defaultSteps: 30,
    kind: "img2img",
    supportsGuidance: true,
    supportsComputePrecision: false,
    isFlux2Klein4b: false,
  },
  "flux-dev": {
    bin: "mflux-generate",
    modelArg: "dev",
    defaultSteps: 20,
    kind: "img2img",
    supportsGuidance: true,
    supportsComputePrecision: false,
    isFlux2Klein4b: false,
  },
  "flux-schnell": {
    bin: "mflux-generate",
    modelArg: "schnell",
    defaultSteps: 4,
    kind: "img2img",
    supportsGuidance: false,
    supportsComputePrecision: false,
    isFlux2Klein4b: false,
  },
};

type ModelKey = keyof typeof MODELS;
type StyleMode = "caliper" | "none";
type PresetName = "photo" | "card" | "banner" | "square";
type FinishMode = "dither" | "palette-only" | "off";
type PlateName = "shelter" | "river" | "balcony" | "canopy" | "desk" | "after-hours" | "bengaluru-street";
type LensName = "13mm" | "24mm" | "28mm" | "35mm" | "48mm" | "100mm" | "200mm" | "macro";

const PRESET_SIZES: Record<PresetName, { width: number; height: number }> = {
  photo: { width: 1200, height: 900 },
  card: { width: 1200, height: 630 },
  banner: { width: 1500, height: 500 },
  square: { width: 1024, height: 1024 },
};

const STUDIO_PLATES: Record<PlateName, { relPath: string; note: string }> = {
  shelter: {
    relPath: "world/04-Bus-shelter.png",
    note: "Match the pixel size, stepped line weight, single cool light pool, ordered silver dot screentone, and deep charcoal spacing. Recompose completely for the new scene and omit the bus shelter.",
  },
  river: {
    relPath: "world/02-River-crossing.png",
    note: "Match the wide nocturnal city scale, low horizon, tiny lit highlights, ordered silver dots, and deep charcoal sky. Recompose completely for the new scene.",
  },
  balcony: {
    relPath: "world/03-Balcony.png",
    note: "Match the foreground frame, receding urban geometry, stepped contours, ordered silver screentone, and charcoal shadows. Recompose completely for the new scene.",
  },
  canopy: {
    relPath: "style_references/cubbon-canopy.png",
    note: "Group nearby leaves and branches into connected charcoal silhouettes, use ordered silver dots in mid-distance crowns, and let small gaps carry light. Recompose for the new scene and omit the bench/path unless requested.",
  },
  desk: {
    relPath: "world/05-Notebook.png",
    note: "Match the close still-life pixel scale, crisp rim light, flat white planes, and ordered dot shadows. Recompose completely for the new subject.",
  },
  "after-hours": {
    relPath: "style_references/after-hours.png",
    note: "Match the wide city spacing, crisp stepped contours, ordered dot reflections, and quiet charcoal negative space. Recompose completely for the new scene and omit the original characters unless requested.",
  },
  "bengaluru-street": {
    relPath: "world/bengaluru/05-vidhana-soudha.png",
    note: "Match the Bengaluru street scale, crisp road perspective, three-ink vehicle/architecture stepping, and ordered silver screentone. Recompose completely for the new street scene.",
  },
};

const LENS_CUES: Record<LensName, string> = {
  "13mm": "13mm ultra-wide street framing with expansive field of view, steep converging lines, strong near-edge scale, and crisp front-to-back graphic detail.",
  "24mm": "24mm everyday smartphone wide-angle street framing with natural street context, balanced perspective recession, and crisp shapes across the frame.",
  "28mm": "28mm classic wide-normal street photography framing with tidy verticals, candid ground-level perspective, and minimal edge stretch.",
  "35mm": "35mm documentary street reportage framing with clean subject-to-street separation and minimal perspective distortion.",
  "48mm": "48mm normal eye-level framing with flat verticals, tighter subject isolation, and simplified background ink.",
  "100mm": "100mm telephoto street framing compressing foreground and background planes with near-parallel verticals and sparse distant dots.",
  "200mm": "200mm long-telephoto framing flattening distant street and architectural layers into stacked graphic planes.",
  macro: "Close-up macro street detail inches from the subject, exaggerated near scale falling quickly into sparse screentone and deep charcoal.",
};

interface ImageGenConfig {
  defaultModel: ModelKey;
  textOnlyModel: ModelKey;
  localModelPath: string | null;
  localModelPreQuantized: boolean;
  quantize: 3 | 4 | 5 | 6 | 8;
  computePrecision: "float16" | null;
  lowRam: boolean;
  steps: number | null;
  defaultStyle: StyleMode;
  defaultPreset: PresetName;
  defaultPlate: PlateName;
  studioDir: string;
  artScript: string;
  pythonBin: string;
  caliperFinish: {
    mode: FinishMode;
    pixel: number;
    autoBlackFloor: boolean;
    keepRaw: boolean;
  };
}

const DEFAULT_CONFIG: ImageGenConfig = {
  defaultModel: "flux2-klein-4b-edit",
  textOnlyModel: "flux2-klein-4b",
  localModelPath: null,
  localModelPreQuantized: false,
  quantize: 8,
  computePrecision: "float16",
  lowRam: true,
  steps: 4,
  defaultStyle: "caliper",
  defaultPreset: "photo",
  defaultPlate: "shelter",
  studioDir: join(homedir(), "Developer", "caliper_studio"),
  artScript: join(homedir(), ".agents", "skills", "caliper-art", "art.py"),
  pythonBin: "/usr/bin/python3",
  caliperFinish: {
    mode: "dither",
    pixel: 2,
    autoBlackFloor: true,
    keepRaw: false,
  },
};

const CONFIG_PATH = join(homedir(), ".pi", "agent", "configs", "image-gen.json");
const DEFAULT_OUTPUT_DIR = join(homedir(), "Downloads");
const JPEG_QUALITY = "82";

function expandHome(p: string): string {
  return p.startsWith("~/") ? join(homedir(), p.slice(2)) : p;
}

function loadConfig(): ImageGenConfig {
  try {
    const raw = readFileSync(CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const finishRaw = (parsed.caliperFinish ?? {}) as Record<string, unknown>;

    const defaultModel =
      typeof parsed.defaultModel === "string" && parsed.defaultModel in MODELS
        ? (parsed.defaultModel as ModelKey)
        : DEFAULT_CONFIG.defaultModel;
    const textOnlyModel =
      typeof parsed.textOnlyModel === "string" && parsed.textOnlyModel in MODELS
        ? (parsed.textOnlyModel as ModelKey)
        : DEFAULT_CONFIG.textOnlyModel;
    const quantize =
      parsed.quantize === 3 || parsed.quantize === 4 || parsed.quantize === 5 || parsed.quantize === 6 || parsed.quantize === 8
        ? parsed.quantize
        : DEFAULT_CONFIG.quantize;
    const computePrecision =
      parsed.computePrecision === "float16" || parsed.computePrecision === null
        ? parsed.computePrecision
        : DEFAULT_CONFIG.computePrecision;
    const defaultStyle: StyleMode =
      parsed.defaultStyle === "caliper" || parsed.defaultStyle === "none"
        ? parsed.defaultStyle
        : DEFAULT_CONFIG.defaultStyle;
    const defaultPreset: PresetName =
      typeof parsed.defaultPreset === "string" && parsed.defaultPreset in PRESET_SIZES
        ? (parsed.defaultPreset as PresetName)
        : DEFAULT_CONFIG.defaultPreset;
    const defaultPlate: PlateName =
      typeof parsed.defaultPlate === "string" && parsed.defaultPlate in STUDIO_PLATES
        ? (parsed.defaultPlate as PlateName)
        : DEFAULT_CONFIG.defaultPlate;
    const finishMode: FinishMode =
      finishRaw.mode === "dither" || finishRaw.mode === "palette-only" || finishRaw.mode === "off"
        ? finishRaw.mode
        : DEFAULT_CONFIG.caliperFinish.mode;
    const finishPixel =
      typeof finishRaw.pixel === "number" && Number.isInteger(finishRaw.pixel) && finishRaw.pixel >= 1 && finishRaw.pixel <= 8
        ? finishRaw.pixel
        : DEFAULT_CONFIG.caliperFinish.pixel;

    return {
      defaultModel,
      textOnlyModel,
      localModelPath: typeof parsed.localModelPath === "string" && parsed.localModelPath.trim() ? expandHome(parsed.localModelPath.trim()) : null,
      localModelPreQuantized: typeof parsed.localModelPreQuantized === "boolean" ? parsed.localModelPreQuantized : DEFAULT_CONFIG.localModelPreQuantized,
      quantize,
      computePrecision,
      lowRam: typeof parsed.lowRam === "boolean" ? parsed.lowRam : DEFAULT_CONFIG.lowRam,
      steps: typeof parsed.steps === "number" && Number.isInteger(parsed.steps) && parsed.steps >= 1 ? parsed.steps : DEFAULT_CONFIG.steps,
      defaultStyle,
      defaultPreset,
      defaultPlate,
      studioDir: typeof parsed.studioDir === "string" ? expandHome(parsed.studioDir) : DEFAULT_CONFIG.studioDir,
      artScript: typeof parsed.artScript === "string" ? expandHome(parsed.artScript) : DEFAULT_CONFIG.artScript,
      pythonBin: typeof parsed.pythonBin === "string" ? expandHome(parsed.pythonBin) : DEFAULT_CONFIG.pythonBin,
      caliperFinish: {
        mode: finishMode,
        pixel: finishPixel,
        autoBlackFloor:
          typeof finishRaw.autoBlackFloor === "boolean"
            ? finishRaw.autoBlackFloor
            : DEFAULT_CONFIG.caliperFinish.autoBlackFloor,
        keepRaw: typeof finishRaw.keepRaw === "boolean" ? finishRaw.keepRaw : DEFAULT_CONFIG.caliperFinish.keepRaw,
      },
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

const loraSchema = Type.Object({
  path: Type.String({ minLength: 1, description: "Local .safetensors path, Hugging Face repo, or collection spec." }),
  scale: Type.Optional(Type.Number({ minimum: 0, maximum: 2, description: "LoRA weight scale (default 1.0)." })),
});

const imageSchema = Type.Object({
  prompt: Type.String({
    minLength: 3,
    description:
      "Scene or edit description. In default `caliper` style, bare street/world descriptions are automatically framed in Caliper three-ink pixel manga using a studio style plate; full `art.py shot` prompts pass through verbatim.",
  }),
  model: Type.Optional(StringEnum(Object.keys(MODELS) as [string, ...string[]])),
  style: Type.Optional(
    StringEnum(["caliper", "none"] as const, {
      description:
        "Style pipeline. Default `caliper` (from config) anchors FLUX.2 Klein 4B on a Caliper studio plate, applies three-ink pixel-manga framing, and finishes to exact #0F0E13/#A0A0A0/#FFFFFF. Set `none` for raw non-Caliper renders.",
    }),
  ),
  plate: Type.Optional(
    StringEnum(Object.keys(STUDIO_PLATES) as [PlateName, ...PlateName[]], {
      description:
        "Caliper studio style plate to use as Image 1 when `referenceImages` is omitted (default `shelter`: night streets/platforms; `canopy`: trees/parks; `river`: bridges/skylines; `balcony`: framed openings; `desk`: close still lifes; `bengaluru-street`: Bengaluru roads/autos).",
    }),
  ),
  lens: Type.Optional(
    StringEnum(Object.keys(LENS_CUES) as [LensName, ...LensName[]], {
      description:
        "Optional street-photography focal length cue in `caliper` mode (`28mm` classic street, `24mm` phone wide, `35mm` documentary, `13mm` ultra-wide, `48mm`, `100mm`, `200mm`, `macro`).",
    }),
  ),
  preset: Type.Optional(
    StringEnum(Object.keys(PRESET_SIZES) as [PresetName, ...PresetName[]], {
      description:
        "Target dimensions shorthand when width/height are omitted: `photo` (1200x900, default in caliper mode), `card` (1200x630 OG card), `banner` (1500x500), `square` (1024x1024).",
    }),
  ),
  image: Type.Optional(
    Type.String({
      description:
        "Single source image path (absolute, or relative to cwd). In `caliper` mode with FLUX.2 Klein Edit, a real street photo passed here is automatically restyled using the selected Caliper plate as Image 1 and your photo as Image 2. In `none` mode with img2img models, acts as the img2img init image.",
    }),
  ),
  imageStrength: Type.Optional(
    Type.Number({
      minimum: 0,
      maximum: 1,
      description:
        "Controls how strongly `image` influences img2img output (0.0–1.0, mflux default 0.4). Unused for FLUX.2 Klein Edit.",
    }),
  ),
  referenceImages: Type.Optional(
    Type.Array(Type.String({ minLength: 1 }), {
      minItems: 1,
      description:
        "Explicit ordered reference image paths for multi-image editing with FLUX.2 Klein Edit (e.g. from `art.py shot`). When supplied, no extra Caliper style plate is prepended.",
    }),
  ),
  loras: Type.Optional(
    Type.Array(loraSchema, {
      minItems: 1,
      description: "Optional LoRA adapters passed to mflux via --lora.",
    }),
  ),
  quantize: Type.Optional(
    Type.Union([Type.Literal(3), Type.Literal(4), Type.Literal(5), Type.Literal(6), Type.Literal(8)], {
      description: "Weight quantization bits (default 8 from config for 16 GB Apple Silicon with --low-ram).",
    }),
  ),
  guidance: Type.Optional(
    Type.Number({
      minimum: 0,
      maximum: 30,
      description: "Guidance / CFG scale for undistilled models (flux2-klein-base-4b, z-image, flux-dev). Ignored on distilled flux2-klein-4b.",
    }),
  ),
  width: Type.Optional(
    Type.Integer({ minimum: 256, maximum: 2048, description: "Exact target width in pixels (overrides preset)." }),
  ),
  height: Type.Optional(
    Type.Integer({ minimum: 256, maximum: 2048, description: "Exact target height in pixels (overrides preset)." }),
  ),
  steps: Type.Optional(
    Type.Integer({ minimum: 1, maximum: 100, description: "Sampling steps (default 4 for distilled flux2-klein-4b, 20 for flux2-klein-base-4b)." }),
  ),
  seed: Type.Optional(
    Type.Integer({ minimum: 0, description: "Seed for reproducible output. Omit for a random image." }),
  ),
  finish: Type.Optional(
    StringEnum(["dither", "palette-only", "off"] as const, {
      description:
        "Caliper 3-ink pixel-grid post-processor via art.py (`dither`: default ordered Bayer screentone + exact 3 inks; `palette-only`: snap existing dots without adding dithering; `off`: keep raw model output).",
    }),
  ),
  pixel: Type.Optional(
    Type.Integer({
      minimum: 1,
      maximum: 8,
      description: "Caliper pixel-grid cell size for `finish` (default 2; use 1 for fine portraits, 3 for coarser grain or smaller card bytes).",
    }),
  ),
  keepRaw: Type.Optional(
    Type.Boolean({
      description: "When `finish` runs, also save the unfinished raw render beside the finished file as `<stem>_raw.png`.",
    }),
  ),
  anchor: Type.Optional(
    StringEnum(["left", "center", "right"] as const, {
      description: "Horizontal crop anchor for `finish` (default `center`).",
    }),
  ),
  verticalAnchor: Type.Optional(
    StringEnum(["top", "center", "bottom"] as const, {
      description: "Vertical crop anchor for `finish` (default `center`).",
    }),
  ),
  output: Type.Optional(
    Type.String({
      description:
        "Output file path (absolute, or relative to cwd). Omit to auto-name in ~/Downloads. Caliper mode defaults to lossless 2-bit PNG.",
    }),
  ),
  format: Type.Optional(StringEnum(["png", "jpg"] as const)),
  maxBytes: Type.Optional(
    Type.Integer({
      minimum: 1024,
      description: "Optional byte budget for non-Caliper renders: if set and PNG exceeds this size, re-encode as JPEG.",
    }),
  ),
  returnImage: Type.Optional(
    Type.Boolean({
      description:
        "Embed the generated image in the tool result so the model can inspect it. Default true. Set false for a lightweight path-only result.",
    }),
  ),
});

type ImageToolInput = Static<typeof imageSchema>;

function snapUp(n: number): number {
  return Math.ceil(n / 16) * 16;
}

function resolveBinary(bin: string): string {
  return join(homedir(), ".local", "bin", bin);
}

function isAlreadyCaliperPrompt(prompt: string): boolean {
  return /#0f0e13/i.test(prompt) || /stylized two-dimensional pixel manga/i.test(prompt);
}

function isInsideDir(filePath: string, dirPath: string): boolean {
  const rel = resolve(filePath);
  const base = resolve(dirPath);
  return rel === base || rel.startsWith(base + "/");
}

function buildCaliperPrompt(opts: {
  scene: string;
  width: number;
  height: number;
  plate: PlateName | null;
  hasInjectedPlate: boolean;
  hasRestylePhoto: boolean;
  lens?: LensName;
}): string {
  const { scene, width, height, plate, hasInjectedPlate, hasRestylePhoto, lens } = opts;
  const parts: string[] = [
    `Draw one wordless scene in stylized two-dimensional pixel manga, ${width} × ${height}. ${scene.trim()}`,
  ];

  if (lens) {
    parts.push(
      `Camera framing: ${LENS_CUES[lens]} Express focal length and depth through crisp drawn geometry only—never photographic bokeh blur, lens flare, vignette, or camera UI.`,
    );
  }

  if (hasInjectedPlate && plate) {
    const plateNote = STUDIO_PLATES[plate].note;
    if (hasRestylePhoto) {
      parts.push(
        `Image 1 — Drawing style master. ${plateNote}\n` +
          "Image 2 — Street composition reference. Preserve the framing, architectural lines, perspective, and subject placement of image 2, redrawing everything completely in image 1's three-ink pixel manga style. Remove photographic shading, color, blur, and clutter.",
      );
    } else {
      parts.push(`Image 1 — Drawing style master. ${plateNote}`);
    }
  }

  parts.push(
    "Compose like a complete, atmospheric street photograph with real foreground/midground depth and visual balance—never an isolated object floating in an empty void. " +
      "Keep strong high-contrast tonal separation so scene and architectural detail stays clearly legible: " +
      "pure pitch-black charcoal #0F0E13 for the night sky and deep shadows, crisp silver #A0A0A0 stepped edges and ordered dot screentone for unlit architectural and street planes, and clean white #FFFFFF for the main light source and highlights. " +
      "One fine square pixel grid throughout with stepped single-cell contours. " +
      "Use strictly three flat inks only: deep charcoal #0F0E13, silver #A0A0A0, and white #FFFFFF. " +
      "Render midtones as deliberate ordered dot screentone thinning into charcoal shadows, keeping white and charcoal planes clean and flat. " +
      "No photorealism, no 3D shading, no smooth gradients, no muddy flat grey skies, no color tints, no bokeh, no random grain, no borders, no lettering or watermarks.",
  );

  return parts.join("\n\n");
}

function upgradeToEditModel(key: ModelKey): ModelKey {
  if (key === "flux2-klein-4b") return "flux2-klein-4b-edit";
  if (key === "flux2-klein-base-4b") return "flux2-klein-base-4b-edit";
  return key;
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

  async function probeSipsSize(filePath: string): Promise<{ width: number; height: number } | null> {
    const r = await runSips(["-g", "pixelWidth", "-g", "pixelHeight", filePath]);
    if (!r.ok) return null;
    const wMatch = r.out.match(/pixelWidth:\s*(\d+)/);
    const hMatch = r.out.match(/pixelHeight:\s*(\d+)/);
    if (!wMatch || !hMatch) return null;
    const width = Math.min(2048, Math.max(256, Number(wMatch[1])));
    const height = Math.min(2048, Math.max(256, Number(hMatch[1])));
    return { width, height };
  }

  async function levelDarkFloor(opts: {
    pythonBin: string;
    source: string;
    output: string;
    signal?: AbortSignal;
  }): Promise<{ ok: boolean; leveled: boolean; note: string }> {
    // FLUX.2's VAE often decodes pure dark #0F0E13 voids slightly lifted around luminance 26-36,
    // which sits just above art.py's Bayer cutoff (24) and peppers solid charcoal skies with stray
    // silver dots. Clamp ONLY that narrow VAE black-floor lift (modal dark peak in [18..38],
    // floor <= 40) so true shadow voids stay pure #0F0E13 without ever crushing midtone building,
    // street, or architectural detail.
    const script = [
      "import sys",
      "from PIL import Image",
      "src, dst = sys.argv[1], sys.argv[2]",
      "im = Image.open(src).convert('L')",
      "hist = im.histogram()",
      "total = im.width * im.height",
      "dark_ratio = sum(hist[:48]) / max(1, total)",
      "dark_peak = max(range(0, 48), key=lambda v: hist[v])",
      "if dark_ratio >= 0.20 and 18 <= dark_peak <= 38:",
      "    floor = min(40, dark_peak + 4)",
      "    lut = [0 if i <= floor else min(255, round((i - floor) * 255 / (255 - floor))) for i in range(256)]",
      "    im.point(lut).save(dst)",
      "    print(f'leveled peak={dark_peak} floor={floor}')",
      "else:",
      "    print(f'unchanged ratio={dark_ratio:.2f} peak={dark_peak}')",
    ].join("\n");
    const r = await pi.exec(opts.pythonBin, ["-c", script, opts.source, opts.output], {
      signal: opts.signal,
      timeout: 30 * 1000,
      maxBuffer: 1024 * 1024,
    });
    const out = (r.stdout || "").trim();
    return { ok: r.code === 0, leveled: r.code === 0 && out.startsWith("leveled "), note: out };
  }

  async function runArtFinish(opts: {
    pythonBin: string;
    artScript: string;
    source: string;
    output: string;
    width: number;
    height: number;
    pixel: number;
    paletteOnly: boolean;
    anchor: string;
    verticalAnchor: string;
    signal?: AbortSignal;
  }): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    const args = [
      "-B",
      opts.artScript,
      "finish",
      opts.source,
      "--size",
      `${opts.width}x${opts.height}`,
      "--pixel",
      String(opts.pixel),
      "--anchor",
      opts.anchor,
      "--vertical-anchor",
      opts.verticalAnchor,
      "-o",
      opts.output,
    ];
    if (opts.paletteOnly) args.push("--palette-only");
    const r = await pi.exec(opts.pythonBin, args, {
      signal: opts.signal,
      timeout: 60 * 1000,
      maxBuffer: 8 * 1024 * 1024,
    });
    return {
      ok: r.code === 0,
      stdout: (r.stdout || "").trim(),
      stderr: (r.stderr || "").trim(),
    };
  }

  pi.registerTool({
    name: "generate_image",
    label: "Generate Image",
    description:
      "Generate or edit an image locally with FLUX.2 Klein 4B via Apple MLX (mflux), pre-configured for Caliper three-ink pixel-manga & street-photography output on a 16 GB Apple Silicon Mac. Defaults to anchoring on a Caliper studio plate and finishing to exact #0F0E13/#A0A0A0/#FFFFFF via art.py. Pass `style: \"none\"` for raw non-Caliper renders.",
    promptSnippet: "Generate or restyle Caliper three-ink pixel-manga images locally using FLUX.2 Klein 4B (mflux/MLX)",
    promptGuidelines: [
      "Default pipeline is FLUX.2 Klein 4B (`flux2-klein-4b-edit`) in `style: \"caliper\"` mode: it automatically anchors on a Caliper studio plate, applies three-ink pixel-manga framing, and finishes to exact #0F0E13/#A0A0A0/#FFFFFF via art.py.",
      "For street photography in Caliper style, describe the real location, single cool light source, and framing, and pick `plate` (`shelter` for night streets/platforms, `canopy` for trees/parks, `river` for bridges/skylines, `balcony` for framed views, `bengaluru-street` for Bengaluru roads/autos) plus optional `lens` (`28mm`, `24mm`, `35mm`, `100mm`, etc.).",
      "To restyle a real phone street photo into Caliper art, pass the photo path in `image` (keep `style: \"caliper\"`): the tool places the chosen Caliper plate as Image 1 and the photo as Image 2.",
      "When following the `caliper-art` skill with `art.py shot`, pass `referenceImages` and the printed `prompt` verbatim; set `finish: \"off\"` if you want to inspect the raw render before running `art.py finish` yourself (or `keepRaw: true` to save both).",
      "Use `preset: \"photo\"` (1200x900, default) for phone street shots, `preset: \"card\"` (1200x630) for blog OG cards, `preset: \"banner\"` (1500x500) for wide banners, or explicit `width`/`height`.",
      "Pass `style: \"none\"` only when the user explicitly asks for a non-Caliper / photorealistic image.",
    ],
    parameters: imageSchema,
    executionMode: "sequential", // heavy GPU work — never run two concurrently
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },

    async execute(_toolCallId, params, signal, onUpdate, ctx) {
      const input = params as ImageToolInput;
      const cfg = loadConfig();

      if (signal?.aborted) {
        return { content: [{ type: "text", text: "Cancelled." }], details: {} };
      }

      const cwd = ctx?.cwd ?? homedir();
      const styleMode: StyleMode = input.style ?? cfg.defaultStyle;
      const plateName: PlateName = input.plate ?? cfg.defaultPlate;

      const explicitRefs = (input.referenceImages ?? []).map((p) => resolveInputPath(p, cwd));
      const explicitImage = input.image ? resolveInputPath(input.image, cwd) : null;

      // Validate caller-supplied input files first.
      const callerInputs = [...(explicitImage ? [explicitImage] : []), ...explicitRefs];
      for (const p of callerInputs) {
        const info = await stat(p).catch(() => null);
        if (!info || !info.isFile()) {
          return {
            content: [{ type: "text", text: `Input image not found: ${p}` }],
            details: { status: "error", path: p },
            isError: true,
          };
        }
      }

      // Assemble final reference inputs.
      // In Caliper mode, if the caller didn't pass explicit referenceImages (like art.py shot does),
      // prepend a studio style plate as Image 1 so FLUX.2 Klein 4B locks onto the exact ink/grid style.
      let resolvedInputs: string[] = [];
      let injectedPlatePath: string | null = null;
      let hasRestylePhoto = false;
      let styleWarning: string | null = null;

      const requestedModelKey = input.model as ModelKey | undefined;
      const forceImg2ImgNonFlux2 =
        requestedModelKey !== undefined &&
        MODELS[requestedModelKey]?.kind === "img2img" &&
        !requestedModelKey.startsWith("flux2-klein");

      if (styleMode === "caliper" && explicitRefs.length === 0 && !forceImg2ImgNonFlux2) {
        const plateRel = STUDIO_PLATES[plateName].relPath;
        const candidatePlate = join(cfg.studioDir, plateRel);
        const plateExists = existsSync(candidatePlate);

        if (explicitImage && isInsideDir(explicitImage, cfg.studioDir)) {
          // Caller already passed a Caliper studio artwork directly as `image`.
          resolvedInputs = [explicitImage];
        } else if (plateExists) {
          injectedPlatePath = candidatePlate;
          if (explicitImage) {
            hasRestylePhoto = true;
            resolvedInputs = [candidatePlate, explicitImage];
          } else {
            resolvedInputs = [candidatePlate];
          }
        } else {
          if (input.plate) {
            return {
              content: [{ type: "text", text: `Caliper studio plate not found: ${candidatePlate}. Check studioDir in ~/.pi/agent/configs/image-gen.json.` }],
              details: { status: "error", path: candidatePlate },
              isError: true,
            };
          }
          styleWarning = `Studio plate missing at ${candidatePlate}; falling back to prompt-only Caliper style.`;
          resolvedInputs = explicitImage ? [explicitImage] : [];
        }
      } else {
        resolvedInputs = callerInputs;
      }

      // Resolve model: default to FLUX.2 Klein 4B Edit when references exist, FLUX.2 Klein 4B otherwise.
      let modelKey: ModelKey;
      if (requestedModelKey) {
        modelKey = resolvedInputs.length > 0 && (explicitRefs.length > 0 || injectedPlatePath !== null)
          ? upgradeToEditModel(requestedModelKey)
          : requestedModelKey;
      } else {
        modelKey = resolvedInputs.length > 0 ? cfg.defaultModel : cfg.textOnlyModel;
      }
      const model = MODELS[modelKey] ?? MODELS["flux2-klein-4b-edit"];

      if (model.kind === "edit" && resolvedInputs.length === 0) {
        return {
          content: [{ type: "text", text: `${modelKey} requires at least one reference image via \`image\` or \`referenceImages\` (or enable \`style: "caliper"\`).` }],
          details: { status: "error" },
          isError: true,
        };
      }
      if (model.kind === "img2img" && resolvedInputs.length > 1) {
        return {
          content: [{ type: "text", text: `${modelKey} supports only a single init image (\`image\`). Use \`flux2-klein-4b-edit\` for multiple referenceImages.` }],
          details: { status: "error" },
          isError: true,
        };
      }

      // Target dimensions:
      // 1. Explicit width/height
      // 2. Explicit preset
      // 3. Caller-supplied photo/reference dimensions (NEVER inherit from an auto-injected style plate!)
      // 4. Default preset (1200x900 photo in caliper mode, 1024x1024 in raw mode)
      let targetW = input.width;
      let targetH = input.height;
      if (targetW === undefined || targetH === undefined) {
        if (input.preset) {
          targetW ??= PRESET_SIZES[input.preset].width;
          targetH ??= PRESET_SIZES[input.preset].height;
        } else if (callerInputs.length > 0) {
          const probed = await probeSipsSize(callerInputs[0]);
          if (probed) {
            targetW ??= probed.width;
            targetH ??= probed.height;
          }
        }
      }
      if (targetW === undefined || targetH === undefined) {
        const fallback = styleMode === "caliper" ? PRESET_SIZES[cfg.defaultPreset] : PRESET_SIZES.square;
        targetW ??= fallback.width;
        targetH ??= fallback.height;
      }

      // Build final prompt: preserve full `art.py` prompts verbatim, wrap bare prompts in Caliper mode.
      const promptAlreadyCaliper = isAlreadyCaliperPrompt(input.prompt);
      const finalPrompt =
        styleMode === "caliper" && !promptAlreadyCaliper
          ? buildCaliperPrompt({
              scene: input.prompt,
              width: targetW,
              height: targetH,
              plate: injectedPlatePath ? plateName : null,
              hasInjectedPlate: injectedPlatePath !== null,
              hasRestylePhoto,
              lens: input.lens,
            })
          : input.prompt;

      const steps =
        input.steps ??
        (model.isFlux2Klein4b && cfg.steps !== null ? cfg.steps : model.defaultSteps);
      const quantize = input.quantize ?? cfg.quantize;
      const seed = input.seed;
      const finishMode: FinishMode =
        styleMode === "caliper" ? (input.finish ?? cfg.caliperFinish.mode) : "off";
      const finishPixel = input.pixel ?? cfg.caliperFinish.pixel;
      const keepRaw = input.keepRaw ?? cfg.caliperFinish.keepRaw;

      onUpdate?.({
        content: [
          {
            type: "text",
            text:
              `Loading ${modelKey} (${quantize}-bit${cfg.computePrecision && model.supportsComputePrecision ? `, ${cfg.computePrecision}` : ""}) ` +
              `and generating ${targetW}x${targetH} (${steps} steps)…`,
          },
        ],
        details: { status: "starting", model: modelKey },
      });

      const outPath = await resolveOutputPath(input.output, cwd, modelKey, seed);
      await mkdir(dirname(outPath), { recursive: true });

      const workDir = await mkdtemp(join(tmpdir(), "pi-image-gen-"));
      try {
        const renderW = snapUp(targetW);
        const renderH = snapUp(targetH);
        const rawPath = join(workDir, "raw.png");

        const binAbs = resolveBinary(model.bin);
        const args: string[] = [];

        // Model selection (supports optional pre-quantized local FLUX.2 Klein 4B folder from `mflux-save`)
        const useLocalFlux2 =
          model.isFlux2Klein4b && cfg.localModelPath !== null && existsSync(cfg.localModelPath);
        if (useLocalFlux2 && cfg.localModelPath) {
          args.push("--model", cfg.localModelPath, "--base-model", "flux2-klein-4b");
        } else if (model.modelArg) {
          args.push("--model", model.modelArg);
        }

        if (!(useLocalFlux2 && cfg.localModelPreQuantized)) {
          args.push("--quantize", String(quantize));
        }
        if (cfg.lowRam) {
          args.push("--low-ram");
        }
        if (model.supportsComputePrecision && cfg.computePrecision) {
          args.push("--compute-precision", cfg.computePrecision);
        }

        args.push(
          "--prompt", finalPrompt,
          "--width", String(renderW),
          "--height", String(renderH),
          "--steps", String(steps),
          "--output", rawPath,
        );

        if (seed !== undefined) args.push("--seed", String(seed));
        if (input.guidance !== undefined && model.supportsGuidance) {
          args.push("--guidance", String(input.guidance));
        }
        if (model.kind === "edit") {
          args.push("--image-paths", ...resolvedInputs);
        } else if (resolvedInputs.length === 1) {
          args.push("--image", resolvedInputs[0]);
          if (input.imageStrength !== undefined) {
            args.push(String(input.imageStrength));
          }
        }
        if (input.loras?.length) {
          for (const lora of input.loras) {
            const loraSpec = await resolveLoraSpec(lora.path, cwd);
            args.push("--lora", loraSpec);
            if (lora.scale !== undefined) args.push(String(lora.scale));
          }
        }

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

        const explicitJpeg = input.format === "jpg" || /\.(jpg|jpeg)$/i.test(outPath);
        let wantJpeg = explicitJpeg;
        let finishedViaArtPy = false;
        let finishedPixel: number | null = null;
        let finishSummary: string | null = null;
        let finishWarning: string | null = null;
        let savedRawPath: string | null = null;
        let finalPath = wantJpeg
          ? (outPath.toLowerCase().endsWith(".jpeg") ? outPath : withExt(outPath, ".jpg"))
          : withExt(outPath, ".png");

        // Caliper 3-ink pixel-grid finish via art.py (keeps lossless 2-bit PNG unless JPEG explicitly requested)
        if (finishMode !== "off" && !explicitJpeg && existsSync(cfg.artScript)) {
          const anchor = input.anchor ?? "center";
          const verticalAnchor = input.verticalAnchor ?? "center";
          const tryPixels = [finishPixel];
          if (finishPixel < 8) tryPixels.push(finishPixel + 1);

          let finishSource = rawPath;
          if (finishMode === "dither" && cfg.caliperFinish.autoBlackFloor) {
            const leveledPath = join(workDir, "leveled.png");
            const lvl = await levelDarkFloor({
              pythonBin: cfg.pythonBin,
              source: rawPath,
              output: leveledPath,
              signal,
            });
            if (lvl.leveled && existsSync(leveledPath)) {
              finishSource = leveledPath;
            }
          }

          let finishOk = false;
          let usedPixel: number | null = null;
          let lastErr = "";

          for (const px of tryPixels) {
            const tempOut = join(workDir, `finished_p${px}.png`);
            const fin = await runArtFinish({
              pythonBin: cfg.pythonBin,
              artScript: cfg.artScript,
              source: finishSource,
              output: tempOut,
              width: targetW,
              height: targetH,
              pixel: px,
              paletteOnly: finishMode === "palette-only",
              anchor,
              verticalAnchor,
              signal,
            });
            if (fin.ok) {
              await copyFile(tempOut, finalPath);
              finishOk = true;
              usedPixel = px;
              finishSummary = fin.stdout || `art.py finish (${finishMode}, pixel=${px})`;
              break;
            }
            lastErr = fin.stderr || fin.stdout;
            // Only retry with a larger pixel size when the 300 KB card/banner budget was exceeded.
            if (!/over 300 KB/i.test(lastErr)) break;
          }

          if (finishOk) {
            finishedViaArtPy = true;
            finishedPixel = usedPixel;
            if (keepRaw) {
              const rawDest = join(dirname(finalPath), `${basename(finalPath, extname(finalPath))}_raw.png`);
              const rawCrop = await runSips(args2SipsCrop(renderW, renderH, targetW, targetH, rawPath, rawDest));
              if (rawCrop.ok) savedRawPath = rawDest;
            }
          } else {
            finishWarning = `Caliper 3-ink finish skipped (${lastErr.split("\n").pop() || "error"}); returning raw FLUX.2 Klein output.`;
          }
        }

        // Standard sips crop + encode fallback (used when style=none, finish=off, explicit JPEG, or art.py finish fell back)
        if (!finishedViaArtPy) {
          const cropPath = join(workDir, "crop.png");
          const crop = await runSips(args2SipsCrop(renderW, renderH, targetW, targetH, rawPath, cropPath));
          if (!crop.ok) {
            return {
              content: [{ type: "text", text: `Image generated but could not be cropped to ${targetW}x${targetH}.\n${crop.out}` }],
              details: { status: "error", stderr: crop.out, path: outPath },
              isError: true,
            };
          }

          if (!wantJpeg && input.maxBytes !== undefined && input.format !== "png" && styleMode !== "caliper") {
            const cropInfo = await stat(cropPath).catch(() => null);
            if (cropInfo && cropInfo.size > input.maxBytes) wantJpeg = true;
          }
          finalPath = wantJpeg
            ? (outPath.toLowerCase().endsWith(".jpeg") ? outPath : withExt(outPath, ".jpg"))
            : withExt(outPath, ".png");

          const enc = await cvtSips(cropPath, finalPath, wantJpeg ? "jpeg" : "png");
          if (!enc.ok) {
            return {
              content: [{ type: "text", text: `Image cropped to ${targetW}x${targetH} but could not be encoded.\n${enc.out}` }],
              details: { status: "error", stderr: enc.out, path: finalPath },
              isError: true,
            };
          }
        }

        const finalInfo = await stat(finalPath).catch(() => null);
        const seconds = Math.round((Date.now() - started) / 1000);
        const mime = wantJpeg ? "image/jpeg" : "image/png";
        const modeSummary =
          model.kind === "edit"
            ? `edit (${resolvedInputs.length} ref${resolvedInputs.length === 1 ? "" : "s"}${injectedPlatePath ? `, plate=${plateName}` : ""})`
            : resolvedInputs.length === 1
              ? `img2img (strength ${input.imageStrength ?? 0.4})`
              : "txt2img";

        const lines = [
          `Generated ${modelKey} [${modeSummary}, style=${styleMode}] ${targetW}x${targetH} (rendered ${renderW}x${renderH}), ${steps} steps, ${quantize}-bit${cfg.computePrecision && model.supportsComputePrecision ? ` ${cfg.computePrecision}` : ""} (${seconds}s).`,
          `Saved to: ${finalPath}`,
        ];
        if (savedRawPath) lines.push(`Raw saved to: ${savedRawPath}`);
        if (finalInfo) lines.push(`Size: ${Math.round(finalInfo.size / 1024)} KB`);
        if (finishedViaArtPy && finishSummary) lines.push(`Caliper finish (${finishMode}): ${finishSummary}`);
        if (styleWarning) lines.push(`Warning: ${styleWarning}`);
        if (finishWarning) lines.push(`Warning: ${finishWarning}`);

        const content: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }> = [
          { type: "text", text: lines.join("\n") },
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
            rawPath: savedRawPath,
            model: modelKey,
            style: styleMode,
            plate: injectedPlatePath ? plateName : null,
            finished: finishedViaArtPy,
            finishMode,
            pixel: finishedPixel,
            mode: model.kind === "edit" ? "edit" : resolvedInputs.length === 1 ? "img2img" : "txt2img",
            inputImages: resolvedInputs,
            imageStrength: resolvedInputs.length === 1 && model.kind === "img2img" ? (input.imageStrength ?? 0.4) : null,
            width: targetW,
            height: targetH,
            renderWidth: renderW,
            renderHeight: renderH,
            steps,
            quantize,
            computePrecision: model.supportsComputePrecision ? cfg.computePrecision : null,
            seed: seed ?? null,
            bytes: finalInfo?.size ?? null,
            mimeType: mime,
            seconds,
          },
        };
      } finally {
        await rm(workDir, { recursive: true, force: true }).catch(() => {});
      }
    },
  });

  function args2SipsCrop(renderW: number, renderH: number, targetW: number, targetH: number, src: string, dest: string): string[] {
    if (renderW === targetW && renderH === targetH) {
      return ["-s", "format", /\.(jpg|jpeg)$/i.test(dest) ? "jpeg" : "png", src, "--out", dest];
    }
    return ["--cropToHeightWidth", String(targetH), String(targetW), src, "--out", dest];
  }
}

function resolveInputPath(p: string, cwd: string): string {
  if (p.startsWith("~/")) return join(homedir(), p.slice(2));
  return isAbsolute(p) ? p : resolve(cwd, p);
}

async function resolveLoraSpec(spec: string, cwd: string): Promise<string> {
  if (spec.startsWith("~/") || spec.startsWith("/") || spec.startsWith("./") || spec.startsWith("../")) {
    return resolveInputPath(spec, cwd);
  }
  const rel = resolve(cwd, spec);
  const info = await stat(rel).catch(() => null);
  return info?.isFile() ? rel : spec;
}

async function resolveOutputPath(
  output: string | undefined,
  cwd: string,
  model: string,
  seed: number | undefined,
): Promise<string> {
  if (output) {
    return resolveInputPath(output, cwd);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);
  const seedPart = seed !== undefined ? `_s${seed}` : "";
  return join(DEFAULT_OUTPUT_DIR, `${stamp}${seedPart}_${model}.png`);
}

function withExt(p: string, ext: string): string {
  return join(dirname(p), basename(p, extname(p)) + ext);
}
