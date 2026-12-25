export type IntegrationHealth = {
  id: string;
  ok: boolean;
  status: "ok" | "degraded" | "disabled" | "error";
  detail: string;
  checkedAt: string;
};

export type IntegrationSnapshot<T = unknown> = {
  id: string;
  health: IntegrationHealth;
  data: T;
};

export type Integration<T = unknown> = {
  id: string;
  title: string;
  description: string;
  requiredEnv: string[];
  optionalEnv: string[];
  isConfigured: () => boolean;
  health: () => Promise<IntegrationHealth>;
  fetch: () => Promise<IntegrationSnapshot<T>>;
};

export type FutureIntegrationSlot = {
  id: "deployments" | "payments" | "support";
  title: string;
  description: string;
  status: "planned";
};
