// Test helper (#354): an in-memory stand-in for Firebase Storage's
// resumable upload protocol, served through a fake XMLHttpRequest, so the
// transport can be tested against interruptions, expiries and refusals.
// Like the real service it commits only whole 256 KB units of an
// interrupted chunk and answers "query" with what it really has.
export function createFakeStorage({ unit = 256 * 1024 } = {}) {
  const server = {
    sessions: new Map(),
    log: [],
    plan: [], // queued faults: { on: "start"|"query"|"upload", kind: "network"|"status", status, partial }
    tokenSeen: [],
    nextId: 1,
  };

  function takeFault(on) {
    const i = server.plan.findIndex((f) => f.on === on);
    return i >= 0 ? server.plan.splice(i, 1)[0] : null;
  }

  class FakeXHR {
    constructor() {
      this.headers = {};
      this.respHeaders = {};
      this.upload = {};
      this.status = 0;
      this.responseText = "";
    }
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(k, v) {
      this.headers[k] = v;
    }
    getResponseHeader(k) {
      return this.respHeaders[k] ?? null;
    }
    abort() {
      this.aborted = true;
      if (!this.done) {
        this.done = true;
        this.onabort?.();
      }
    }
    respond(status, headers = {}, text = "") {
      if (this.done) return;
      this.done = true;
      this.status = status;
      this.respHeaders = headers;
      this.responseText = text;
      this.onload?.();
    }
    fail() {
      if (this.done) return;
      this.done = true;
      this.onerror?.();
    }
    send(body) {
      setTimeout(() => this.handle(body), 0);
    }
    async handle(body) {
      if (this.aborted) return;
      const cmd = this.headers["X-Goog-Upload-Command"];
      server.log.push({ cmd, url: this.url, offset: this.headers["X-Goog-Upload-Offset"] });
      server.tokenSeen.push(this.headers.Authorization);
      if (cmd === "start") {
        const f = takeFault("start");
        if (f?.kind === "network") return this.fail();
        if (f?.kind === "status") return this.respond(f.status, f.headers || {}, f.text || "");
        const meta = JSON.parse(body);
        const id = server.nextId++;
        const uploadUrl = `https://upload.example/session/${id}`;
        server.sessions.set(uploadUrl, { meta, size: Number(this.headers["X-Goog-Upload-Header-Content-Length"]), bytes: [], received: 0, final: false, startHeaders: { ...this.headers } });
        return this.respond(200, { "X-Goog-Upload-URL": uploadUrl, "X-Goog-Upload-Status": "active" });
      }
      const s = server.sessions.get(this.url);
      if (!s) return this.respond(404, {}, "not found");
      if (cmd === "query") {
        const f = takeFault("query");
        if (f?.kind === "network") return this.fail();
        if (f?.kind === "status") return this.respond(f.status);
        return this.respond(200, { "X-Goog-Upload-Status": s.final ? "final" : "active", "X-Goog-Upload-Size-Received": String(s.received) });
      }
      if (cmd === "cancel") {
        server.sessions.delete(this.url);
        return this.respond(200, { "X-Goog-Upload-Status": "cancelled" });
      }
      // upload / upload, finalize / finalize
      const offset = Number(this.headers["X-Goog-Upload-Offset"]);
      if (offset !== s.received) return this.respond(400, {}, "offset mismatch");
      const data = body ? new Uint8Array(await body.arrayBuffer()) : new Uint8Array(0);
      const f = takeFault("upload");
      if (f?.kind === "network") {
        // The connection dropped part-way: the server keeps whole units.
        const keep = Math.floor((data.length * (f.partial ?? 0.5)) / unit) * unit;
        if (keep > 0) {
          s.bytes.push(data.slice(0, keep));
          s.received += keep;
        }
        this.upload.onprogress?.({ loaded: Math.floor(data.length * (f.partial ?? 0.5)) });
        return this.fail();
      }
      if (f?.kind === "status") return this.respond(f.status, {}, f.text || "");
      this.upload.onprogress?.({ loaded: data.length });
      s.bytes.push(data);
      s.received += data.length;
      if (cmd.includes("finalize")) {
        s.final = true;
        return this.respond(200, { "X-Goog-Upload-Status": "final" }, JSON.stringify({ name: s.meta.name, bucket: "bkt", downloadTokens: "tok-1,tok-2", contentType: s.meta.contentType }));
      }
      return this.respond(200, { "X-Goog-Upload-Status": "active" });
    }
  }

  function assembled(uploadUrl) {
    const s = server.sessions.get(uploadUrl);
    const out = new Uint8Array(s.received);
    let o = 0;
    for (const b of s.bytes) {
      out.set(b, o);
      o += b.length;
    }
    return out;
  }

  return { server, FakeXHR, assembled };
}
