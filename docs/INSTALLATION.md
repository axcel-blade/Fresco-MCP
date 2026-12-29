# Installation

## Requirements

| Component | Version |
|---|---|
| Adobe Fresco | Tested with 5.7.1, in English. Other versions may work. |
| Windows | 10 (1809 or later) or 11. macOS has no Fresco ([why](LIMITATIONS.md)). |
| Node.js | 20.12 or later |
| pnpm | 10, through `corepack enable` |

## One-line installer

Read a script before you run it. The installer needs a published release. In PowerShell:

```powershell
irm https://axcel-blade.github.io/Fresco-MCP/install.ps1 | iex
```

The installer downloads the latest release, checks its SHA-256, and installs it to `%LOCALAPPDATA%\FrescoMCP`. It then adds the server to the
[MCP clients it finds](CLIENTS.md). It also installs Node.js and pnpm if they are missing, with winget and npm.

## From source

```powershell
git clone https://github.com/axcel-blade/Fresco-MCP.git
cd Fresco-MCP
corepack enable
pnpm install
pnpm build
```

Then add the server to your [MCP client](CLIENTS.md).

## Check it

Open Fresco once and sign in. Restart your MCP client and ask: *"Check the Fresco status."* If it fails, run `scripts\diagnostics.ps1`
and see [TROUBLESHOOTING.md](TROUBLESHOOTING.md).

## Uninstall

Quit your AI clients first. The installer also removes what it installed.

In PowerShell:

```powershell
& ([scriptblock]::Create((irm https://axcel-blade.github.io/Fresco-MCP/install.ps1))) -Uninstall
```

This removes the install folder, its `fresco` entries in your MCP clients. Client entries that start another copy of the server
stay, and so do your documents, files in the install folder's `output`, Node.js and pnpm. For a custom folder, add
`-InstallDir`.

If you installed from source, remove the `fresco` entry from your clients, then delete the project folder.
