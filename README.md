# share

Expiring file links from your terminal, for you and your coding agents. A Bun CLI and a Cloudflare Worker on R2 that you host yourself. See it run at <https://download.rishblob.com>.

## Use

| Command | Result |
|---|---|
| `share <file> [-t 30m]` | Uploads the file and prints a direct link (default 1h, max 7d) |
| `share plan [file.html]` | Uploads HTML to open in a browser; reads stdin without a file |
| `share receive [-o dir]` | Prints an upload link and QR; files sent to it save into `dir` |
| `share ls`, `share rm <url>` | Lists or deletes live links |

Anyone holding a link can open it until it expires.

## Host your own

Needs [Bun](https://bun.sh) and a Cloudflare account with a domain on it.

1. Clone the repo and run `bun install`.
2. Set your domain in [config.ts](config.ts).
3. Sign in and create the bucket: `bunx cf auth login`, then `bunx cf r2 buckets create --name download-files`.
4. Make a token and store it where the CLI and the deploy script look for it:
   - macOS: `security add-generic-password -s download-share -a "$USER" -w "$(openssl rand -hex 32)"`
   - Linux: `printf %s "$(openssl rand -hex 32)" | secret-tool store --label=download-share service download-share`
   - Anywhere: export it as `SHARE_TOKEN` for the CLI and `DOWNLOAD_TOKEN` for the deploy.
5. Deploy with `bun run deploy`.
6. Put the CLI on your path: `ln -s "$PWD/bin/share.ts" ~/.local/bin/share`.

## Coding agents

[skill/SKILL.md](skill/SKILL.md) tells Claude Code when to reach for `share`. Install it with `ln -s "$PWD/skill" ~/.claude/skills/share`.

## License

[MIT](LICENSE)
