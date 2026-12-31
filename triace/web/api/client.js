// Every request to the server goes through here.
// onReply sees the response headers.
export async function request(method, path, body, onReply) {
  let res;
  try {
    res = await fetch("/api/triace" + path, {
      method,
      ...(body !== undefined && {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw Error("No connection. Check your internet and try again.");
  }
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.includes("json")) {
    // The host answers with a web page when the API itself is missing or crashed.
    const text = type.includes("html") ? "" : await res.text();
    throw Object.assign(
      Error(text.slice(0, 300) || "The score server did not answer (" + res.status + ")."),
      { status: res.status },
    );
  }
  onReply?.(res);
  return res.json();
}
