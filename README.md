# Fresco MCP

[![CI](https://github.com/axcel-blade/Fresco-MCP/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/axcel-blade/Fresco-MCP/actions/workflows/ci.yml)
[![CD](https://github.com/axcel-blade/Fresco-MCP/actions/workflows/cd.yml/badge.svg)](https://github.com/axcel-blade/Fresco-MCP/actions/workflows/cd.yml)
[![Latest release](https://img.shields.io/github/v/release/axcel-blade/Fresco-MCP?display_name=tag&logo=github)](https://github.com/axcel-blade/Fresco-MCP/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-c4f82a)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-20.12%2B-5FA04E?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/packaging-pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Fresco](https://img.shields.io/badge/Fresco-5.7%20on%20Windows-31A8FF)](https://www.adobe.com/products/fresco.html)
[![MCP](https://img.shields.io/badge/protocol-MCP-555)](docs/ARCHITECTURE.md)
[![Local only](https://img.shields.io/badge/bridge-window%20automation-555)](SECURITY.md)

An MCP server that lets AI assistants (Claude Desktop, Claude Code, Cursor, any MCP client) paint in **Adobe Fresco** on Windows:
create documents, choose brushes and colors, draw with pen pressure, work with layers, look at the canvas, and export.
This project is not affiliated with Adobe.

```
AI client ──stdio──> MCP server ──stdin/stdout──> Windows helper ──UI Automation + pen input──> Fresco
```

> **Fresco has no scripting interface.** The server works its window instead, like a person would. Fresco comes to the front, and you
> should not use the mouse or keyboard while a tool runs. Read [docs/LIMITATIONS.md](docs/LIMITATIONS.md) first.

## Install

Adobe Fresco has no macOS version, so this server runs only on Windows.

You need Windows 10 or 11, Adobe Fresco (signed in, in English), Node.js 20.12+ and pnpm. In PowerShell:

```powershell
irm https://axcel-blade.github.io/Fresco-MCP/install.ps1 | iex
```

The installer needs a published release. Then restart your AI client and ask: *"Check the Fresco status."*
To install from source, see [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Tools

| Area | Tools |
|---|---|
| Fresco | `fresco_status`, `launch_fresco`, `answer_dialog` |
| Documents | `create_document`, `list_recent_documents`, `open_recent_document`, `open_file`, `get_document`, `save_document`, `close_document`, `export_document` |
| Painting | `list_brushes`, `select_brush`, `set_brush_size`, `set_color`, `draw_strokes`, `draw_shape`, `fill_area`, `undo`, `redo` |
| Layers and images | `list_layers`, `add_layer`, `set_layer`, `layer_action`, `place_image` |
| Checking | `view_canvas` |

Every input is described in [docs/TOOLS.md](docs/TOOLS.md).

## Documentation

- **Start:** [Installation](docs/INSTALLATION.md), [Clients](docs/CLIENTS.md), [Configuration](docs/CONFIGURATION.md), [Examples](docs/EXAMPLES.md), [Troubleshooting](docs/TROUBLESHOOTING.md)
- **Reference:** [Tools](docs/TOOLS.md), [Supported features](docs/SUPPORTED_FEATURES.md), [Limitations](docs/LIMITATIONS.md)
- **Project:** [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [Development](docs/DEVELOPMENT.md), [Testing](docs/TESTING.md), [Test report](docs/TEST_REPORT.md)
- **Community:** [Contributing](CONTRIBUTING.md), [Support](SUPPORT.md), [Report a vulnerability](SECURITY.md)

## License

[MIT](LICENSE)
