export class NextRequest {
  url: string;
  method: string;
  headers!: { get: (name: string) => string | null };
  body: string | undefined;

  constructor(input: RequestInfo | URL, init?: RequestInit) {
    this.url = input instanceof URL ? input.href : String(input);
    this.method = (init && init.method) || 'GET';
    this.headers = { get: () => null };
    this.body = init && typeof init.body === 'string' ? init.body : undefined;
  }

  async json(): Promise<unknown> {
    if (this.body === undefined) return {};
    try { return JSON.parse(this.body); } catch { return {}; }
  }

  async text(): Promise<string> {
    return '';
  }
}

export const NextResponse = {
  json(body: unknown, init?: { status?: number }): NextResponseInstance {
    const status = (init && init.status) || 200;
    return {
      get status() { return status; },
      headers: { get: () => null },
      async json() {
        if (typeof body === 'string') {
          try { return JSON.parse(body); } catch { return {}; }
        }
        return body;
      },
      async text() {
        if (typeof body === 'string') return body;
        return JSON.stringify(body);
      },
    };
  },
};

export interface NextResponseInstance {
  status: number;
  headers: { get: (name: string) => string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export const next = {};
