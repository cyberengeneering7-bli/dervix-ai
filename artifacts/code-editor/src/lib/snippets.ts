export const LANGUAGES = [
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "python", label: "Python" },
  { id: "rust", label: "Rust" },
  { id: "c", label: "C" },
  { id: "c++", label: "C++" },
  { id: "java", label: "Java" },
  { id: "go", label: "Go" },
  { id: "bash", label: "Bash" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
  { id: "svg", label: "SVG" },
] as const;

export type Language = typeof LANGUAGES[number]["id"];

export const DEFAULT_SNIPPETS: Record<Language, string> = {
  javascript: 'console.log("Hello, World!");',
  python: 'print("Hello, World!")',
  typescript: 'const msg: string = "Hello, World!";\nconsole.log(msg);',
  rust: 'fn main() {\n    println!("Hello, World!");\n}',
  c: '#include <stdio.h>\nint main() {\n    printf("Hello, World!\\n");\n    return 0;\n}',
  "c++": '#include <iostream>\nint main() {\n    std::cout << "Hello, World!" << std::endl;\n    return 0;\n}',
  java: 'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}',
  go: 'package main\nimport "fmt"\nfunc main() {\n    fmt.Println("Hello, World!")\n}',
  bash: 'echo "Hello, World!"',
  html: '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>Hello</title>\n</head>\n<body>\n  <h1>Hello, World!</h1>\n</body>\n</html>',
  css: "/* Add project styles here */\n",
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-label="Icon">\n  <circle cx="50" cy="50" r="42" fill="#087CFF" />\n</svg>',
};
