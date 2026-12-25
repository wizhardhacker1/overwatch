"use client";

import { useEffect, useState } from "react";

const TABS = ["Overview", "Templates", "Runners", "Rollouts", "GitOps", "Gates", "Security", "Assist"] as const;

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/cicd", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error ?? "Request failed");
  return json;
}

export function CicdControl({
  tab,
  onTab,
  dora,
  bottlenecks,
}: {
  tab: string;
  onTab: (tab: string) => void;
  dora: { deploymentFrequency?: number; leadTimeHours?: number | null; changeFailureRate?: number | null; mttrHours?: number | null } | null;
  bottlenecks: Array<{ name: string; ms: number }>;
}) {
  const [data, setData] = useState<any>(null);
  const [message, setMessage] = useState("");
  const [yaml, setYaml] = useState("");
  const [repo, setRepo] = useState("owner/repo");
  const [runners, setRunners] = useState<any>(null);

  async function reload() {
    const response = await fetch("/api/cicd", { credentials: "same-origin" });
    if (response.ok) setData(await response.json());
  }

  useEffect(() => {
    reload().catch(() => setMessage("Unable to load CI/CD control plane."));
  }, []);

  function changeTab(next: string) {
    setMessage("");
    setYaml("");
    onTab(next);
  }

  async function run(action: Record<string, unknown>) {
    setMessage("");
    try {
      const json = await post(action);
      if (json.yaml) setYaml(json.yaml);
      if (json.workflow) setYaml(json.workflow);
      if (json.command) setYaml(json.command);
      if (json.snippet) setYaml(json.snippet);
      if (json.trust) setYaml(`${json.workflow}\n\n${json.trust}`);
      if (json.url) setMessage(`Pull request opened: ${json.url}`);
      else if (action.action === "build-workflow" || action.action === "replay" || action.action === "debug-snippet" || action.action === "oidc" || action.action === "runner-snippet") {
        setMessage("Generated.");
      } else setMessage("Saved.");
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed");
    }
  }

  return (
    <section className="panel">
      <div className="kicker">CI/CD CONTROL PLANE</div>
      <p className="muted">Local configuration is stored in Overwatch. Live GitHub telemetry is labeled separately and is never invented.</p>
      <div className="ci-tabs" role="tablist" aria-label="CI/CD sections">
        {TABS.map((item) => (
          <button key={item} className={tab === item ? "active" : ""} type="button" role="tab" aria-selected={tab === item} onClick={() => changeTab(item)}>
            {item}
          </button>
        ))}
      </div>
      {message ? <p className="banner">{message}</p> : null}

      {tab === "Overview" ? (
        <div className="stack">
          <p className="muted">
            DORA · deploy {dora?.deploymentFrequency ?? "n/a"}/day · lead {dora?.leadTimeHours ?? "n/a"}h · change fail {dora?.changeFailureRate ?? "n/a"}% · MTTR {dora?.mttrHours ?? "n/a"}h
          </p>
          <div className="kicker">STAGE BOTTLENECKS</div>
          {bottlenecks.length === 0 ? <p className="muted">No stage timings in the current telemetry.</p> : null}
          {bottlenecks.map((item) => (
            <div className="row" key={item.name}><span>{item.name}</span><span className="mono">{Math.round(item.ms / 1000)}s</span></div>
          ))}
        </div>
      ) : null}

      {tab === "Templates" ? (
        <div className="stack">
          {(data?.templates ?? []).map((item: any) => (
            <article className="card" key={item.slug}>
              <div>{item.name} · v{item.version} · {item.source === "local" ? "Local config" : "Built-in template"}</div>
              <div className="muted">{item.summary}</div>
              <button className="ghost" type="button" onClick={() => setYaml(item.yaml)}>Load YAML</button>
            </article>
          ))}
          <label>Runtime
            <select id="runtime" defaultValue="node">
              <option value="node">Node</option>
              <option value="python">Python</option>
              <option value="go">Go</option>
              <option value="docker">Docker Buildx</option>
            </select>
          </label>
          <label className="check-row"><input id="cache" type="checkbox" defaultChecked /> Cache layers</label>
          <input id="matrixOs" placeholder="Matrix OS, comma separated" defaultValue="ubuntu-latest,windows-latest" />
          <input id="matrixRuntime" placeholder="Matrix runtime, comma separated" defaultValue="20,22" />
          <button className="primary" type="button" onClick={() => run({
            action: "build-workflow",
            slug: "parallel-matrix",
            runtime: (document.getElementById("runtime") as HTMLSelectElement).value,
            cache: (document.getElementById("cache") as HTMLInputElement).checked,
            matrixOs: (document.getElementById("matrixOs") as HTMLInputElement).value.split(",").map((item) => item.trim()),
            matrixRuntime: (document.getElementById("matrixRuntime") as HTMLInputElement).value.split(",").map((item) => item.trim()),
          })}>Build workflow</button>
          <textarea value={yaml} onChange={(event) => setYaml(event.target.value)} rows={12} />
          <button className="ghost" type="button" onClick={() => navigator.clipboard.writeText(yaml).then(() => setMessage("YAML copied."))}>Copy YAML</button>
          <button className="ghost" type="button" onClick={() => {
            const blob = new Blob([yaml], { type: "text/yaml" });
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = "workflow.yml";
            link.click();
          }}>Download YAML</button>
          <input value={repo} onChange={(event) => setRepo(event.target.value)} placeholder="owner/repo" />
          <button className="ghost" type="button" onClick={() => run({ action: "save-template", slug: "smart-caching", yaml })}>Save template version</button>
          <button className="ghost" type="button" onClick={() => run({ action: "open-pr", repo, branch: "overwatch-workflow", path: ".github/workflows/overwatch.yml", yaml })}>Open pull request</button>
        </div>
      ) : null}

      {tab === "Runners" ? (
        <div className="stack">
          <input value={repo} onChange={(event) => setRepo(event.target.value)} placeholder="owner/repo" />
          <button className="ghost" type="button" onClick={() => fetch(`/api/cicd?view=runners&repo=${encodeURIComponent(repo)}`, { credentials: "same-origin" }).then((res) => res.json()).then(setRunners)}>Load runners</button>
          <p className="muted">{runners?.note ?? "Runner data is loaded on click."}</p>
          {(runners?.runners ?? []).map((runner: any) => (
            <div className="row" key={runner.id}><span>{runner.name}</span><span className="muted">{runner.status} · {(runner.labels ?? []).map((label: any) => label.name).join(", ")}</span></div>
          ))}
          <button className="ghost" type="button" onClick={() => run({ action: "runner-snippet", label: "ephemeral" })}>Show ephemeral runner snippet</button>
          {yaml ? <pre className="log-view">{yaml}</pre> : null}
        </div>
      ) : null}

      {tab === "Rollouts" ? (
        <div className="stack">
          <input id="rolloutProject" placeholder="Project id" defaultValue="app" />
          <select id="strategy" defaultValue="canary"><option value="canary">canary</option><option value="blue-green">blue-green</option></select>
          <input id="stages" defaultValue="10,50,100" />
          <input id="healthUrl" defaultValue="https://example.com/health" />
          <input value={repo} onChange={(event) => setRepo(event.target.value)} />
          <button className="primary" type="button" onClick={() => run({
            action: "save-rollout",
            projectId: (document.getElementById("rolloutProject") as HTMLInputElement).value,
            strategy: (document.getElementById("strategy") as HTMLSelectElement).value,
            stages: (document.getElementById("stages") as HTMLInputElement).value,
            maxErrorRate: 1,
            maxP95Ms: 500,
            healthUrl: (document.getElementById("healthUrl") as HTMLInputElement).value,
            repo,
            workflow: "rollback.yml",
          })}>Save rollout policy</button>
          {(data?.rollouts ?? []).map((item: any) => (
            <div className="row" key={item.id}>
              <span>{item.project_id} · {item.strategy} · {item.stages}</span>
              <button className="ghost" type="button" onClick={() => run({ action: "rollback", id: item.id })}>Dispatch rollback</button>
            </div>
          ))}
          {yaml ? <pre className="log-view">{yaml}</pre> : null}
        </div>
      ) : null}

      {tab === "GitOps" ? (
        <div className="stack">
          <input id="gitopsProject" defaultValue="app" />
          <input value={repo} onChange={(event) => setRepo(event.target.value)} />
          <input id="manifestPath" defaultValue="deploy" />
          <input id="cluster" defaultValue="prod" />
          <input id="namespace" defaultValue="apps" />
          <select id="tool" defaultValue="ArgoCD"><option>ArgoCD</option><option>Flux</option></select>
          <button className="primary" type="button" onClick={() => run({
            action: "save-gitops",
            projectId: (document.getElementById("gitopsProject") as HTMLInputElement).value,
            repo,
            branch: "main",
            manifestPath: (document.getElementById("manifestPath") as HTMLInputElement).value,
            cluster: (document.getElementById("cluster") as HTMLInputElement).value,
            namespace: (document.getElementById("namespace") as HTMLInputElement).value,
            tool: (document.getElementById("tool") as HTMLSelectElement).value,
          })}>Save GitOps target</button>
          {(data?.gitops?.targets ?? []).map((item: any) => (
            <div className="row" key={item.id}><span>{item.tool} · {item.repo}</span><span className="muted">{item.cluster}/{item.namespace}</span></div>
          ))}
          {(data?.gitops?.log ?? []).map((item: any) => (
            <div className="muted" key={item.id}>{item.status}: {item.detail}</div>
          ))}
          {yaml ? <pre className="log-view">{yaml}</pre> : null}
        </div>
      ) : null}

      {tab === "Gates" ? (
        <div className="stack">
          <select id="environment" defaultValue="production"><option>staging</option><option>production</option></select>
          <input id="windowStart" defaultValue="00:00" />
          <input id="windowEnd" defaultValue="23:59" />
          <input id="approvers" placeholder="approver usernames" defaultValue="admin" />
          <button className="primary" type="button" onClick={() => run({
            action: "save-gate",
            environment: (document.getElementById("environment") as HTMLSelectElement).value,
            windowStart: (document.getElementById("windowStart") as HTMLInputElement).value,
            windowEnd: (document.getElementById("windowEnd") as HTMLInputElement).value,
            approvers: (document.getElementById("approvers") as HTMLInputElement).value,
          })}>Save gate</button>
          <button className="ghost" type="button" onClick={() => run({ action: "request-promotion", projectId: "app", environment: (document.getElementById("environment") as HTMLSelectElement).value })}>Request promotion</button>
          {(data?.gates?.promotions ?? []).map((item: any) => (
            <div className="row" key={item.id}>
              <span>{item.project_id} · {item.environment} · {item.status}</span>
              {item.status === "pending" ? (
                <span>
                  <button className="ghost" type="button" onClick={() => run({ action: "decide-promotion", id: item.id, decision: "approved" })}>Approve</button>
                  <button className="ghost" type="button" onClick={() => run({ action: "decide-promotion", id: item.id, decision: "rejected" })}>Reject</button>
                </span>
              ) : null}
            </div>
          ))}
          <button className="ghost" type="button" onClick={() => fetch(`/api/cicd?view=environments&repo=${encodeURIComponent(repo)}`, { credentials: "same-origin" }).then((res) => res.json()).then((json) => setMessage(json.note ?? "Environments loaded."))}>Inspect GitHub environments</button>
          {(data?.audit ?? []).slice(0, 8).map((item: any) => (
            <div className="muted" key={item.id}>{item.created_at} · {item.kind} · {item.detail}</div>
          ))}
        </div>
      ) : null}

      {tab === "Security" ? (
        <div className="stack">
          <p className="muted">Scan and provenance status comes from repository workflow telemetry and local policy. Missing means the inspected workflow does not show that check.</p>
          <button className="ghost" type="button" onClick={() => run({ action: "oidc", provider: "aws", repo })}>Generate AWS OIDC trust</button>
          <button className="ghost" type="button" onClick={() => run({ action: "oidc", provider: "gcp", repo })}>Generate GCP OIDC trust</button>
          <button className="ghost" type="button" onClick={() => run({ action: "oidc", provider: "azure", repo })}>Generate Azure OIDC trust</button>
          {yaml ? <pre className="log-view">{yaml}</pre> : null}
        </div>
      ) : null}

      {tab === "Assist" ? (
        <div className="stack">
          <input id="flakyRepo" defaultValue="overwatch" />
          <input id="flakyTest" placeholder="Flaky test name" />
          <button className="primary" type="button" onClick={() => run({ action: "save-flaky", repo: (document.getElementById("flakyRepo") as HTMLInputElement).value, testName: (document.getElementById("flakyTest") as HTMLInputElement).value })}>Quarantine test</button>
          {(data?.flaky?.rows ?? []).map((item: any) => (
            <div className="row" key={item.id}>
              <span>{item.repo} · {item.test_name} · {item.status}</span>
              <button className="ghost" type="button" onClick={() => run({ action: "flaky-status", id: item.id, status: item.status === "quarantined" ? "resolved" : "quarantined" })}>Toggle</button>
            </div>
          ))}
          <pre className="log-view">{(data?.flaky?.ignoreList ?? []).join("\n") || "No quarantined tests."}</pre>
          <button className="ghost" type="button" onClick={() => run({ action: "replay", repo, workflow: "ci.yml", job: "test" })}>Generate local replay command</button>
          <button className="ghost" type="button" onClick={() => run({ action: "debug-snippet", actors: ["admin"] })}>Show opt-in debug workflow</button>
          {yaml ? <pre className="log-view">{yaml}</pre> : null}
        </div>
      ) : null}
    </section>
  );
}
