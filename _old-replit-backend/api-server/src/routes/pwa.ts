import { Router, type IRouter, type Request, type Response } from "express";

const router: IRouter = Router();

const PALETTE = [
  "#3b82f6", // blue
  "#8b5cf6", // violet
  "#ec4899", // pink
  "#f59e0b", // amber
  "#10b981", // emerald
  "#06b6d4", // cyan
  "#f97316", // orange
  "#ef4444", // red
  "#14b8a6", // teal
  "#a855f7", // purple
];

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = ((hash << 5) - hash) + name.charCodeAt(i);
    hash |= 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "C";
  if (words.length === 1) return words[0][0].toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function generateIconSvg(name: string): string {
  const color = hashColor(name);
  const initials = getInitials(name);
  const fontSize = initials.length === 1 ? 280 : 200;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="120" fill="${color}"/>
  <text
    x="256"
    y="256"
    dy=".36em"
    text-anchor="middle"
    dominant-baseline="middle"
    font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif"
    font-weight="700"
    font-size="${fontSize}"
    fill="white"
    letter-spacing="-4"
  >${initials}</text>
</svg>`;
}

// GET /api/pwa/icon.svg?name=<name>
router.get("/pwa/icon.svg", (req: Request, res: Response) => {
  const name = String(req.query.name || "Drevix AI");
  const svg = generateIconSvg(name);
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(svg);
});

// GET /api/pwa/manifest.webmanifest?name=<name>&projectId=<id>
router.get("/pwa/manifest.webmanifest", (req: Request, res: Response) => {
  const name = String(req.query.name || "Drevix AI");
  const projectId = req.query.projectId ? String(req.query.projectId) : null;
  const color = hashColor(name);
  const shortName = name.length > 12 ? name.split(" ")[0] : name;
  const startUrl = projectId ? `/editor?projectId=${projectId}` : "/editor";
  const iconUrl = `/api/pwa/icon.svg?name=${encodeURIComponent(name)}`;

  const manifest = {
    name,
    short_name: shortName,
    description: `${name} — a Drevix AI project`,
    start_url: startUrl,
    display: "standalone",
    orientation: "any",
    background_color: "#0a0a0a",
    theme_color: color,
    icons: [
      { src: iconUrl, sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: iconUrl, sizes: "512x512", type: "image/svg+xml", purpose: "maskable" },
    ],
  };

  res.setHeader("Content-Type", "application/manifest+json");
  res.setHeader("Cache-Control", "no-cache");
  res.json(manifest);
});

export default router;
