export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="none" stroke="#94A3B8" strokeWidth="1.5" />
      <ellipse cx="32" cy="32" rx="26" ry="12" fill="none" stroke="#22D3EE" strokeWidth="1.8" transform="rotate(-24 32 32)" />
      <path d="M18 34c6-10 22-10 28 0-6 10-22 10-28 0z" fill="none" stroke="#F8FAFC" strokeWidth="2" />
      <circle cx="32" cy="34" r="4.5" fill="#22D3EE" />
      <path d="M32 8l4 8h-8z" fill="#22D3EE" />
    </svg>
  );
}

export function Logo({ name, compact = false }: { name: string; compact?: boolean }) {
  return (
    <div className="brand">
      <LogoMark />
      <div>
        <h1>{name}</h1>
        {compact ? null : <p>MISSION CONTROL</p>}
      </div>
    </div>
  );
}
