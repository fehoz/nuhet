// nuhet: path audit
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const VERSION = "0.3.6";

export interface Finding { status: "ok" | "warn" | "fix" | "error"; path: string; note: string }
type J = null | boolean | number | string | J[] | Map<string, J>;

const MAX_DEPTH = 64;

function seg(path: string, key: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

/** Parse JSON text, collecting findings per path. Throws SyntaxError on invalid syntax. */
export function audit(text: string): { value: J; findings: Finding[]; leaves: number } {
  const findings: Finding[] = [];
  let i = 0, leaves = 0;
  const fail = (m: string): never => { throw new SyntaxError(`${m} at offset ${i}`); };
  const ws = () => { while (i < text.length && " \t\r\n".includes(text[i])) i++; };
  const str = (): string => {
    const start = i++;
    while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    if (i >= text.length) fail("unterminated string");
    i++;
    try { return JSON.parse(text.slice(start, i)); } catch { return fail("bad string"); }
  };
  const val = (path: string, depth: number): J => {
    ws();
    if (depth === MAX_DEPTH + 1) findings.push({ status: "warn", path, note: `nesting deeper than ${MAX_DEPTH} can exhaust a recursive parser's stack` });
    if (depth > 500) fail("nesting too deep");
    const c = text[i];
    if (c === "{") {
      i++; const m = new Map<string, J>(); ws();
      if (text[i] === "}") { i++; return m; }
      for (;;) {
        ws(); if (text[i] !== '"') fail("expected key");
        const k = str(); ws(); if (text[i++] !== ":") fail("expected ':'");
        const p = seg(path, k);
        if (k === "" || /[.[\]]/.test(k)) findings.push({ status: "warn", path: p, note: "key contains a dot, bracket or is empty, so its path is ambiguous" });
        if (m.has(k)) findings.push({ status: "fix", path: p, note: "duplicate object key; most parsers keep only the last one" });
        m.set(k, val(p, depth + 1)); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i++] === "}") return m;
        fail("expected ',' or '}'");
      }
    }
    if (c === "[") {
      i++; const a: J[] = []; ws();
      if (text[i] === "]") { i++; return a; }
      for (;;) {
        a.push(val(`${path}[${a.length}]`, depth + 1)); ws();
        if (text[i] === ",") { i++; continue; }
        if (text[i++] === "]") return a;
        fail("expected ',' or ']'");
      }
    }
    leaves++;
    if (c === '"') return str();
    const m = /^(-?Infinity|NaN|true|false|null|-?\d+(\.\d+)?([eE][+-]?\d+)?)/.exec(text.slice(i, i + 400));
    if (!m) return fail("unexpected token");
    i += m[0].length;
    if (m[0] === "true" || m[0] === "false") return m[0] === "true";
    if (m[0] === "null") return null;
    if (/Infinity|NaN/.test(m[0])) { findings.push({ status: "warn", path, note: "NaN and Infinity are not valid JSON even though JavaScript can print them" }); return null; }
    if (!/[.eE]/.test(m[0]) && !Number.isSafeInteger(Number(m[0]))) findings.push({ status: "warn", path, note: "integer above 2^53 loses precision as an IEEE-754 double" });
    return Number(m[0]);
  };
  const value = val("$", 1);
  ws();
  if (i < text.length) fail("trailing characters");
  return { value, findings, leaves };
}

export function canonical(v: J): unknown {
  if (v instanceof Map) return Object.fromEntries([...v.keys()].sort().map((k) => [k, canonical(v.get(k) as J)]));
  return Array.isArray(v) ? v.map(canonical) : v;
}

export function run(argv: string[]): number {
  let stdin = false, json = false, fix = false, file = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--stdin" || a === "-") stdin = true;
    else if (a === "--fix") fix = true;
    else if (a === "--report") { if (argv[i + 1] === "json") { json = true; i++; } }
    else if (a.startsWith("--")) { console.error(`nuhet: unknown flag ${a}`); return 2; }
    else file = a;
  }
  if (!stdin && !file) { console.error("usage: nuhet FILE"); return 2; }
  let text: string;
  try { text = readFileSync(stdin ? 0 : file, "utf8"); }
  catch { console.error(`nuhet: cannot read ${stdin ? "stdin" : file}`); return 2; }
  const out: Finding[] = [];
  if (text.charCodeAt(0) === 0xfeff) { text = text.slice(1); out.push({ status: "fix", path: "$", note: "a UTF-8 byte order mark before the first brace breaks many strict parsers" }); }
  let fixed = "";
  let leaves = 0;
  try {
    const r = audit(text);
    out.push(...r.findings); leaves = r.leaves;
    fixed = JSON.stringify(canonical(r.value), null, 2) + "\n";
  } catch (e) { out.push({ status: "error", path: "$", note: `invalid JSON: ${(e as Error).message}` }); }
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  if (!out.length) out.push({ status: "ok", path: "$", note: `${leaves} leaf paths, no problems` });
  for (const f of out) console.log(json ? JSON.stringify({ document: 1, ...f }) : `nuhet: document 1: ${f.status} - ${f.path}: ${f.note}`);
  if (fix && fixed) {
    if (stdin) process.stdout.write(fixed);
    else { writeFileSync(`${file}.fixed`, fixed); console.error(`nuhet: wrote ${file}.fixed`); }
  }
  return out.some((f) => f.status !== "ok") ? 1 : 0;
}

export function selfTest(): void {
  const eq = (a: unknown, b: unknown) => { if (a !== b) throw new Error(`${a} !== ${b}`); };
  eq(audit('{"a":[1,{"b":2}]}').leaves, 2);
  eq(audit('{"a":1,"a":2}').findings[0].path, "$.a");
  eq(audit('{"a.b":1}').findings[0].path, '$["a.b"]');
  eq(audit('{"n":9007199254740993}').findings.length, 1);
  eq(audit("[NaN]").findings[0].path, "$[0]");
  eq(JSON.stringify(canonical(audit('{"b":1,"a":2}').value)), '{"a":2,"b":1}');
  let threw = false;
  try { audit("{"); } catch { threw = true; }
  eq(threw, true);
  eq(run([]), 2);
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) { selfTest(); console.log("self-test ok"); process.exit(0); }
  process.exitCode = run(args);
}
