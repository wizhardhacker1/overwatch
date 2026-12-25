import { cacheTtlMs } from "./env";
import { cached } from "./cache";
import { fetchGithubSnapshot } from "./github";
import { githubJson } from "./github-http";
import { getOpsSnapshot } from "./ops";
import { mapPool } from "./pool";
import { currentUser } from "./request-context";
import { getGithubLoginForUser, getGithubTokenForUser } from "./secrets";

export const CICD_CAPABILITIES = [
  { id: "pipelines-as-code", name: "Pipelines as Code", detect: "Version-controlled workflow YAML under .github/workflows." },
  { id: "smart-caching", name: "Smart Caching & Incremental Builds", detect: "Dependency, Docker layer, or build-output cache actions." },
  { id: "parallel-matrix", name: "Parallel & Matrix Execution", detect: "strategy.matrix or parallel jobs." },
  { id: "ephemeral-runners", name: "Ephemeral & Hybrid Runners", detect: "runs-on labels for hosted or self-hosted runners." },
  { id: "reusable-workflows", name: "Reusable Workflows & Templates", detect: "workflow_call or uses: of a reusable workflow." },
  { id: "progressive-delivery", name: "Progressive Delivery", detect: "Blue-green, canary, or gradual traffic shifting." },
  { id: "automated-rollbacks", name: "Automated Rollbacks & Verification", detect: "Rollback or post-deploy verification steps." },
  { id: "gitops-sync", name: "GitOps & Kubernetes Sync", detect: "Argo, Flux, or Kubernetes manifests reconciled from Git." },
  { id: "environment-gates", name: "Environment Gates & Approvals", detect: "environment: gates, approvals, or deployment windows." },
  { id: "oidc-auth", name: "OIDC Secretless Authentication", detect: "id-token: write for short-lived cloud credentials." },
  { id: "shift-left-security", name: "Shift-Left Security Scanning", detect: "SAST, SCA, secret, or container scanning on pull requests." },
  { id: "supply-chain", name: "Supply Chain Provenance", detect: "SBOM generation or artifact signing / attestation." },
  { id: "ai-assisted", name: "AI-Assisted Authoring & Troubleshooting", detect: "On-click Overwatch helper; not inferred as live repo config." },
  { id: "pipeline-observability", name: "Pipeline Observability & DORA Metrics", detect: "Overwatch pipeline telemetry and DORA cards." },
  { id: "interactive-debugging", name: "Interactive Debugging", detect: "Job log drill-down in Overwatch; SSH replay is not assumed." },
] as const;

export type CapabilityStatus = "configured" | "missing" | "observed" | "unknown";

export type CapabilityRow = {
  id: string;
  name: string;
  status: CapabilityStatus;
  evidence: string;
};

function decodeContent(json: unknown): string {
  if (!json || typeof json !== "object") return "";
  const row = json as { content?: string; encoding?: string };
  if (!row.content) return "";
  return Buffer.from(row.content.replace(/\n/g, ""), row.encoding === "base64" ? "base64" : "utf8").toString("utf8");
}

export function detectCapabilities(input: {
  workflowFiles: string[];
  workflowText: string;
  repoFiles: string[];
  hasPipelineTelemetry: boolean;
}): CapabilityRow[] {
  const yaml = input.workflowText;
  const files = [...input.workflowFiles, ...input.repoFiles].join("\n").toLowerCase();
  const hasWorkflows = input.workflowFiles.length > 0;
  const checks: Record<string, { status: CapabilityStatus; evidence: string }> = {
    "pipelines-as-code": hasWorkflows
      ? { status: "configured", evidence: input.workflowFiles.slice(0, 4).join(", ") }
      : { status: "missing", evidence: "No .github/workflows YAML found." },
    "smart-caching": /actions\/cache|cache:\s*(npm|pip|yarn|pnpm)|docker\/build-push-action|cache-dependency-path/.test(yaml)
      ? { status: "configured", evidence: "Cache or build-layer reuse found in workflow YAML." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No cache action detected." },
    "parallel-matrix": /strategy:\s*\n\s*matrix:|matrix:/.test(yaml) || (yaml.match(/^\s{2}[A-Za-z0-9_-]+:\s*$/gm) ?? []).length > 1
      ? { status: "configured", evidence: "Matrix or multiple jobs found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No matrix or parallel jobs detected." },
    "ephemeral-runners": /runs-on:\s*.*(ubuntu|windows|macos|self-hosted)/.test(yaml)
      ? { status: "configured", evidence: "runs-on labels found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No runs-on label detected." },
    "reusable-workflows": /workflow_call|uses:\s*\.\/\.github\/workflows\/|uses:\s*[\w.-]+\/[\w.-]+\/\.github\/workflows\//.test(yaml)
      ? { status: "configured", evidence: "Reusable workflow call found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No reusable workflow detected." },
    "progressive-delivery": /canary|blue-green|blue_green|traffic.?shift|rollout/.test(yaml + files)
      ? { status: "configured", evidence: "Progressive delivery terms found." }
      : { status: "missing", evidence: "No canary or blue-green config detected." },
    "automated-rollbacks": /rollback|roll-back|auto.?halt|verify.?deploy/.test(yaml)
      ? { status: "configured", evidence: "Rollback or verification step found." }
      : { status: "missing", evidence: "No automated rollback step detected." },
    "gitops-sync": /argocd|fluxcd|kind:\s*(Deployment|HelmRelease|Kustomization)/i.test(files + yaml)
      ? { status: "configured", evidence: "GitOps or Kubernetes manifest found." }
      : { status: "missing", evidence: "No Argo, Flux, or Kubernetes sync manifest detected." },
    "environment-gates": /environment:\s*\n?\s*name:|environment:\s*[\w-]+|required_reviewers|deployment.?window/.test(yaml)
      ? { status: "configured", evidence: "Environment gate found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No environment approval gate detected." },
    "oidc-auth": /id-token:\s*write/.test(yaml)
      ? { status: "configured", evidence: "OIDC id-token permission found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No id-token: write permission detected." },
    "shift-left-security": /codeql|semgrep|trivy|osv-scanner|npm audit|gitleaks|dependency-review|snyk|secret.?scan/.test(yaml)
      ? { status: "configured", evidence: "Security scan step found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No shift-left scan detected." },
    "supply-chain": /sbom|cyclonedx|cosign|attest|slsa|provenance/.test(yaml)
      ? { status: "configured", evidence: "SBOM or signing step found." }
      : { status: hasWorkflows ? "missing" : "unknown", evidence: "No SBOM or signing step detected." },
    "ai-assisted": { status: "observed", evidence: "Available on click in Overwatch. Not auto-detected from repo YAML." },
    "pipeline-observability": input.hasPipelineTelemetry
      ? { status: "observed", evidence: "Overwatch pipeline and DORA telemetry is available for this account." }
      : { status: "unknown", evidence: "Connect GitHub to load pipeline telemetry." },
    "interactive-debugging": { status: "observed", evidence: "Failed-run logs can be opened from CI/CD. Runner SSH is not configured by Overwatch." },
  };

  return CICD_CAPABILITIES.map((capability) => ({
    id: capability.id,
    name: capability.name,
    status: checks[capability.id]?.status ?? "unknown",
    evidence: checks[capability.id]?.evidence ?? capability.detect,
  }));
}

async function loadRepoWorkflowText(owner: string, repo: string, fetchImpl: typeof fetch) {
  const listing = await githubJson(`/repos/${owner}/${repo}/contents/.github/workflows`, fetchImpl);
  const files: string[] = [];
  const chunks: string[] = [];
  if (listing.ok && Array.isArray(listing.json)) {
    const entries = (listing.json as Array<{ name?: string; type?: string }>)
      .filter((entry) => entry.type === "file" && entry.name && /\.ya?ml$/.test(entry.name))
      .slice(0, 6);
    for (const entry of entries) {
      files.push(`.github/workflows/${entry.name}`);
      const file = await githubJson(`/repos/${owner}/${repo}/contents/.github/workflows/${entry.name}`, fetchImpl);
      if (file.ok) chunks.push(decodeContent(file.json).slice(0, 4000));
    }
  }
  const root = await githubJson(`/repos/${owner}/${repo}/contents/`, fetchImpl);
  const repoFiles =
    root.ok && Array.isArray(root.json)
      ? (root.json as Array<{ name?: string }>).map((entry) => entry.name ?? "").filter(Boolean).slice(0, 40)
      : [];
  return { files, text: chunks.join("\n"), repoFiles };
}

export async function auditCicdCapabilities(fetchImpl: typeof fetch = fetch) {
  const userId = currentUser()?.id ?? "anon";
  if (!getGithubTokenForUser()) {
    const ops = await getOpsSnapshot(fetchImpl);
    return {
      source: "sample" as const,
      repos: [],
      capabilities: detectCapabilities({ workflowFiles: [], workflowText: "", repoFiles: [], hasPipelineTelemetry: false }),
      dora: ops.dora,
    };
  }
  return cached(`cicd-capabilities:${userId}`, cacheTtlMs(), async () => {
    const snapshot = await fetchGithubSnapshot(fetchImpl);
    if (snapshot.source === "error") throw new Error(snapshot.warnings[0] ?? "GitHub capability audit failed.");
    const owner = getGithubLoginForUser() ?? snapshot.owner;
    const repos = await mapPool(snapshot.repos.slice(0, 8), 3, async (repo) => {
      const loaded = await loadRepoWorkflowText(owner, repo.name, fetchImpl);
      return {
        repo: repo.name,
        workflowFiles: loaded.files,
        capabilities: detectCapabilities({
          workflowFiles: loaded.files,
          workflowText: loaded.text,
          repoFiles: loaded.repoFiles,
          hasPipelineTelemetry: snapshot.ci.length > 0,
        }),
      };
    });
    const combinedText = repos.flatMap((repo) => repo.workflowFiles).join("\n");
    const ops = await getOpsSnapshot(fetchImpl);
    return {
      source: "live" as const,
      repos,
      capabilities: detectCapabilities({
        workflowFiles: repos.flatMap((repo) => repo.workflowFiles),
        workflowText: combinedText,
        repoFiles: [],
        hasPipelineTelemetry: true,
      }).map((row) => {
        const configured = repos.filter((repo) => repo.capabilities.find((item) => item.id === row.id)?.status === "configured").length;
        if (row.status === "observed" || row.status === "unknown") return row;
        const match = repos
          .map((repo) => repo.capabilities.find((item) => item.id === row.id))
          .find((item) => item?.status === (configured > 0 ? "configured" : "missing"));
        return {
          ...row,
          status: configured > 0 ? ("configured" as const) : ("missing" as const),
          evidence: `${configured}/${repos.length} inspected repos. ${match?.evidence ?? row.evidence}`,
        };
      }),
      dora: ops.source === "live" ? ops.dora : null,
    };
  });
}
