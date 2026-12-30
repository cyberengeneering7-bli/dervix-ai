import { Router, type IRouter } from "express";
import { GoogleGenAI } from "@google/genai";
import { db, aiUsageTable } from "@workspace/db";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const ai = new GoogleGenAI({ apiKey: process.env["GEMINI_API_KEY"] });

type UsageMetadata = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
};

function getUsageMetadata(value: unknown): UsageMetadata | null {
  if (!value || typeof value !== "object") return null;
  const metadata = (value as { usageMetadata?: unknown }).usageMetadata;
  if (!metadata || typeof metadata !== "object") return null;
  return metadata as UsageMetadata;
}

async function recordAiUsage(
  req: { user?: { id: string } },
  operation: string,
  metadata: UsageMetadata | null,
) {
  if (!req.user?.id) return;

  try {
    const promptTokens = metadata?.promptTokenCount ?? 0;
    const outputTokens = metadata?.candidatesTokenCount ?? 0;
    const totalTokens = metadata?.totalTokenCount ?? promptTokens + outputTokens;

    await db.insert(aiUsageTable).values({
      userId: req.user.id,
      operation,
      model: "gemini-2.5-flash",
      promptTokens,
      outputTokens,
      totalTokens,
    });
  } catch (error) {
    logger.error({ err: error, operation }, "Unable to record AI usage");
  }
}

const MAX_AI_ATTEMPTS = 3;
const RETRYABLE_AI_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function getAiErrorStatus(error: unknown, depth = 0): number | null {
  if (depth > 5) return null;

  if (typeof error === "number") return Number.isInteger(error) ? error : null;
  if (typeof error === "string") {
    const codeMatch = error.match(/\b(408|429|500|502|503|504)\b/);
    if (codeMatch) return Number(codeMatch[1]);
    if (/RESOURCE_EXHAUSTED/i.test(error)) return 429;
    if (/UNAVAILABLE|SERVICE_UNAVAILABLE|OVERLOADED/i.test(error)) return 503;
    if (/DEADLINE_EXCEEDED|TIMEOUT/i.test(error)) return 504;
    try {
      return getAiErrorStatus(JSON.parse(error) as unknown, depth + 1);
    } catch {
      return null;
    }
  }

  if (!error || typeof error !== "object") return null;
  const record = error as Record<string, unknown>;
  for (const key of ["statusCode", "status", "code"]) {
    const value = record[key];
    if (typeof value === "number" && Number.isInteger(value)) return value;
    if (typeof value === "string") {
      const nestedStatus = getAiErrorStatus(value, depth + 1);
      if (nestedStatus !== null) return nestedStatus;
    }
  }

  return getAiErrorStatus(record.error ?? record.message ?? record.cause, depth + 1);
}

function getAiErrorMessage(error: unknown, depth = 0): string {
  if (depth > 5) return "The AI request failed.";
  if (typeof error === "string") {
    try {
      return getAiErrorMessage(JSON.parse(error) as unknown, depth + 1);
    } catch {
      return error;
    }
  }
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    return getAiErrorMessage(record.error ?? record.message ?? record.details, depth + 1);
  }
  return "The AI request failed.";
}

function isRetryableAiError(error: unknown): boolean {
  const status = getAiErrorStatus(error);
  if (status !== null && RETRYABLE_AI_STATUSES.has(status)) return true;
  return /high demand|temporarily unavailable|resource[_ -]?exhausted|rate limit|timed? out|connection reset/i
    .test(getAiErrorMessage(error));
}

function getFriendlyAiError(error: unknown): string {
  const status = getAiErrorStatus(error);
  if (status === 429) {
    return "The AI service is receiving too many requests. I retried automatically, but it is still busy. Please wait a moment and try again.";
  }
  if (status === 503 || /high demand|UNAVAILABLE/i.test(getAiErrorMessage(error))) {
    return "The AI service is temporarily busy. I retried automatically, but it is still unavailable. Please try again in a minute.";
  }
  if (status !== null && status >= 500) {
    return "The AI service had a temporary error. I retried automatically, but it is still unavailable. Please try again shortly.";
  }
  return getAiErrorMessage(error);
}

async function withAiRetry<T>(
  operation: () => Promise<T>,
  onRetry?: (retryNumber: number) => void,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_AI_ATTEMPTS; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= MAX_AI_ATTEMPTS || !isRetryableAiError(error)) throw error;
      const retryNumber = attempt;
      logger.warn(
        { retryNumber, status: getAiErrorStatus(error) },
        "Retrying a transient AI service error",
      );
      onRetry?.(retryNumber);
      await new Promise((resolve) => setTimeout(resolve, 700 * 2 ** (attempt - 1)));
    }
  }
  throw new Error("The AI request failed after retrying.");
}

type BuildOptions = {
  theme?: "dark" | "light" | "auto";
  complexity?: "simple" | "advanced";
  color?: string;
  colorName?: string;
};

type FileData = { name: string; content: string; language: string };

function safeProjectPath(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const normalized = name.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  const segments = normalized.split("/").filter(Boolean);
  if (!segments.length || segments.some((segment) => segment === "." || segment === "..")) return null;
  return segments.join("/");
}

function normalizeProjectPath(name: string): string {
  return name.replace(/\\/g, "/").replace(/^\.?\//, "").toLowerCase();
}

function parseIncomingProjectFiles(value: unknown): FileData[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((file): FileData[] => {
    if (!file || typeof file !== "object") return [];
    const item = file as { name?: unknown; content?: unknown; language?: unknown };
    const name = safeProjectPath(item.name);
    if (!name || typeof item.content !== "string") return [];
    return [{
      name,
      content: item.content,
      language: typeof item.language === "string" ? item.language : "javascript",
    }];
  });
}

function parseProjectEditResponse(text: string): { summary: string; files: FileData[] } {
  const withoutFence = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = withoutFence.indexOf("{");
  const end = withoutFence.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI returned an invalid file update.");

  const parsed = JSON.parse(withoutFence.slice(start, end + 1)) as {
    summary?: unknown;
    files?: unknown;
  };
  if (!Array.isArray(parsed.files)) throw new Error("The AI did not return any updated files.");

  const files = parsed.files.flatMap((file): FileData[] => {
    if (!file || typeof file !== "object") return [];
    const item = file as { name?: unknown; content?: unknown; language?: unknown };
    const name = safeProjectPath(item.name);
    if (!name || typeof item.content !== "string") return [];
    return [{
      name,
      content: item.content,
      language: typeof item.language === "string" ? item.language : "javascript",
    }];
  });
  if (!files.length) throw new Error("The AI did not return any valid updated files.");

  return {
    summary: typeof parsed.summary === "string" ? parsed.summary : "Project files updated.",
    files,
  };
}

// ── System prompts ─────────────────────────────────────────────────────────

const QUALITY_SYSTEM_PROMPT = `You are an elite frontend engineer who writes production-quality, visually stunning code.

CRITICAL OUTPUT RULE:
Output ONLY raw code. Zero markdown. Zero backticks. Zero code fences. Zero explanations.
The very first character of your response must be the first character of the code.

══════════════════════════════════════════════════════
ABSOLUTE MANDATORY RULE — NO EXCEPTIONS:
Every single HTML file you generate MUST contain a <style> block with FULL professional CSS.
NEVER output unstyled HTML. NEVER use browser-default styling. NEVER use bullet points (<ul><li>) as a layout.
If you are asked for any app, UI, page, store, dashboard, profile, or interface — it must look like a real polished product.
Unstyled output = critical failure. Treat it like a syntax error.
══════════════════════════════════════════════════════

WHEN GENERATING HTML (any visual, game, UI, tool, animation, chart, app, store, profile, settings):
• Start with <!DOCTYPE html>
• ALWAYS include a <style> block — minimum 80 lines of CSS, no exceptions
• Embed all JS in <script> at end of body
• Prefer small inline SVG icons for interface controls and game UI. Give meaningful SVGs accessible labels/titles. Use emoji only when they are part of the requested content, not as replacement icons.

DESIGN SYSTEM — apply to every project:
:root {
  /* Set these based on theme and chosen accent color */
  --primary: #3b82f6;       /* accent color */
  --primary-light: rgba(59,130,246,0.15);
  --primary-dark: #1d4ed8;
  --bg: #0d0d14;            /* background */
  --surface: #16161f;       /* card/panel background */
  --surface-2: #1d1d2a;     /* nested surface */
  --border: rgba(255,255,255,0.07);
  --text: #e8e8f5;
  --text-muted: #7070a0;
  --radius: 12px;
  --shadow-sm: 0 1px 4px rgba(0,0,0,0.3);
  --shadow-md: 0 4px 16px rgba(0,0,0,0.4);
  --shadow-lg: 0 8px 32px rgba(0,0,0,0.5);
}

TYPOGRAPHY:
  font-family: 'Inter', system-ui, -apple-system, sans-serif
  body: 14-15px / 1.6
  headings: h1 28-32px bold, h2 20-24px semibold, h3 16-18px medium
  labels/badges: 11-12px uppercase letter-spacing: 0.05em

LAYOUT:
  • CSS Grid for page-level layouts, Flexbox for component-level
  • gap: everywhere (never margin between siblings)
  • Padding: 16-24px inside cards, 8-12px inside buttons

COMPONENTS — always styled like real apps:
  Cards: background var(--surface), border 1px solid var(--border), border-radius var(--radius), box-shadow var(--shadow-sm)
  Buttons (primary): background var(--primary), color white, padding 10px 20px, border-radius 8px, font-weight 600
  Buttons (secondary): background transparent, border 1px solid var(--border), color var(--text)
  Inputs: background var(--surface-2), border 1px solid var(--border), border-radius 8px, padding 10px 14px, color var(--text)
  Badges/pills: background var(--primary-light), color var(--primary), border-radius 99px, padding 3px 10px, font-size 12px
  Avatars: border-radius 50%, background gradient, display flex, align-items center, justify-content center

INTERACTIVITY:
  • transition: all 0.2s ease on every interactive element
  • :hover on cards → box-shadow var(--shadow-md), transform: translateY(-2px)
  • :hover on buttons → opacity 0.88 or slightly lighter background
  • :active on buttons → transform: scale(0.97)
  • Entrance animation: @keyframes fadeIn + slideUp on cards and sections

APP-SPECIFIC PATTERNS:
  App store / Play Store UI: App icon (gradient square with letter), name, rating stars (★★★★☆), category badges, install button, screenshots row, reviews section
  Settings page: List rows with icon + label + right control (toggle/arrow/value), section headers, dividers
  Profile page: Hero section with avatar/cover, stats row, tab bar, content grid
  Navigation: Sidebar or bottom tab bar with icons + labels, active state with primary color highlight
  Product page: Image carousel (CSS), price with currency symbol, add-to-cart button, specs table

DARK THEME (theme=dark):
  --bg: #0d0d14; --surface: #16161f; --surface-2: #1d1d2a;
  --border: rgba(255,255,255,0.07); --text: #e8e8f5; --text-muted: #7070a0;

LIGHT THEME (theme=light):
  --bg: #f5f6fb; --surface: #ffffff; --surface-2: #f0f0f8;
  --border: rgba(0,0,0,0.08); --text: #0f0f1a; --text-muted: #5a5a88;

AUTO THEME: @media (prefers-color-scheme: dark) switches the CSS vars.

GAME STANDARDS: requestAnimationFrame + delta time, start/game-over screens, score display, keyboard controls.
DASHBOARD STANDARDS: realistic sample data (15+ points), responsive grid, hover tooltips.
TOOL STANDARDS: keyboard support, validation, micro-animations.
RESPONSIVE: 320px–1440px. Touch targets 44×44px min. clamp() for fluid sizes.

SIMPLE MODE: ~100 lines CSS, clean and functional.
ADVANCED MODE: 300+ lines CSS, micro-interactions, gradient accents, layered shadows.`;

const REVIEW_SYSTEM_PROMPT = `You are a strict code quality reviewer. Fix bugs only.

RULES:
1. Fix ONLY bugs: syntax errors, runtime errors, undefined variables, broken logic
2. Do NOT change any visual design, styling, colors, layout, spacing, or features
3. Do NOT add new features or modify working code
4. If the code has no bugs, return it EXACTLY as-is without changing a single character
5. Output ONLY the raw corrected code. No explanations. No markdown. No backticks.`;

const EDIT_SYSTEM_PROMPT = `You are a surgical code editor. You make the smallest possible change to satisfy the user's request.

GOLDEN RULE: Touch only the lines that must change. Every other line must be byte-for-byte identical to the input.

WHAT "SURGICAL" MEANS:
  • "Change the name" → find the 1-3 occurrences of that name and replace them. Do NOT rewrite any CSS, JS logic, or HTML structure.
  • "Change the color to blue" → update the relevant CSS variable or color value(s) only. Do NOT rewrite layouts or JS.
  • "Add a dark mode toggle" → add the toggle element + the toggle JS handler + the CSS for dark mode vars. Do NOT restructure existing code.
  • "Add a timer feature" → insert the timer HTML + CSS + JS in the appropriate location. Do NOT rewrite existing sections.

FORBIDDEN ACTIONS — never do these:
  ✗ Do NOT rewrite, reformat, or reorganize code you aren't changing
  ✗ Do NOT rename variables or functions that aren't part of the request
  ✗ Do NOT add comments explaining what changed
  ✗ Do NOT improve, optimize, or refactor unrelated code
  ✗ Do NOT change indentation, whitespace, or code style outside the changed lines
  ✗ Do NOT remove existing features, elements, or styles

OUTPUT RULES:
  • Return the COMPLETE updated file — all original lines preserved + your minimal changes applied
  • Output ONLY raw code. No markdown. No backticks. No explanations. No "Here is the updated code:" preamble.
  • The very first character of your response must be the first character of the code.`;

const PROJECT_EDIT_SYSTEM_PROMPT = `You are a careful software engineer working inside an existing multi-file project.

Read all supplied project files and understand their relationships before making changes. Preserve existing architecture, file paths, coding style, and working features. Make the smallest coordinated set of changes that satisfies the request. Do not rewrite unrelated files or delete files. Return the complete contents of every changed or newly created file; never use placeholders or omit unchanged sections from a changed file.

For web projects, keep HTML, CSS, JavaScript, and SVG references consistent so the local project preview works. Keep new files beside related files unless the project already uses a suitable folder. Prefer accessible inline or local SVG for interface icons; do not use emoji as a substitute for interface icons.

Return ONLY valid JSON in this exact shape:
{"summary":"short plain-language description","files":[{"name":"relative/path.ext","language":"html|css|javascript|svg|...","content":"complete updated file contents"}]}
The files array must contain only changed or newly created files. Do not include markdown fences, comments outside JSON, or any other text.`;

// ── Helpers ────────────────────────────────────────────────────────────────

const VISUAL_KEYWORDS = [
  "game", "snake", "tetris", "pong", "pacman", "mario", "chess", "checkers",
  "animation", "animate", "animated", "canvas", "draw", "drawing", "paint", "pixel",
  "chart", "graph", "dashboard", "visualization", "visualize",
  "interactive", "ui", "interface", "webpage", "website", "landing page",
  "spinner", "loading", "bouncing", "particle", "particles",
  "clock", "timer", "countdown", "color picker", "calculator", "todo", "quiz",
  "app", "tool", "form", "component",
];

function isVisualRequest(prompt: string): boolean {
  const lower = prompt.toLowerCase();
  return VISUAL_KEYWORDS.some((kw) => lower.includes(kw));
}

function buildEnhancedPrompt(
  userPrompt: string,
  options: BuildOptions,
  visual: boolean
): string {
  const lines: string[] = [];

  if (visual) {
    lines.push(`Create a complete self-contained HTML file for: ${userPrompt}`);
  } else {
    lines.push(`Create: ${userPrompt}`);
  }

  if (options.theme && options.theme !== "auto") {
    lines.push(`Theme: ${options.theme} (apply the ${options.theme} palette from your guidelines)`);
  } else if (options.theme === "auto") {
    lines.push(`Theme: auto (implement both dark and light via @media prefers-color-scheme)`);
  }

  if (options.complexity) {
    lines.push(`Complexity: ${options.complexity} mode — ${options.complexity === "advanced" ? "full production quality with all visual enhancements" : "clean and simple, focus on functionality"}`);
  }

  if (options.color && options.colorName) {
    lines.push(`Primary accent color: ${options.colorName} (${options.color}) — use this for buttons, highlights, borders, active states, and key UI elements. Create lighter (40% opacity) and darker (20% darker) variants.`);
  }

  return lines.join("\n");
}

function splitHtmlToFiles(html: string): FileData[] {
  const styleMatches = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)];
  const cssContent = styleMatches.map((match) => match[1].trim()).filter(Boolean).join("\n\n");
  let styleIndex = 0;
  let cleanHtml = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, () => {
    if (!cssContent || styleIndex++ > 0) return "";
    return '  <link rel="stylesheet" href="app.css">';
  });

  const inlineScriptRe = /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
  const scriptMatches = [...cleanHtml.matchAll(inlineScriptRe)];
  const jsContent = scriptMatches.map((match) => match[1].trim()).filter(Boolean).join("\n\n");
  const firstScriptTag = scriptMatches[0]?.[0] ?? "";
  const moduleType = /\btype\s*=\s*(["'])module\1/i.test(firstScriptTag) ? ' type="module"' : "";
  let scriptIndex = 0;
  cleanHtml = cleanHtml.replace(inlineScriptRe, () => {
    if (!jsContent || scriptIndex++ > 0) return "";
    return `  <script${moduleType} src="app.js" defer></script>`;
  });

  const files: FileData[] = [{ name: "index.html", content: cleanHtml, language: "html" }];
  if (cssContent) files.push({ name: "app.css", content: cssContent, language: "css" });
  if (jsContent) files.push({ name: "app.js", content: jsContent, language: "javascript" });

  return files;
}

// ── Routes ──────────────────────────────────────────────────────────────────

// Legacy endpoint — kept for backward compat
router.post("/ai/generate", async (req, res) => {
  const { prompt, language } = req.body as { prompt?: string; language?: string };
  if (!prompt?.trim()) { res.status(400).json({ error: "prompt is required" }); return; }

  const visual = isVisualRequest(prompt.trim());
  const msg = visual
    ? `Generate a complete self-contained HTML file (CSS in <style>, JS in <script>) for: ${prompt.trim()}`
    : `Generate ${language || "javascript"} code for: ${prompt.trim()}`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let usageMetadata: UsageMetadata | null = null;
  try {
    usageMetadata = await withAiRetry(async () => {
      let attemptUsage: UsageMetadata | null = null;
      const stream = await ai.models.generateContentStream({
        model: "gemini-2.5-flash",
        config: { maxOutputTokens: 8192, systemInstruction: QUALITY_SYSTEM_PROMPT },
        contents: [{ role: "user", parts: [{ text: msg }] }],
      });
      for await (const chunk of stream) {
        attemptUsage = getUsageMetadata(chunk) ?? attemptUsage;
        if (chunk.text) res.write(`data: ${JSON.stringify({ content: chunk.text })}\n\n`);
      }
      return attemptUsage;
    }, (retry) => {
      res.write(`data: ${JSON.stringify({ reset: true, retry })}\n\n`);
    });
    await recordAiUsage(req, "generate", usageMetadata);
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    res.write(`data: ${JSON.stringify({ reset: true })}\n\n`);
    res.write(`data: ${JSON.stringify({ error: getFriendlyAiError(err) })}\n\n`);
  } finally {
    res.end();
  }
});

// New: full build with steps, review, multi-file
router.post("/ai/build", async (req, res) => {
  const {
    prompt, language, options = {}, multiFile = false, projectFiles: incomingFiles, activeFileName,
  } = req.body as {
    prompt?: string;
    language?: string;
    options?: BuildOptions;
    multiFile?: boolean;
    projectFiles?: unknown;
    activeFileName?: string;
  };

  if (!prompt?.trim()) { res.status(400).json({ error: "prompt is required" }); return; }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const send = (obj: Record<string, unknown>) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  const sendEvent = (
    event: "text" | "action" | "action_done",
    obj: Record<string, unknown>,
  ) => res.write(`event: ${event}\ndata: ${JSON.stringify(obj)}\n\n`);

  const trimmed = prompt.trim();
  const visual = isVisualRequest(trimmed);
  const enhancedPrompt = buildEnhancedPrompt(trimmed, options, visual);
  const existingFiles = parseIncomingProjectFiles(incomingFiles);

  sendEvent("text", { text: "I’ll build the requested app and review it before adding it to your editor." });
  sendEvent("action", {
    id: "build-plan",
    label: "Plan the build",
    status: "running",
    kind: "search",
  });
  sendEvent("action_done", { id: "build-plan", status: "done" });
  send({ step: "analyzing" });
  await new Promise((r) => setTimeout(r, 600));

  sendEvent("action", {
    id: "build-generate",
    label: "Generate code",
    status: "running",
    kind: "tool",
  });
  send({ step: "writing" });

  let fullCode = "";
  let generationUsage: UsageMetadata | null = null;
  try {
    generationUsage = await withAiRetry(async () => {
      let attemptUsage: UsageMetadata | null = null;
      fullCode = "";
      const stream = await ai.models.generateContentStream({
        model: "gemini-2.5-flash",
        config: { maxOutputTokens: 16000, systemInstruction: QUALITY_SYSTEM_PROMPT },
        contents: [{ role: "user", parts: [{ text: enhancedPrompt }] }],
      });
      for await (const chunk of stream) {
        attemptUsage = getUsageMetadata(chunk) ?? attemptUsage;
        if (chunk.text) {
          fullCode += chunk.text;
          send({ content: chunk.text });
        }
      }
      return attemptUsage;
    }, (retry) => {
      fullCode = "";
      send({ reset: true, retry });
    });
    await recordAiUsage(req, "build", generationUsage);
    sendEvent("action_done", { id: "build-generate", status: "done" });
  } catch (err) {
    sendEvent("action_done", { id: "build-generate", status: "failed" });
    send({ reset: true });
    send({ error: getFriendlyAiError(err) });
    res.end();
    return;
  }

  sendEvent("action", {
    id: "build-review",
    label: "Review generated code",
    status: "running",
    kind: "search",
  });
  send({ step: "reviewing" });

  let finalCode = fullCode;
  let reviewCompleted = false;
  let reviewUsage: UsageMetadata | null = null;
  try {
    const reviewResult = await withAiRetry(
      () => ai.models.generateContent({
        model: "gemini-2.5-flash",
        config: { maxOutputTokens: 16000, systemInstruction: REVIEW_SYSTEM_PROMPT },
        contents: [{ role: "user", parts: [{ text: `Review and fix any bugs in this code:\n\n${fullCode}` }] }],
      }),
      (retry) => send({ retry }),
    );
    reviewUsage = getUsageMetadata(reviewResult);
    await recordAiUsage(req, "review", reviewUsage);
    reviewCompleted = true;
    const reviewed = reviewResult.text?.trim() ?? "";
    if (reviewed.length > 50) {
      finalCode = reviewed;
      send({ reviewed: true });
    }
    sendEvent("action_done", { id: "build-review", status: "done" });
  } catch {
    sendEvent("action_done", { id: "build-review", status: "failed" });
  }

  const isHtml = /^<!doctype\s+html/i.test(finalCode.trim()) || /^<html[\s>]/i.test(finalCode.trim());
  const outputFiles = multiFile && isHtml
    ? splitHtmlToFiles(finalCode)
    : [{
        name: safeProjectPath(activeFileName) ?? (isHtml ? "index.html" : `main.${language === "python" ? "py" : "js"}`),
        content: finalCode,
        language: isHtml ? "html" : language ?? "javascript",
      }];

  for (const [index, file] of outputFiles.entries()) {
    const existing = existingFiles.some((item) =>
      normalizeProjectPath(item.name) === normalizeProjectPath(file.name)
    );
    const changeType = existing ? "updated" : "created";
    const actionId = `build-file-${index + 1}`;
    sendEvent("action", {
      id: actionId,
      label: `${existing ? "Editing" : "Creating"} ${file.name}`,
      status: "running",
      kind: "file",
      fileName: file.name,
      changeType,
    });
    sendEvent("action_done", {
      id: actionId,
      label: `${existing ? "Edited" : "Created"} ${file.name}`,
      status: "done",
      kind: "file",
      fileName: file.name,
      changeType,
    });
  }

  if (multiFile && isHtml) send({ files: outputFiles });
  sendEvent("text", {
    text: reviewCompleted
      ? "The code is ready, and I reviewed it before adding it to the editor."
      : "The code is ready in the editor. The final review could not be completed this time.",
  });
  send({ done: true });
  res.end();
});

// New: targeted edit
router.post("/ai/edit", async (req, res) => {
  const { prompt, currentCode, language, files: incomingFiles, activeFileName } = req.body as {
    prompt?: string;
    currentCode?: string;
    language?: string;
    files?: unknown;
    activeFileName?: string;
  };

  if (!prompt?.trim()) { res.status(400).json({ error: "prompt is required" }); return; }

  const projectFiles: FileData[] = Array.isArray(incomingFiles)
    ? incomingFiles.flatMap((file): FileData[] => {
        if (!file || typeof file !== "object") return [];
        const item = file as { name?: unknown; content?: unknown; language?: unknown };
        const name = safeProjectPath(item.name);
        if (!name || typeof item.content !== "string") return [];
        return [{
          name,
          content: item.content,
          language: typeof item.language === "string" ? item.language : "javascript",
        }];
      })
    : [];

  if (!projectFiles.length && currentCode?.trim()) {
    const legacyName = safeProjectPath(activeFileName) ?? `main.${language === "python" ? "py" : "js"}`;
    projectFiles.push({ name: legacyName, content: currentCode, language: language ?? "javascript" });
  }
  if (!projectFiles.length) {
    res.status(400).json({ error: "project files are required" });
    return;
  }
  if (projectFiles.length > 80) {
    res.status(413).json({ error: "This project has too many files to send to AI at once. Try closing unrelated files or simplifying the project." });
    return;
  }

  const activeName = safeProjectPath(activeFileName) ?? projectFiles[0].name;
  const context = projectFiles.map((file) =>
    `--- FILE: ${file.name} (${file.language}) ---\n${file.content}`
  ).join("\n\n");
  if (context.length > 300_000) {
    res.status(413).json({ error: "This project is too large to analyze in one request. Reduce the project size and try again." });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const trimmedPrompt = prompt.trim();
  const send = (obj: Record<string, unknown>) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
  const userMessage = `You are editing an existing multi-file web project, not starting over.

User request: ${JSON.stringify(trimmedPrompt)}
Currently selected file: ${activeName}

Read the project files below before deciding what to change. Preserve the existing structure, naming, coding style, and working behavior. Make the smallest set of coordinated changes that fully satisfies the request. If the change belongs in app.js, edit that existing file rather than replacing the project with a new single-file app. Add a new file only when it is useful (for example app.js, app.css, or an SVG asset), keep it beside the related files unless the project already uses folders, and update references so the preview can load it. You may update more than one file when the feature needs coordinated HTML, CSS, JavaScript, or SVG changes. Never rewrite unrelated files. Do not delete files unless the user explicitly asks. Prefer accessible inline SVG or project SVG assets for interface icons; do not replace app icons with emoji.

Return ONLY a JSON object with this exact shape:
{"summary":"short plain-language description","files":[{"name":"relative/path.ext","language":"html|css|javascript|svg|...","content":"complete updated contents"}]}
The files array must contain only changed or newly created files. Each returned file must include its COMPLETE contents. Use valid JSON escaping. Do not use markdown fences.

PROJECT FILES:
${context}`;

  try {
    send({ step: "analyzing" });
    send({ step: "writing" });
    const generated = await withAiRetry(async () => {
      let usageMetadata: UsageMetadata | null = null;
      let responseText = "";
      const stream = await ai.models.generateContentStream({
        model: "gemini-2.5-flash",
        config: { maxOutputTokens: 16000, systemInstruction: PROJECT_EDIT_SYSTEM_PROMPT },
        contents: [{ role: "user", parts: [{ text: userMessage }] }],
      });
      for await (const chunk of stream) {
        usageMetadata = getUsageMetadata(chunk) ?? usageMetadata;
        if (chunk.text) responseText += chunk.text;
      }
      return { usageMetadata, responseText };
    }, (retry) => send({ retry }));
    await recordAiUsage(req, "edit", generated.usageMetadata);
    const update = parseProjectEditResponse(generated.responseText);
    send({ ...update, done: true });
  } catch (err) {
    send({ error: getFriendlyAiError(err) });
  } finally {
    res.end();
  }
});

export default router;
