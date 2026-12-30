import { useState, useCallback } from "react";
import { Language } from "../lib/snippets";

const JUDGE0_URL = "https://ce.judge0.com/submissions?wait=true&base64_encoded=false";

const JUDGE0_LANGUAGE_IDS: Partial<Record<Language, number>> = {
  javascript: 102,
  typescript: 101,
  python: 109,
  rust: 108,
  c: 103,
  "c++": 105,
  java: 91,
  go: 107,
  bash: 46,
};

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  code: number;
  compile_output: string;
}

export function useCodeExecutor() {
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [executionTimeMs, setExecutionTimeMs] = useState<number | null>(null);

  const execute = useCallback(async (code: string, language: Language) => {
    // Web assets are previewed through the project's HTML entry file.
    if (language === "html" || language === "css" || language === "svg") {
      setResult({
        stdout: "Web files cannot run in the console.\nOpen the project's HTML file in Preview instead.",
        stderr: "",
        compile_output: "",
        code: 0,
      });
      return;
    }

    setIsRunning(true);
    setError(null);
    setExecutionTimeMs(null);
    const startTime = performance.now();

    try {
      const languageId = JUDGE0_LANGUAGE_IDS[language];
      const response = await fetch(JUDGE0_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language_id: languageId,
          source_code: code,
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => response.statusText);
        throw new Error(`Execution API error (${response.status}): ${text}`);
      }

      const data = await response.json();

      const stdout = data.stdout || "";
      const stderr = data.stderr || "";
      const compileOutput = data.compile_output || "";
      const statusId: number = data.status?.id ?? 0;

      setResult({
        stdout,
        stderr,
        compile_output: compileOutput,
        code: statusId === 3 ? 0 : statusId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to execute code");
    } finally {
      const endTime = performance.now();
      setExecutionTimeMs(endTime - startTime);
      setIsRunning(false);
    }
  }, []);

  const clearResult = useCallback(() => {
    setResult(null);
    setError(null);
    setExecutionTimeMs(null);
  }, []);

  return { execute, isRunning, result, error, executionTimeMs, clearResult };
}
