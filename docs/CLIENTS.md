# Connecting MCP clients

Every client starts the same local server over stdio. Use full paths, and restart the client after changing its config.
Ready-made files are in [`examples/`](https://github.com/axcel-blade/Fresco-MCP/tree/main/examples).

## Claude Desktop

Add this to `%APPDATA%\Claude\claude_desktop_config.json`.
`env` is optional ([CONFIGURATION.md](CONFIGURATION.md)):

```json
{
  "mcpServers": {
    "fresco": {
      "command": "node",
      "args": ["C:/path/to/Fresco-MCP/dist/index.js"],
      "env": {
        "ALLOWED_PATHS": "C:/Users/you/Documents/FrescoMCP"
      }
    }
  }
}
```

## Claude Code

```powershell
claude mcp add --scope user fresco -- node C:/path/to/Fresco-MCP/dist/index.js
```

## Cursor

Use the same JSON as Claude Desktop, in `~/.cursor/mcp.json`.

## VS Code

VS Code uses the key `servers` instead of `mcpServers`, with `"type": "stdio"` in the entry.

## Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.fresco]
command = "node"
args = ["C:/path/to/Fresco-MCP/dist/index.js"]
```

## Clients the installer configures

The one-line installer adds the server to every client they find: Claude Desktop, Claude Code, Cursor, Windsurf, VS Code and
VS Code Insiders, Cline, Roo Code, Gemini CLI and Codex. Other servers and settings are kept, and each changed file is first
backed up with the ending `.fresco-mcp.bak`.
