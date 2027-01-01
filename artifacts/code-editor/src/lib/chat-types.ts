export type ChatContent =
  | string
  | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;

export interface ChatMsg {
  role: "system" | "user" | "assistant";
  content: ChatContent;
}
