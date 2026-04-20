const DIST_DIR = new URL("./dist/", import.meta.url);
const PORT = parsePort(Deno.env.get("PORT") ?? "8080");

const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

function parsePort(raw: string): number {
  const port = Number.parseInt(raw, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be an integer between 1 and 65535, got '${raw}'`);
  }
  return port;
}

function contentTypeFor(pathname: string): string {
  for (const [suffix, contentType] of Object.entries(CONTENT_TYPES)) {
    if (pathname.endsWith(suffix)) {
      return contentType;
    }
  }
  return "application/octet-stream";
}

function resolveRequestPath(pathname: string): URL | null {
  const trimmed = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const candidate = new URL(trimmed, DIST_DIR);
  return candidate.pathname.startsWith(DIST_DIR.pathname) ? candidate : null;
}

Deno.serve({ hostname: "0.0.0.0", port: PORT }, async (request) => {
  const url = new URL(request.url);
  const fileUrl = resolveRequestPath(url.pathname);
  if (!fileUrl) {
    return new Response("forbidden", { status: 403 });
  }

  try {
    const file = await Deno.readFile(fileUrl);
    return new Response(file, {
      status: 200,
      headers: {
        "content-type": contentTypeFor(fileUrl.pathname),
        "cache-control": fileUrl.pathname.endsWith("/protocol.json") ? "no-store" : "public, max-age=60",
      },
    });
  } catch (error) {
    if (error instanceof Deno.errors.NotFound && url.pathname !== "/" && url.pathname !== "/index.html") {
      return new Response("not found", { status: 404 });
    }

    if (error instanceof Deno.errors.NotFound) {
      const fallback = await Deno.readFile(new URL("index.html", DIST_DIR));
      return new Response(fallback, {
        status: 200,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    }

    return new Response(`internal server error: ${error instanceof Error ? error.message : String(error)}`, {
      status: 500,
    });
  }
});
