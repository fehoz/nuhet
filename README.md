# nuhet

nuhet checks JSON documents for path audit problems and prints a short, stable report you can diff in CI.

nuhet: compact json utility for path audit (typescript)


## Documentation

- [Usage guide](./USAGE.md): commands, flags and exit codes
- [Design notes](./DESIGN.md): scope and the decisions behind the output format
- [FAQ](./FAQ.md): common questions about path audit
- [Changelog](./CHANGELOG.md): what changed in each release
- [Examples](./EXAMPLES.md): sample inputs and the reports they produce
- [Releases](https://github.com/fehoz/nuhet/releases) and [wiki](https://github.com/fehoz/nuhet/wiki)

## Usage

```sh
npx nuhet input.json
```

Or from code:

```ts
import { run } from "./index";

const status = run(["--report", "data.json"]);
console.log(status);
```

Exit status is 0 when every document passes, 1 when something needs attention, 2 on bad input.

## Why

The tool exists because deeply nested arrays can exhaust a recursive parser's stack. A related trap is that key order is not significant, so canonical output needs an explicit sort.

## Install

```sh
npm install github:fehoz/nuhet
```

No runtime dependencies. Tested with Node 20+.

## Edge cases it handles

- NaN and Infinity are not valid JSON even though JavaScript can print them.
- Duplicate object keys are legal per RFC 8259 but most parsers keep only the last one.
- Integers above 2^53 lose precision when parsed as IEEE-754 doubles.

## Options

| Flag | What it does |
|---|---|
| `--stdin` | read from standard input instead of a file |
| `--report json` | print findings as one JSON object per line |
| `--fix` | write a corrected copy next to the input |

## Limitations

It does not try to repair every malformed document; it reports what it cannot handle.

## FAQ

**Is the output stable?**
Yes. Findings are sorted, so two runs over the same input produce identical output.

**Can it run in CI?**
Yes. The exit codes are the contract; `--report json` gives machine-readable details.

**Does it change my JSON documents?**
Only with `--fix`, and then it writes a new file; the input is never modified in place.

**Why not use a bigger library?**
Use one if you already depend on it. This is for scripts and CI jobs where a single file is easier to audit.


## Contributing

Issues with a minimal failing input are the most useful kind of report.

## Background

Deeply nested arrays can exhaust a recursive parser's stack. Key order is not significant, so canonical output needs an explicit sort. NaN and Infinity are not valid JSON even though JavaScript can print them. Duplicate object keys are legal per RFC 8259 but most parsers keep only the last one. Integers above 2^53 lose precision when parsed as IEEE-754 doubles. A UTF-8 byte order mark before the first brace breaks many strict parsers.

## Example report

```
nuhet: document 1: ok - deeply nested arrays can exhaust a recursive parser's stack
nuhet: document 2: ok - key order is not significant, so canonical output needs an e
nuhet: document 3: warn - NaN and Infinity are not valid JSON even though JavaScript c
nuhet: document 4: fix - duplicate object keys are legal per RFC 8259 but most parser
nuhet: document 5: fix - integers above 2^53 lose precision when parsed as IEEE-754 d
nuhet: document 6: ok - a UTF-8 byte order mark before the first brace breaks many s
nuhet: document 7: ok - deeply nested arrays can exhaust a recursive parser's stack
nuhet: document 8: fix - key order is not significant, so canonical output needs an e
```

## Testing

The test suite feeds each edge case above through the index.ts entry point and compares the report byte for byte with a stored expectation. Add a fixture and an expected report for every bug you fix.

## Design choices

The parser never guesses silently; it reports ambiguity. Defaults are strict; flags relax them. Findings are sorted so output is stable.

## Changelog

- 0.1.0: first release.
