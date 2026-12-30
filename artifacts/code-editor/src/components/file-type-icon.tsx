import { Language } from "@/lib/snippets";
import { cn } from "@/lib/utils";

const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: "JS",
  typescript: "TS",
  python: "PY",
  rust: "RS",
  c: "C",
  "c++": "C++",
  java: "J",
  go: "GO",
  bash: "SH",
  html: "5",
  css: "#",
  svg: "SVG",
};

const LANGUAGE_COLORS: Record<Language, { fill: string; text: string }> = {
  javascript: { fill: "#f7df1e", text: "#111827" },
  typescript: { fill: "#3178c6", text: "#ffffff" },
  python: { fill: "#3776ab", text: "#ffd343" },
  rust: { fill: "#dea584", text: "#111827" },
  c: { fill: "#6c8ebf", text: "#ffffff" },
  "c++": { fill: "#9c3b95", text: "#ffffff" },
  java: { fill: "#b07219", text: "#ffffff" },
  go: { fill: "#00acd7", text: "#ffffff" },
  bash: { fill: "#89e051", text: "#111827" },
  html: { fill: "#e34c26", text: "#ffffff" },
  css: { fill: "#663399", text: "#ffffff" },
  svg: { fill: "#ffb13b", text: "#111827" },
};

export function FileTypeIcon({
  language,
  className,
}: {
  language: Language;
  className?: string;
}) {
  const colors = LANGUAGE_COLORS[language];

  if (language === "html") {
    return (
      <svg
        viewBox="0 0 32 32"
        role="img"
        aria-label="HTML5 file"
        className={cn("h-5 w-5 flex-none", className)}
      >
        <path d="M4.5 2.5h23l-2.1 24.2L16 29.5l-9.4-2.8L4.5 2.5Z" fill="#e34f26" />
        <path d="M16 5v21.4l7.2-2.2L25 5H16Z" fill="#ef652a" />
        <path
          d="M9.3 8.2h13.4l-.4 3.1h-9.7l.3 2.8h9.1l-.9 8.1-5.1 1.5-5.1-1.5-.3-4h3.2l.2 1.7 2 .6 2-.6.3-2.8h-7.1L9.3 8.2Z"
          fill="#fff"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      role="img"
      aria-label={`${language} file`}
      className={cn("h-5 w-5 flex-none", className)}
    >
      <path
        d="M7 2.75h11.5L25 9.25v19.5H7a2 2 0 0 1-2-2v-22a2 2 0 0 1 2-2Z"
        fill={colors.fill}
        opacity="0.98"
      />
      <path d="M18.5 2.75v6.5H25" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.5" />
      <text
        x="15.5"
        y="21"
        textAnchor="middle"
        fill={colors.text}
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fontSize={language === "c++" || language === "svg" ? "6" : "8"}
        fontWeight="800"
      >
        {LANGUAGE_LABELS[language]}
      </text>
    </svg>
  );
}