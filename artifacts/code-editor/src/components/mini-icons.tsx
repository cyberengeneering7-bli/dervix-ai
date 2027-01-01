import type { SVGProps } from "react";

// Tiny inline icons, so the build never depends on icon names of the icon library.
function Svg(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      width="1em"
      height="1em"
      aria-hidden="true"
      {...props}
    />
  );
}

export const EyeIcon = (p: SVGProps<SVGSVGElement>) => (
  <Svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></Svg>
);
export const EyeOffIcon = (p: SVGProps<SVGSVGElement>) => (
  <Svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /><path d="M3 3l18 18" /></Svg>
);
export const RefreshIcon = (p: SVGProps<SVGSVGElement>) => (
  <Svg {...p}><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></Svg>
);
export const ImageIcon = (p: SVGProps<SVGSVGElement>) => (
  <Svg {...p}><rect x="3" y="5" width="14" height="14" rx="2" /><circle cx="8.5" cy="10.5" r="1.5" /><path d="M17 15l-3.5-3.5L5 19" /><path d="M19 3v6M16 6h6" /></Svg>
);
