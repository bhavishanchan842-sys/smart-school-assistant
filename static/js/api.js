const API = {
  async request(url, options = {}) {
    const opts = {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    };
    const res = await fetch(url, opts);
    const contentType = res.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await res.json()
      : await res.text();
    if (!res.ok) {
      const msg = (payload && payload.error) || `Request failed (${res.status})`;
      const err = new Error(msg);
      err.status = res.status;
      err.payload = payload;
      throw err;
    }
    return payload;
  },

  get(url) {
    return this.request(url, { method: "GET" });
  },

  post(url, body = {}) {
    return this.request(url, { method: "POST", body: JSON.stringify(body) });
  },
};
