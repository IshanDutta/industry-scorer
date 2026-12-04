// The MCP bridge: a data server that forgets our session mid-run is reconnected, not treated as the tool saying no.
// Usage: node test/mcp_test.mjs
import { McpBridge } from "../lib/mcp.mjs";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const ok = (c, m) => { console.log(`${c ? "PASS" : "FAIL"} ${m}`); if (!c) process.exitCode = 1; };
const lost = () => new StreamableHTTPError(404, 'Error POSTing to endpoint: {\n "jsonrpc": "2.0",\n "error": {\n  "code": -32001,\n  "message": "Session not found"\n },\n "id": 1934\n}');
const good = { callTool: async () => ({ content: [{ type: "text", text: "[1,2,3]" }] }) };
// 1. A forgotten session: reconnect and the call succeeds.
{ const b = new McpBridge({ FMP: { url: "http://x" } }, { log: () => {} }); let n = 0;
  b.clients.set("FMP", { callTool: async () => { throw lost(); } }); b.connect = async () => { n++; b.clients.set("FMP", good); };
  const r = await b.callTool("FMP", "marketPerformance", {}); ok(n === 1 && Array.isArray(r.payload) && r.payload.length === 3, `a forgotten session reconnects once and the data comes back (${n} reconnect)`); }
// 2. A real refusal (bad arguments, JSON-RPC -32602) is still the tool's answer, not retried.
{ const b = new McpBridge({ FMP: { url: "http://x" } }, { log: () => {} }); let n = 0;
  b.clients.set("FMP", { callTool: async () => { const e = new Error("MCP error -32602: Invalid arguments"); e.code = -32602; throw e; } }); b.connect = async () => { n++; };
  const e = await b.callTool("FMP", "x", {}).catch((x) => x); ok(e?.code === "tool_error" && n === 0, "a bad-arguments refusal is reported without reconnecting"); }
// 3. A server that keeps failing ends as server_unavailable, after reconnect tries.
{ const b = new McpBridge({ FMP: { url: "http://x" } }, { log: () => {} }); let n = 0;
  b.clients.set("FMP", { callTool: async () => { throw lost(); } }); b.connect = async () => { n++; };
  const e = await b.callTool("FMP", "x", {}).catch((x) => x); ok(e?.code === "server_unavailable" && n === 2, `a server that stays broken gives up after ${n} reconnects`); }
