"use client";

import { useDashboard } from "@/components/useDashboard";

export default function PullsPage() {
  const { data } = useDashboard<any>();
  if (!data) return <p className="muted">Loading pull requests…</p>;
  return (
    <>
      <h2>Pull Requests</h2>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>PR</th>
              <th>Repo</th>
              <th>Author</th>
              <th>Title</th>
            </tr>
          </thead>
          <tbody>
            {data.pulls.map((pull: any) => (
              <tr key={`${pull.repo}-${pull.number}`}>
                <td>#{pull.number}</td>
                <td>{pull.repo}</td>
                <td>{pull.author}</td>
                <td>{pull.title}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
