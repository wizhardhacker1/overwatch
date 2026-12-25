export function HelpLink({ anchor }: { anchor: string }) {
  return (
    <a className="help-link" href={`/docs/USER_GUIDE.md#${anchor}`} title="Open the user guide">
      ?
    </a>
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
