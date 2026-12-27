import { PALETTE, paletteColor, type PaletteName } from "@/lib/palette";

function seriesPoints(values: number[], width: number, height: number, pad = 4, left = 16) {
  const max = Math.max(1, ...values);
  const plotWidth = width - left;
  return values.map((value, index) => {
    const x = values.length === 1 ? left + plotWidth / 2 : left + (index / (values.length - 1)) * plotWidth;
    const y = height - (value / max) * (height - pad * 2) - pad;
    return { x, y, value };
  });
}

function movingAverage(values: number[]) {
  return values.map((_, index) => {
    const slice = values.slice(Math.max(0, index - 2), index + 1);
    return slice.reduce((sum, value) => sum + value, 0) / slice.length;
  });
}

function PlotGrid({ width, height }: { width: number; height: number }) {
  const rows = [0.25, 0.5, 0.75].map((ratio) => Math.round(height * ratio));
  return (
    <g className="plot-grid" aria-hidden="true">
      <rect x="0" y="0" width={width} height={height} fill="#0F1112" />
      {rows.map((y) => (
        <line key={y} x1="16" y1={y} x2={width} y2={y} stroke="#22272B" strokeWidth="1" strokeDasharray="3 3" />
      ))}
      {rows.map((y) => (
        <text key={`tick-${y}`} x="3" y={y + 3} fill="#FFFFFF" fontSize="8" fontFamily="JetBrains Mono, monospace">
          -
        </text>
      ))}
    </g>
  );
}

function PlotReadout({ values }: { values: number[] }) {
  const series = values.length ? values : [0];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const now = series[series.length - 1];
  return (
    <div className="plot-readout">
      <span>MIN {formatReadout(min)}</span>
      <span>MAX {formatReadout(max)}</span>
      <span>NOW {formatReadout(now)}</span>
    </div>
  );
}

function formatReadout(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function Sparkline({
  values,
  tone = "white",
  label,
  compare,
}: {
  values: number[];
  tone?: PaletteName;
  label?: string;
  compare?: boolean;
}) {
  const width = 160;
  const height = 48;
  const color = paletteColor(tone);
  const series = values.length ? values : [0];
  const points = seriesPoints(series, width, height, 6);
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = `16,${height} ${line} ${width},${height}`;
  const compareSeries = compare ? movingAverage(series) : null;
  const comparePoints = compareSeries ? seriesPoints(compareSeries, width, height, 6) : [];
  const compareLine = comparePoints.map((point) => `${point.x},${point.y}`).join(" ");
  const gradId = `spark-${tone}-${series.join("-").slice(0, 24)}`;
  const glowId = `glow-${tone}-${series.join("-").slice(0, 16)}`;
  return (
    <div className="plot-well">
      <svg className="chart spark" width="100%" height="48" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label ?? `${tone} trend`}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.38" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
          <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <PlotGrid width={width} height={height} />
        <polygon className="chart-area" fill={`url(#${gradId})`} points={area} />
        {compareLine ? (
          <polyline className="chart-line chart-compare" fill="none" stroke={PALETTE.cyan} strokeWidth="1.5" points={compareLine} />
        ) : null}
        <polyline className="chart-line" fill="none" stroke={color} strokeWidth="1.8" filter={`url(#${glowId})`} points={line} />
      </svg>
      <PlotReadout values={series} />
    </div>
  );
}

export function BarChart({
  values,
  labels,
  tone = "white",
}: {
  values: number[];
  labels?: string[];
  tone?: PaletteName;
}) {
  const width = 240;
  const height = 88;
  const color = paletteColor(tone, "white");
  const max = Math.max(1, ...values);
  const gap = 8;
  const left = 16;
  const barWidth = values.length ? (width - left - gap * (values.length + 1)) / values.length : width;
  return (
    <div className="plot-well">
      <svg className="chart bars" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Bar chart">
        <PlotGrid width={width} height={height} />
        {values.map((value, index) => {
          const h = Math.max(6, (value / max) * (height - 22));
          const x = left + gap + index * (barWidth + gap);
          const y = height - 16 - h;
          return (
            <g key={index}>
              <rect className="chart-bar" x={x} y={y} width={barWidth} height={Math.max(2, h)} fill={color} />
              <text x={x + barWidth / 2} y={height - 4} textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="JetBrains Mono, monospace">
                {labels?.[index] ?? String(value)}
              </text>
            </g>
          );
        })}
      </svg>
      <PlotReadout values={values.length ? values : [0]} />
    </div>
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
    <div className="plot-well">
      <svg className="chart donut" viewBox="0 0 120 80" role="img" aria-label="Donut chart">
        <rect x="0" y="0" width="120" height="80" fill="#0F1112" />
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
              strokeWidth="8"
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              transform="rotate(-90 40 40)"
            />
          );
          offset += length;
          return node;
        })}
        <text x="78" y="28" fill="#FFFFFF" fontSize="9" fontFamily="JetBrains Mono, monospace">
          {slices[0]?.label ?? ""}
        </text>
      </svg>
      <PlotReadout values={slices.map((slice) => slice.value)} />
    </div>
  );
}

export function Gauge({ value, label, tone = "white" }: { value: number; label: string; tone?: PaletteName }) {
  const clamped = Math.max(0, Math.min(100, value));
  const color = paletteColor(tone);
  const radius = 34;
  const circ = Math.PI * radius;
  const filled = (clamped / 100) * circ;
  return (
    <div className="plot-well">
      <svg className="chart gauge" viewBox="0 0 100 70" role="img" aria-label={`${label} ${clamped}%`}>
        <rect x="0" y="0" width="100" height="70" fill="#0F1112" />
        <path d="M16 58 A34 34 0 0 1 84 58" fill="none" stroke="#22272B" strokeWidth="8" />
        <path
          className="chart-gauge"
          d="M16 58 A34 34 0 0 1 84 58"
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeDasharray={`${filled} ${circ}`}
        />
        <text x="50" y="50" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontFamily="JetBrains Mono, monospace">
          {Math.round(clamped)}
        </text>
        <text x="50" y="64" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontFamily="JetBrains Mono, monospace">
          {label}
        </text>
      </svg>
      <div className="plot-readout">
        <span>VAL {Math.round(clamped)}</span>
        <span>MAX 100</span>
        <span>{label}</span>
      </div>
    </div>
  );
}

export function RingProgress({ value, tone = "green" }: { value: number; tone?: PaletteName }) {
  const clamped = Math.max(0, Math.min(100, value));
  const color = paletteColor(tone, "green");
  const radius = 18;
  const circ = 2 * Math.PI * radius;
  const filled = (clamped / 100) * circ;
  return (
    <div className="plot-well plot-well-inline">
      <svg className="chart ring" viewBox="0 0 48 48" role="img" aria-label={`${clamped}% complete`}>
        <rect x="0" y="0" width="48" height="48" fill="#0F1112" />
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
      <div className="plot-readout">
        <span>NOW {Math.round(clamped)}</span>
      </div>
    </div>
  );
}
