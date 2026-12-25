import { PALETTE, paletteColor, type PaletteName } from "@/lib/palette";

function seriesPoints(values: number[], width: number, height: number, pad = 4) {
  const max = Math.max(1, ...values);
  return values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - (value / max) * (height - pad * 2) - pad;
    return { x, y, value };
  });
}

export function Sparkline({
  values,
  tone = "white",
  label,
}: {
  values: number[];
  tone?: PaletteName;
  label?: string;
}) {
  const width = 160;
  const height = 36;
  const color = paletteColor(tone);
  const points = seriesPoints(values.length ? values : [0], width, height);
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  const gradId = `spark-${tone}-${values.join("-").slice(0, 24)}`;
  return (
    <svg className="chart spark" width="100%" height="48" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label ?? `${tone} trend`}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.45" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <polygon className="chart-area" fill={`url(#${gradId})`} points={area} />
      <polyline className="chart-line" fill="none" stroke={color} strokeWidth="2.2" points={line} />
    </svg>
  );
}

export function BarChart({
  values,
  labels,
  tone = "blue",
}: {
  values: number[];
  labels?: string[];
  tone?: PaletteName;
}) {
  const width = 240;
  const height = 88;
  const color = paletteColor(tone, "blue");
  const max = Math.max(1, ...values);
  const gap = 8;
  const barWidth = values.length ? (width - gap * (values.length + 1)) / values.length : width;
  return (
    <svg className="chart bars" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Bar chart">
      {values.map((value, index) => {
        const h = Math.max(6, (value / max) * (height - 22));
        const x = gap + index * (barWidth + gap);
        const y = height - 16 - h;
        return (
          <g key={index}>
            <rect className="chart-bar" x={x} y={y} width={barWidth} height={Math.max(2, h)} fill={color} rx="2" />
            <text x={x + barWidth / 2} y={height - 4} textAnchor="middle" fill="#d5dbe0" fontSize="8">
              {labels?.[index] ?? String(value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function AreaChart({ values, tone = "white" }: { values: number[]; tone?: PaletteName }) {
  return <Sparkline values={values} tone={tone} label="Area trend" />;
}

export function DonutChart({
  slices,
}: {
  slices: Array<{ label: string; value: number; tone: PaletteName }>;
}) {
  const total = Math.max(1, slices.reduce((sum, slice) => sum + slice.value, 0));
  let offset = 0;
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  return (
    <svg className="chart donut" viewBox="0 0 120 80" role="img" aria-label="Donut chart">
      {slices.map((slice) => {
        const length = (slice.value / total) * circ;
        const dash = `${length} ${circ - length}`;
        const node = (
          <circle
            key={slice.label}
            className="chart-donut"
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke={PALETTE[slice.tone]}
            strokeWidth="10"
            strokeDasharray={dash}
            strokeDashoffset={-offset}
            transform="rotate(-90 40 40)"
          />
        );
        offset += length;
        return node;
      })}
      <text x="78" y="28" fill="#FFFFFF" fontSize="9">
        {slices[0]?.label ?? ""}
      </text>
    </svg>
  );
}

export function Gauge({ value, label, tone = "white" }: { value: number; label: string; tone?: PaletteName }) {
  const clamped = Math.max(0, Math.min(100, value));
  const color = paletteColor(tone);
  const radius = 34;
  const circ = Math.PI * radius;
  const filled = (clamped / 100) * circ;
  return (
    <svg className="chart gauge" viewBox="0 0 100 70" role="img" aria-label={`${label} ${clamped}%`}>
      <path d="M16 58 A34 34 0 0 1 84 58" fill="none" stroke="#22272B" strokeWidth="8" />
      <path
        className="chart-gauge"
        d="M16 58 A34 34 0 0 1 84 58"
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeDasharray={`${filled} ${circ}`}
      />
      <text x="50" y="50" textAnchor="middle" fill={color} fontSize="14" fontFamily="JetBrains Mono, monospace">
        {Math.round(clamped)}
      </text>
      <text x="50" y="64" textAnchor="middle" fill="#aeb6bd" fontSize="8">
        {label}
      </text>
    </svg>
  );
}

export function RingProgress({ value, tone = "green" }: { value: number; tone?: PaletteName }) {
  const clamped = Math.max(0, Math.min(100, value));
  const color = paletteColor(tone, "green");
  const radius = 18;
  const circ = 2 * Math.PI * radius;
  const filled = (clamped / 100) * circ;
  return (
    <svg className="chart ring" viewBox="0 0 48 48" role="img" aria-label={`${clamped}% complete`}>
      <circle cx="24" cy="24" r={radius} fill="none" stroke="#22272B" strokeWidth="5" />
      <circle
        className="chart-ring"
        cx="24"
        cy="24"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeDasharray={`${filled} ${circ - filled}`}
        transform="rotate(-90 24 24)"
      />
    </svg>
  );
}
