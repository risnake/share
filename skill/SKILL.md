---
name: share
description: Upload a file and get a public direct-download link that expires (default 1h). Also receives files from other devices via an upload link. Use when asked to share, send, host, or get a link for a file, to send the user an HTML plan to view, or to receive a file from a phone or other device.
---

- `share <file> [-t 30m|1h|2d]` prints the URL. Max TTL 7d. One file per call, so zip folders first.
- Plans or reports for the user: write self-contained HTML, then `share plan plan.html` (or pipe via stdin) and give them the link; it opens in the browser.
- `share receive [-t 1h] [-o dir]` prints an upload link (plus QR) and blocks, saving each file sent to it into `dir` (default cwd) and deleting it from the server. Ctrl-C closes the link. Use when the user wants to send a file to this machine from another device.
- `share ls` lists live links. `share rm <url>` deletes one.
- Links are public to anyone who has the URL. Don't upload secrets.
