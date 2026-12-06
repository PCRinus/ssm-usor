# Reading the Discord notifications

The app posts its notifications to Discord through webhooks: billing events, import alerts and the
day's import summary, legislation notices and blog drafts. A webhook can only post, so agents read
those channels through a Discord bot that can only read, and the project's MCP server
`discord-notifications` (`scripts/discord-reader-mcp.mjs`). The server is registered for Claude Code
in `.mcp.json` and for Codex in `.codex/config.toml`. Any other agent that speaks MCP over stdio can
run it with:

```bash
sh -c 'exec node "$(git rev-parse --show-toplevel)/scripts/discord-reader-mcp.mjs"'
```

It has two tools:

- `list_channels` lists the channels the bot can read, with their ids, categories and topics.
- `read_messages` reads up to 100 messages from one channel, by id or name, oldest first. It can
  take `before` or `after` as a message id or an ISO date. Each embed comes back as text: its
  title, description, fields and footer.

The messages hold real customer data from production, such as company names, amounts and import
details. Every agent that reads them sends what it reads to its own model provider.

## Setting up the bot

1. In the [Discord developer portal](https://discord.com/developers/applications), create an
   application, for example "SSM Ușor reader".
2. Under **Bot**, turn off **Public Bot** and turn on **Message Content Intent**. Without that
   intent, Discord sends every message the bot did not post itself with its text and embeds empty.
3. Under **Bot**, press **Reset Token** and save the token on each machine that runs agents:

   ```bash
   mkdir -p ~/.config/ssm-usor
   (umask 077 && pbpaste > ~/.config/ssm-usor/discord-reader-token)
   ```

   The server reads it from there, or from the path in `DISCORD_READER_TOKEN_FILE`. It lives outside
   the repository so that every worktree finds it and nothing commits it.

4. Invite the bot with no permissions of its own across the server:
   `https://discord.com/oauth2/authorize?client_id=<application id>&scope=bot&permissions=0`.
5. On the notification channels, or on the category that holds them, give the bot's role **View
   Channel** and **Read Message History**. It reads those channels and nothing else, and it can
   never post.

`list_channels` shows what the bot reads. A channel missing from it lacks one of those two
permissions for the bot's role.
