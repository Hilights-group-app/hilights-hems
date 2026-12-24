export type AssistantMessage = { role: "user" | "assistant"; content: string };
export type AssistantProposal = {
  token: string;
  kind: "event" | "draft";
  operation?: "create" | "update";
  title: string;
  details: string[];
  lines: { name: string; quantity: number; unit: string; previousQuantity?: number }[];
};
export type AssistantStock = {
  ref: string;
  name: string;
  category: string;
  kind?: "led_screen" | "cable" | "equipment" | "truss";
  modelName?: string;
  modelRef?: string;
  cabinetSize?: string;
  /** Straight truss length, read from its inventory label; null means unverified. */
  linear?: { family: string; meters: number | null };
  total: number;
  available: number;
  physicalAvailable: number;
  branch?: "dubai" | "ksa";
  inUse?: number;
  maintenance?: number;
  events?: { name: string; quantity: number; kind: "local_event" | "dry_hire" }[];
  unit: "pcs" | "cab";
  period?: { start: string; end: string };
  sqm?: { total: number; available: number; cabinetArea: number };
};
export type AssistantReply = { text: string; proposals: AssistantProposal[]; stock?: AssistantStock[] };
