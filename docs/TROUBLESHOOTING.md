# Troubleshooting

Run `scripts\diagnostics.ps1` first. For more detail, set `LOG_LEVEL=debug` and read the newest file in `logs/`.

| Problem | What to do |
|---|---|
| The client does not list the server | Use full paths in its config, check that `dist/index.js` exists, and restart the client |
| `APP_NOT_INSTALLED` | Install Adobe Fresco from the Creative Cloud app or the Microsoft Store |
| `APP_NOT_RUNNING` | Use `launch_fresco`. If Fresco closed by itself, see [LIMITATIONS.md](LIMITATIONS.md) |
| `NO_DOCUMENT` | Create or open a document first |
| `DIALOG_OPEN` | Fresco asks something. Answer it in Fresco, or with `answer_dialog` |
| `NOT_FOREGROUND` | Something else came to the front. Do not use the mouse or keyboard while a tool runs, then undo and try again |
| `NOT_AVAILABLE` | Fresco is on another screen, or does not offer this now. The message says which |
| "The canvas is not where it should be" | Fresco was resized while the document was open. Close and reopen the document |
| `BRIDGE_UNAVAILABLE` | The Windows helper stopped. The message says why. A policy that blocks PowerShell scripts can cause it |
| `BRIDGE_TIMEOUT` | Look for an open dialog in Fresco, or raise `FRESCO_TIMEOUT_MS` |
| `PATH_NOT_ALLOWED` | Add the folder to `ALLOWED_PATHS` |
| Results say `MOCK` | Remove `FRESCO_ADAPTER=mock` from the client's `env` and from `.env` |
