import { cn } from "@/lib/utils";

export function DrevixMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      role="img"
      aria-label="Drevix"
      className={cn("h-5 w-5 flex-none", className)}
    >
      <defs>
        <linearGradient id="drevix-blue" x1="70" y1="70" x2="440" y2="440" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2563FF" />
          <stop offset="0.55" stopColor="#087CFF" />
          <stop offset="1" stopColor="#00C7FF" />
        </linearGradient>
        <linearGradient id="drevix-navy" x1="120" y1="80" x2="390" y2="430" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#142F63" />
          <stop offset="1" stopColor="#07162F" />
        </linearGradient>
      </defs>
      <path
        d="M82 72 H238 C352 72 430 145 430 256 C430 367 352 440 238 440 H82 V344 H226 C289 344 326 313 326 256 C326 199 289 168 226 168 H82 Z"
        fill="url(#drevix-navy)"
      />
      <path
        d="M266 72 L340 146 L414 72 H456 V114 L382 188 L456 262 V304 H414 L340 230 L266 304 L192 230 L234 188 L192 146 Z"
        fill="url(#drevix-blue)"
      />
      <path
        d="M150 205 H221 C252 205 270 223 270 256 C270 289 252 307 221 307 H150"
        fill="none"
        stroke="#fff"
        strokeWidth="24"
        strokeLinecap="round"
      />
    </svg>
  );
}