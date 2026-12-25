export type TemplateOptions = {
  runtime?: "node" | "python" | "go" | "docker";
  cache?: boolean;
  matrixOs?: string[];
  matrixRuntime?: string[];
};

const RUNTIMES = new Set(["node", "python", "go", "docker"]);

export const STARTER_TEMPLATES: Array<{ slug: string; name: string; summary: string }> = [
  { slug: "smart-caching", name: "Smart Caching", summary: "Dependency and Docker layer caches for Node, Python, Go, or Buildx." },
  { slug: "parallel-matrix", name: "Parallel & Matrix", summary: "OS and runtime matrix with parallel jobs." },
  { slug: "shift-left-security", name: "Shift-Left Security", summary: "SAST, dependency, and container scanning on pull requests." },
  { slug: "sbom-slsa", name: "SBOM + SLSA Provenance", summary: "CycloneDX SBOM and build provenance attestation." },
  { slug: "oidc-deploy", name: "OIDC Deploy", summary: "Short-lived cloud credentials with id-token: write." },
  { slug: "progressive-delivery", name: "Progressive Delivery", summary: "Canary stages and verification before full rollout." },
  { slug: "gitops-sync", name: "GitOps Sync", summary: "Declarative sync hook for Argo CD or Flux." },
];

function runtimeSetup(runtime: TemplateOptions["runtime"], cache: boolean): string {
  if (runtime === "python") {
    return `      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"${cache ? "\n          cache: pip" : ""}`;
  }
  if (runtime === "go") {
    return `      - uses: actions/setup-go@v5
        with:
          go-version: "1.23"${cache ? "\n          cache: true" : ""}`;
  }
  if (runtime === "docker") {
    return `      - uses: docker/setup-buildx-action@v3
      - uses: docker/build-push-action@v6
        with:
          context: .
          push: false${cache ? "\n          cache-from: type=gha\n          cache-to: type=gha,mode=max" : ""}`;
  }
  return `      - uses: actions/setup-node@v4
        with:
          node-version: "22"${cache ? "\n          cache: npm" : ""}`;
}

export function renderTemplate(slug: string, options: TemplateOptions = {}): string {
  const runtime = RUNTIMES.has(options.runtime ?? "") ? options.runtime! : "node";
  const cache = options.cache !== false;
  const os = (options.matrixOs?.length ? options.matrixOs : ["ubuntu-latest"]).filter((item) => /^[a-z0-9.-]+$/.test(item)).slice(0, 4);
  const versions = (options.matrixRuntime?.length ? options.matrixRuntime : ["22"]).filter((item) => /^[A-Za-z0-9._-]+$/.test(item)).slice(0, 6);
  const matrix = slug === "parallel-matrix" || (options.matrixOs?.length ?? 0) > 1 || (options.matrixRuntime?.length ?? 0) > 1;

  if (slug === "shift-left-security") {
    return `name: shift-left-security
on:
  pull_request:
permissions:
  contents: read
  security-events: write
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm audit --audit-level=low
      - run: trivy fs --severity HIGH,CRITICAL --exit-code 1 .
`;
  }
  if (slug === "sbom-slsa") {
    return `name: sbom-slsa
on:
  push:
    branches: [main]
permissions:
  contents: read
  id-token: write
  attestations: write
jobs:
  provenance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: trivy fs --format cyclonedx --output sbom.cdx.json .
      - uses: actions/attest-build-provenance@v4.2.2
        with:
          subject-path: sbom.cdx.json
`;
  }
  if (slug === "oidc-deploy") {
    return `name: oidc-deploy
on:
  workflow_dispatch:
permissions:
  contents: read
  id-token: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: echo "Exchange the GitHub OIDC token with the cloud trust policy. Do not store static cloud keys."
`;
  }
  if (slug === "progressive-delivery") {
    return renderRolloutYaml({ strategy: "canary", stages: "10,50,100", maxErrorRate: 1, maxP95Ms: 500, healthUrl: "https://example.com/health" });
  }
  if (slug === "gitops-sync") {
    return renderGitopsManifest({ tool: "ArgoCD", repo: "owner/app", branch: "main", manifestPath: "deploy", cluster: "prod", namespace: "apps" });
  }

  return `name: ${slug}
on:
  pull_request:
  push:
    branches: [main]
jobs:
  build:
    runs-on: \${{ matrix.os }}
${matrix ? `    strategy:
      matrix:
        os: [${os.join(", ")}]
        runtime: [${versions.map((item) => `"${item}"`).join(", ")}]` : "    # single job"}
    steps:
      - uses: actions/checkout@v4
${runtimeSetup(runtime, cache)}
      - run: echo "Build ${runtime}"
`;
}

export function renderRolloutYaml(input: {
  strategy: string;
  stages: string;
  maxErrorRate: number;
  maxP95Ms: number;
  healthUrl: string;
}): string {
  const strategy = input.strategy === "blue-green" ? "blue-green" : "canary";
  const stages = input.stages
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item) && item > 0 && item <= 100);
  const steps = (stages.length ? stages : [10, 50, 100]).map((weight) => `      - setWeight: ${weight}`).join("\n");
  if (strategy === "blue-green") {
    return `apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: app
spec:
  strategy:
    blueGreen:
      activeService: app-active
      previewService: app-preview
  # verification: error rate <= ${input.maxErrorRate}% , p95 <= ${input.maxP95Ms}ms, health ${input.healthUrl}
`;
  }
  return `apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: app
spec:
  strategy:
    canary:
      steps:
${steps}
  # verification: error rate <= ${input.maxErrorRate}% , p95 <= ${input.maxP95Ms}ms, health ${input.healthUrl}
`;
}

export function renderGitopsManifest(input: {
  tool: string;
  repo: string;
  branch: string;
  manifestPath: string;
  cluster: string;
  namespace: string;
}): string {
  if (input.tool === "Flux") {
    return `apiVersion: kustomize.toolkit.fluxcd.io/v1
kind: Kustomization
metadata:
  name: ${input.namespace}-sync
  namespace: flux-system
spec:
  interval: 5m
  path: ./${input.manifestPath}
  prune: true
  sourceRef:
    kind: GitRepository
    name: ${input.repo.replace("/", "-")}
`;
  }
  return `apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: ${input.namespace}
spec:
  destination:
    namespace: ${input.namespace}
    name: ${input.cluster}
  source:
    repoURL: https://github.com/${input.repo}
    targetRevision: ${input.branch}
    path: ${input.manifestPath}
  project: default
`;
}

export function renderOidc(provider: "aws" | "gcp" | "azure", repo: string): { workflow: string; trust: string } {
  const workflow = renderTemplate("oidc-deploy");
  if (provider === "gcp") {
    return {
      workflow,
      trust: `gcloud iam workload-identity-pools providers create-oidc overwatch --issuer-uri="https://token.actions.githubusercontent.com" --attribute-condition="assertion.repository=='${repo}'"`,
    };
  }
  if (provider === "azure") {
    return {
      workflow,
      trust: `az identity federated-credential create --name overwatch --issuer https://token.actions.githubusercontent.com --subject repo:${repo}:ref:refs/heads/main --audiences api://AzureADTokenExchange`,
    };
  }
  return {
    workflow,
    trust: `{
  "Effect": "Allow",
  "Principal": { "Federated": "arn:aws:iam::ACCOUNT:oidc-provider/token.actions.githubusercontent.com" },
  "Action": "sts:AssumeRoleWithWebIdentity",
  "Condition": { "StringEquals": { "token.actions.githubusercontent.com:sub": "repo:${repo}:ref:refs/heads/main" } }
}`,
  };
}

export function renderDebugWorkflow(actors: string[]): string {
  const allow = actors.filter((item) => /^[A-Za-z0-9-]{1,39}$/.test(item)).slice(0, 8);
  return `name: ephemeral-debug
on:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  debug:
    if: contains(fromJSON('${JSON.stringify(allow)}'), github.actor)
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: mxschmitt/action-tmate@v3
        timeout-minutes: 15
`;
}

export function replayCommand(repo: string, workflow: string, job: string): string {
  const safeRepo = /^[\w.-]+\/[\w.-]+$/.test(repo) ? repo : "owner/repo";
  const safeWorkflow = /^[\w.-]+\.ya?ml$/.test(workflow) ? workflow : "ci.yml";
  const safeJob = /^[\w.-]+$/.test(job) ? job : "test";
  return `act -W .github/workflows/${safeWorkflow} -j ${safeJob} # local replay for ${safeRepo}`;
}
