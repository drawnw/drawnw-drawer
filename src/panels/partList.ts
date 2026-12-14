// Parts in the parts list and how they travel in a drag.
import type { Part } from "@/app/actions";
import { ROLE_LABEL } from "@/model/labels";
import { DEVICE_ROLES } from "@/model/ops";

export const PART_MIME = "application/x-drawnw-part";

export const PARTS: { part: Part; label: string }[] = [
  { part: { kind: "site" }, label: "拠点" },
  ...DEVICE_ROLES.map((role): { part: Part; label: string } => ({ part: { kind: "device", role }, label: ROLE_LABEL[role] ?? role })),
  { part: { kind: "cloud" }, label: "クラウド" },
  { part: { kind: "unknown" }, label: "接続先不明 (?)" },
];

export function readPart(data: DataTransfer): Part | null {
  const raw = data.getData(PART_MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Part;
  } catch {
    return null;
  }
}
