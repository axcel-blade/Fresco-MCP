# Testing

`pnpm test` runs everything that does not need Fresco:

| Folder | What it covers |
|---|---|
| `tests/unit/` | Settings, the queue, canvas position, pen input, the installer, and the adapter against a simulated Fresco window |
| `tests/integration/` | Tools, resources and prompts, from an MCP client to the mock |
| `tests/security/` | The folder allowlist |

## In Fresco

The mock cannot show how Fresco behaves, so test every new or changed tool in the real application too.

```powershell
pnpm build
pnpm test:e2e
```

Fresco must be closed or on its home screen. The test takes about two minutes and works only in documents it creates. Do not use the mouse
or keyboard meanwhile. Look at the pictures and exports it leaves in its output folder, then delete the test documents in Fresco. Write the results in [TEST_REPORT.md](TEST_REPORT.md).
