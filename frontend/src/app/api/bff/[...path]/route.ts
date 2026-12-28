import type { NextRequest } from "next/server";
import {
  allowedOrigin,
  backend,
  browserEmpty,
  browserJson,
  currentWebUser,
  failure,
  upstreamJson,
  webCookies,
} from "@/lib/server/web-session";

const uuid = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const blogPost = `blog-posts/${uuid}`;
const station = `stations/${uuid}`;
const knownRoutes: Record<string, RegExp> = {
  GET: new RegExp(
    `^(?:dashboard/(?:admin|operator)|brands|connector-types|operators(?:/me|/${uuid}/allowed-brands)?|stations|${station}(?:/(?:reviews|reports))?|reviews/${uuid}|station-reports/${uuid}|vehicles-infor(?:/${uuid})?|blog-posts|${blogPost}|admin/(?:membership/config|payments))$`,
    "i",
  ),
  POST: new RegExp(
    `^(?:brands|connector-types|admin/operators|stations|${station}/(?:images|connectors|reviews|reports)|vehicles-infor|blog-posts|${blogPost}/(?:submit|approve|reject))$`,
    "i",
  ),
  PUT: new RegExp(
    `^(?:(?:brands|connector-types|operators|stations|connectors|reviews|vehicles-infor)/${uuid}|operators/${uuid}/(?:allowed-brands|logo)|${blogPost})$`,
    "i",
  ),
  PATCH: /^admin\/membership\/config$/,
  DELETE: new RegExp(
    `^(?:operators/${uuid}/logo|(?:brands|stations|connectors|reviews|vehicles-infor)/${uuid}|${station}/images/${uuid}|${blogPost})$`,
    "i",
  ),
};

async function proxy(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const method = request.method;
  if (method !== "GET" && !allowedOrigin(request))
    return failure(403, "error.invalid-origin");
  const path = (await params).path.join("/");
  const adminOnlyRoute = /^(?:admin\/(?:membership\/config|payments)|dashboard\/admin)$/i.test(path);
  const operatorOnlyRoute = /^dashboard\/operator$/i.test(path);
  if (!knownRoutes[method]?.test(path)) return failure(404, "error.not-found");

  const { access } = await webCookies();
  if (!access) return failure(401, "error.invalid-session");
  try {
    const identity = await currentWebUser(access);
    if (!identity.user) {
      return identity.status === 401 || identity.status === 403
        ? failure(identity.status, "error.invalid-session")
        : failure(502, "error.auth-unavailable");
    }
    if (adminOnlyRoute && identity.user.role !== "admin")
      return failure(403, "error.forbidden");
    if (operatorOnlyRoute && identity.user.role !== "operator")
      return failure(403, "error.forbidden");
    const init: RequestInit = {
      method,
      headers: { Authorization: `Bearer ${access}` },
    };
    const logoUpload = method === "PUT" && new RegExp("^operators/" + uuid + "/logo$", "i").test(path)
      && request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data");
    if (logoUpload) {
      if (Number(request.headers.get("content-length") ?? 0) > 6 * 1024 * 1024)
        return failure(413, "error.invalid-request");
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File) || file.size > 5 * 1024 * 1024)
        return failure(400, "error.invalid-request");
      init.body = form;
    } else if (method === "POST" || method === "PUT" || method === "PATCH") {
      if (
        !request.headers
          .get("content-type")
          ?.split(";")[0]
          .trim()
          .match(/^application\/json$/i)
      ) {
        return failure(415, "error.invalid-request");
      }
      init.headers = { ...init.headers, "Content-Type": "application/json" };
      init.body = await request.text();
    }
    const upstream = await backend("/" + path + request.nextUrl.search, init);
    if (upstream.status >= 300 && upstream.status < 400)
      return failure(502, "error.auth-unavailable");
    if (upstream.status === 204 || upstream.status === 205)
      return browserEmpty(upstream.status);
    const body = await upstreamJson(upstream);
    return body === undefined
      ? browserEmpty(upstream.status)
      : browserJson(body, upstream.status);
  } catch {
    return failure(503, "error.auth-unavailable");
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE, proxy as PATCH };
