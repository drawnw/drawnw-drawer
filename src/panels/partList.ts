// Parts in the parts list and how they travel in a drag.
import type { Part } from "@/usecase/command/drag";
import { ROLE_LABEL } from "@/model/labels";
import { DEVICE_ROLES } from "@/model/ops";

export const PART_MIME = "application/x-drawnw-part";

export const PARTS: { part: Part; label: string }[] = [
  { part: { kind: "area" }, label: "エリア" },
  ...DEVICE_ROLES.map((role): { part: Part; label: string } => ({ part: { kind: "device", role }, label: ROLE_LABEL[role] ?? role })),
  { part: { kind: "cloud" }, label: "クラウド" },
  { part: { kind: "unknown" }, label: "接続先不明 (?)" },
  { part: { kind: "none" }, label: "接続先なし (×)" },
];

/**
 * The part being dragged from the parts list. Browsers do not let a drop target read the drag's
 * data before the drop, so the canvas looks here to show where the part would go.
 */
let dragged: Part | null = null;
export const draggedPart = (): Part | null => dragged;
export function setDraggedPart(part: Part | null): void {
  dragged = part;
}

export function readPart(data: DataTransfer): Part | null {
  const raw = data.getData(PART_MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Part;
  } catch {
    return null;
  }
}
