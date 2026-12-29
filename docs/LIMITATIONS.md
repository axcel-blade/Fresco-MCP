# Limitations

Adobe Fresco has no scripting interface, so this server works its window. That has consequences:

- **Windows only.** Fresco has no macOS version, and Fresco for iPad and iPhone cannot be reached.
- **Hands off while a tool runs.** Fresco comes to the front, and the server sends pen, mouse and keyboard input. If another window comes to
  the front during a stroke, the stroke stops and the tool fails.
- **The screen must be unlocked**, and Fresco must not run as administrator.
- **English Fresco.** Most controls are found by id, but export formats, layer names and blend modes are found by their English names.
- **A Fresco update can break tools.** Tested with Fresco 5.7.1 only.
- **Fresco can crash.** Twice during development, Fresco closed with an error in its own .NET runtime while its window was being read. The cause
  is not fully known, and it can happen again. Use `save_document` often.
- **Drawing needs a maximized Fresco.** The server maximizes it. If Fresco was resized while the document was open, the canvas can sit off center.
  Tools then refuse to draw until the document is closed and opened again.
- **Documents go to Creative Cloud.** Fresco saves its documents to your Adobe account. Fresco names new documents by date, and the server
  cannot rename or delete them.

Smaller ones:

- Brush size has the steps and limits of each brush. Colors are whole hue, saturation and brightness values.
- Lists show only what fits in Fresco's window: long brush, layer and document lists are cut off.
- Strokes land on whole screen pixels, so large documents, which are shown smaller, get less precision.
- One call draws at most 6,000 pen positions, about 30 seconds.
- `get_document` and drawing work only for documents measured in pixels.
- Not covered: selections, text, transforms, gradients, brush settings, animation, timelapse and brush import.
- Operations run one at a time. After a timeout, check Fresco before trying again.
- The server uses stdio only, so clients that need a web address cannot connect.
