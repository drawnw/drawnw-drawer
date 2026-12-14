import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LINK_TYPE_LABEL } from "@/model/labels";
import type { LinkType } from "@/model/ops";
import { useUiStore } from "@/store/ui";

/** The type of the next line drawn. */
export function LinkTypePicker() {
  const linkType = useUiStore((s) => s.linkType);
  const setLinkType = useUiStore((s) => s.setLinkType);
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">線:</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={linkType}
        onValueChange={(v) => v && setLinkType(v as LinkType)}
      >
        {(["cable", "wireless", "carrier"] as const).map((t) => (
          <ToggleGroupItem key={t} value={t} data-testid={`linktype-${t}`}>
            {LINK_TYPE_LABEL[t]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
