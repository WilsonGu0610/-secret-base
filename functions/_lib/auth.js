export function checkPassword(request, env) {
  const sitePassword = env.SITE_PASSWORD || "";
  if (!sitePassword) return true;
  const provided = request.headers.get("x-site-password");
  return provided === sitePassword;
}

export function unauthorized() {
  return new Response(JSON.stringify({ error: "密码错误或未提供访问密码" }), {
    status: 401,
    headers: { "Content-Type": "application/json" },
  });
}
