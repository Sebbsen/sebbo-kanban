export interface KanConfig {
  baseUrl: string;
  apiToken: string;
}

export interface KanClient {
  request<T>(
    method: string,
    path: string,
    body?: unknown,
    fileHeaders?: Record<string, string>,
  ): Promise<T>;
}

export function configFromEnv(): KanConfig {
  const baseUrl = process.env["KAN_BASE_URL"];
  const apiToken = process.env["KAN_API_TOKEN"];

  if (!baseUrl) {
    throw new Error("KAN_BASE_URL environment variable is required");
  }
  if (!apiToken) {
    throw new Error("KAN_API_TOKEN environment variable is required");
  }

  return {
    baseUrl: baseUrl.replace(/\/$/, ""),
    apiToken,
  };
}

export class KanApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly body: unknown,
  ) {
    super(`Kan API error ${status} ${statusText}: ${JSON.stringify(body)}`);
    this.name = "KanApiError";
  }
}

export function createKanClient(config: KanConfig): KanClient {
  return {
    async request<T>(
      method: string,
      path: string,
      body?: unknown,
      fileHeaders?: Record<string, string>,
    ): Promise<T> {
      const url = `${config.baseUrl}/api/v1${path}`;
      const binary = body instanceof Blob || body instanceof FormData;

      const res = await fetch(url, {
        method,
        headers: {
          ...(binary ? fileHeaders : { "Content-Type": "application/json" }),
          Authorization: `Bearer ${config.apiToken}`,
        },
        body: binary ? body : JSON.stringify(body),
        redirect: binary ? "error" : "follow",
      });

      // Tools reply with the body, so give no-content responses one.
      if (res.status === 204) return { success: true } as T;

      let data: unknown;
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        data = await res.json();
      } else {
        data = await res.text();
      }

      if (!res.ok) {
        throw new KanApiError(res.status, res.statusText, data);
      }

      return data as T;
    },
  };
}
