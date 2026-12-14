import { roleSymbol } from "./roles";

// Device icons: a rounded square with a short symbol. Colours come from CSS variables.
export function DeviceIcon({ role }: { role?: string }) {
  const symbol = roleSymbol(role);
  return (
    <svg viewBox="0 0 48 40" className="h-10 w-12" aria-hidden>
      <rect x="1" y="1" width="46" height="38" rx="8" fill="var(--node-fill)" stroke="var(--node-stroke)" strokeWidth="2" />
      <text
        x="24"
        y="21"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={symbol.length > 2 ? 12 : 15}
        fontWeight="600"
        fill="var(--node-text)"
      >
        {symbol}
      </text>
    </svg>
  );
}

export function CloudShape() {
  return (
    <svg viewBox="0 0 120 64" className="absolute inset-0 h-full w-full" aria-hidden preserveAspectRatio="none">
      <path
        d="M30 58 H92 A20 20 0 0 0 96 19 A28 28 0 0 0 46 14 A20 20 0 0 0 22 30 A14 14 0 0 0 30 58 Z"
        fill="var(--node-fill)"
        stroke="var(--node-stroke)"
        strokeWidth="2"
      />
    </svg>
  );
}
