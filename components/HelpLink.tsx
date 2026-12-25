export function HelpLink({ anchor }: { anchor: string }) {
  return (
    <a className="help-link" href={`/docs/USER_GUIDE.md#${anchor}`} title="Open the user guide">
      ?
    </a>
  );
}

export function DataSourceBadge({ source, error }: { source?: string; error?: string | null }) {
  const label = source === "live" ? "Live" : source === "error" ? "Error" : "Sample";
  return (
    <p className="kicker" data-source={label.toLowerCase()}>
      DATA {label.toUpperCase()}
      {source === "error" && error ? ` · ${error}` : ""}
    </p>
  );
}

export function EmptyState({ title, next }: { title: string; next: string }) {
  return (
    <div className="banner">
      <strong>{title}</strong>
      <div>{next}</div>
    </div>
  );
}
