import { Language, DEFAULT_SNIPPETS } from "./snippets";

export interface EditorFile {
  id: string;
  name: string;
  code: string;
  language: Language;
}

export const LANGUAGE_EXTENSIONS: Record<Language, string> = {
  javascript: "js",
  typescript: "ts",
  python: "py",
  rust: "rs",
  c: "c",
  "c++": "cpp",
  java: "java",
  go: "go",
  bash: "sh",
  html: "html",
  css: "css",
  svg: "svg",
};

export const LANGUAGE_COLORS: Record<Language, string> = {
  javascript: "#f7df1e",
  typescript: "#3178c6",
  python: "#3572a5",
  rust: "#dea584",
  c: "#a8b9cc",
  "c++": "#9c3b95",
  java: "#b07219",
  go: "#00acd7",
  bash: "#89e051",
  html: "#e34c26",
  css: "#663399",
  svg: "#ffb13b",
};

let _counter = 1;

export function createFile(
  language: Language = "javascript",
  nameSuffix?: string
): EditorFile {
  const ext = LANGUAGE_EXTENSIONS[language];
  const name = nameSuffix ?? `untitled-${_counter++}.${ext}`;
  return {
    id: crypto.randomUUID(),
    name,
    code: DEFAULT_SNIPPETS[language],
    language,
  };
}

export const INITIAL_FILES: EditorFile[] = [
  {
    id: crypto.randomUUID(),
    name: "main.js",
    code: DEFAULT_SNIPPETS["javascript"],
    language: "javascript",
  },
];
