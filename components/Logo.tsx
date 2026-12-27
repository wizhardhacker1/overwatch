export function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
      <ellipse cx="32" cy="32" rx="26" ry="12" fill="none" stroke="#FFFFFF" strokeWidth="1.8" transform="rotate(-24 32 32)" />
      <path d="M18 34c6-10 22-10 28 0-6 10-22 10-28 0z" fill="none" stroke="#FFFFFF" strokeWidth="2" />
      <circle cx="32" cy="34" r="4.5" fill="#FFFFFF" />
      <path d="M32 8l4 8h-8z" fill="#FFFFFF" />
    </svg>
  );
}

export function Logo({
  name,
  compact = false,
  size = 44,
}: {
  name: string;
  compact?: boolean;
  size?: number;
}) {
  return (
    <div className="brand">
      <LogoMark size={size} />
      <div>
        <h1>{name}</h1>
        {compact ? null : <p>MISSION CONTROL</p>}
      </div>
    </div>
  );
}
