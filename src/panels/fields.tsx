// Property fields. Text is committed on blur or Enter, so one edit is one undo step.
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUiStore } from "@/store/ui";
import { asText } from "./format";

const NONE = "__none__";

function useReadOnly() {
  return useUiStore((s) => s.mode === "view");
}

export function TextField(props: { label: string; value: unknown; onCommit: (v: string) => void; testId?: string }) {
  // Remount when the stored value changes (e.g. undo), dropping the local edit.
  return <TextFieldInner key={asText(props.value)} {...props} />;
}

function TextFieldInner({ label, value, onCommit, testId }: { label: string; value: unknown; onCommit: (v: string) => void; testId?: string }) {
  const initial = asText(value);
  const [text, setText] = useState(initial);
  const readOnly = useReadOnly();
  const commit = () => text !== initial && onCommit(text.trim());
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Input
        value={text}
        readOnly={readOnly}
        data-testid={testId}
        className="h-8"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setText(initial);
        }}
      />
    </div>
  );
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: unknown;
  options: { value: string; label: string }[];
  onChange: (v: string | undefined) => void;
  testId?: string;
}) {
  const readOnly = useReadOnly();
  const current = value === undefined || value === null ? NONE : asText(value);
  // A value outside the choices is still shown as it is (the checker reports it).
  const all = current !== NONE && !options.some((o) => o.value === current) ? [...options, { value: current, label: current }] : options;
  return (
    <div className="flex flex-col gap-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={current} disabled={readOnly} onValueChange={(v) => onChange(v === NONE ? undefined : v)}>
        <SelectTrigger size="sm" className="w-full" data-testid={testId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>（未設定）</SelectItem>
          {all.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CheckField({ label, value, onChange }: { label: string; value: unknown; onChange: (v: boolean | undefined) => void }) {
  const readOnly = useReadOnly();
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" disabled={readOnly} checked={value === true} onChange={(e) => onChange(e.target.checked ? true : undefined)} />
      {label}
    </label>
  );
}
