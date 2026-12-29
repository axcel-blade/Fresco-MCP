# Security

Tool inputs come from an AI model, which may have read untrusted content. The server therefore limits what any call can do.

- It runs a fixed list of operations (`src/fresco/adapter.ts`). No tool runs code or shell commands from the client.
- Every input is checked against a schema.
- Files can be read and written only inside `ALLOWED_PATHS`. Paths that leave it through `..`, links or network shares are refused.
- Existing files are replaced only with `overwrite: true`, and tools that lose work need `confirm: true`. The AI client sets both,
  so let it ask you before it runs such a tool.
- The Windows helper answers a fixed list of requests. It sends input only to Fresco: it checks that Fresco is in front and that no other
  window covers the point.
- Pictures show only Fresco's window. The folder contents its file dialogs show are not passed on.
- The helper starts with `-ExecutionPolicy Bypass`, for its own process only. The computer's policy does not change.
- The server uses stdio and opens no network port. Fresco itself saves documents to Adobe's cloud.
- Results from the mock are labelled as simulated.

To report a vulnerability, follow the [security policy](../SECURITY.md).
