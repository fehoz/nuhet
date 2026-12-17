# nuhet design notes

These design notes explain why nuhet keeps its path audit report sorted, small and free of runtime dependencies.

Scope: path audit for JSON documents, nothing else.

- Deterministic output: findings are sorted before printing.
- No network access and no dependencies.
- A UTF-8 byte order mark before the first brace breaks many strict parsers, so the parser treats that case explicitly.
