# Configuration

## Settings

All are optional. Set them in your MCP client's `env` block, or in a `.env` file in the project folder (see `.env.example`).
The client's values win.

| Variable | Default | Purpose |
|---|---|---|
| `FRESCO_ADAPTER` | `auto` | `auto` uses the real Fresco. `mock` simulates it, for testing. |
| `FRESCO_TIMEOUT_MS` | `120000` | How long to wait for Fresco to answer a call |
| `ALLOWED_PATHS` | `~/Documents/FrescoMCP` | Folders the server may read and write, separated by `;` |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `LOG_DIR` | `logs` | Log folder, relative to the project folder |

To add the server to a client, see [CLIENTS.md](CLIENTS.md).

## Installer options

| Option | Environment variable | Effect |
|---|---|---|
| `-Version 1.0.0` | `FRESCO_MCP_VERSION` | Install that version |
| `-InstallDir D:\Tools\FrescoMCP` | `FRESCO_MCP_DIR` | Install folder |
| `-Archive file.zip` | | Install from a local release ZIP |
| `-NoClients` | `FRESCO_MCP_CONFIGURE_CLIENTS=0` | Leave MCP client configs alone |
| `-Uninstall` | `FRESCO_MCP_UNINSTALL=1` | Remove Fresco MCP ([details](INSTALLATION.md#uninstall)) |

The install folder's contents are replaced on every run, except `.env`, `output` and `logs`. Use a folder of its own.
