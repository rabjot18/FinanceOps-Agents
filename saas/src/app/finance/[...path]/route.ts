import { currentUser } from "@/lib/auth";

// FinanceOps' door to FinanceOps (the money agents, a separate Python service). Only signed-in FinanceOps users get through.
//   /finance/app/...  → FinanceOps' "inside FinanceOps" screens (FINANCEOPS_URL/embed/...)
//   /finance/api/...  → FinanceOps' API, with the owner token added here so it never reaches the browser
export const dynamic = "force-dynamic";

const base = () => (process.env.FINANCEOPS_URL || "http://127.0.0.1:8000").replace(/\/$/, "");

async function forward(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (!(await currentUser())) return new Response("Sign in to FinanceOps first.", { status: 401 });
  const [kind, ...rest] = (await params).path;
  const search = new URL(req.url).search;
  let target: string;
  const headers: Record<string, string> = {};
  if (kind === "api") {
    const token = process.env.FINANCEOPS_OWNER_TOKEN;
    if (!token) return Response.json({ detail: "Money isn't connected yet (no owner token in the app's settings)." }, { status: 503 });
    target = `${base()}/${rest.map(encodeURIComponent).join("/")}${search}`;
    headers.Authorization = `Bearer ${token}`;
    headers.Accept = req.headers.get("accept") ?? "application/json";
    const ct = req.headers.get("content-type");
    if (ct) headers["Content-Type"] = ct;
  } else if (kind === "app") {
    target = `${base()}/embed/${rest.map(encodeURIComponent).join("/")}${search}`;
  } else {
    return new Response("Not found", { status: 404 });
  }
  let res: Response;
  try {
    res = await fetch(target, {
      method: req.method,
      headers,
      body: req.method === "GET" || req.method === "HEAD" ? undefined : await req.text(),
      cache: "no-store",
      signal: AbortSignal.timeout(kind === "api" ? 310_000 : 20_000), // investigations can run up to 5 minutes
    });
  } catch {
    if (kind === "api") return Response.json({ detail: "Could not reach FinanceOps. Is it running?" }, { status: 503 });
    return new Response(
      `<!doctype html><meta charset="utf-8"><body style="font:15px system-ui;padding:40px;color:#3a4456"><h2 style="margin:0 0 8px">Money is offline</h2><p>FinanceOps couldn't reach FinanceOps. Start it with <code>financeops_starter/start.sh</code>, then reload.</p>`,
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
  const out = new Headers();
  for (const h of ["content-type", "cache-control", "etag", "last-modified"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers: out });
}

export const GET = forward;
export const POST = forward;
