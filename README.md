# Claude Usage

A VS Code extension that displays your Claude AI account's rate limit usage in real-time.

## Features

- **Status Bar Display**: See your current Claude usage percentage at a glance in the VS Code status bar
- **Detailed Usage Panel**: View all rate limits with visual progress bars in a dedicated sidebar panel
- **Auto-Refresh**: Automatically updates usage data at configurable intervals
- **Secure Storage**: Session keys are stored securely using VS Code's built-in secret storage

## Installation

### From VSIX

1. Download the `.vsix` file from releases
2. Open VS Code
3. Press `Ctrl+Shift+P` (or `Cmd+Shift+P` on macOS)
4. Run "Extensions: Install from VSIX..."
5. Select the downloaded file

### From Source

```bash
git clone <repository-url>
cd vscode
pnpm install
pnpm run compile
pnpm run package
```

## Setup

1. Open VS Code
2. Press `Ctrl+Shift+P` (or `Cmd+Shift+P` on macOS)
3. Run "Claude Usage: Set Session Key"
4. Enter your Claude session key

### Getting Your Session Key

1. Go to [claude.ai](https://claude.ai) and log in
2. Open browser Developer Tools (F12)
3. Go to Application > Cookies > claude.ai
4. Find the `sessionKey` cookie and copy its value

**Note**: Your session key is stored securely using VS Code's secret storage and is never exposed or logged.

## Usage

Once configured, the extension will:

- Show usage percentage in the status bar (bottom right)
- Display a Claude icon in the activity bar (left sidebar)
- Click either to view detailed usage breakdown

### Commands

| Command | Description |
|---------|-------------|
| `Claude Usage: Show Usage Panel` | Open the usage details panel |
| `Claude Usage: Refresh` | Manually refresh usage data |
| `Claude Usage: Set Session Key` | Configure your session key |
| `Claude Usage: Clear Session Key` | Remove stored session key |

## Configuration

| Setting | Default | Description |
|---------|---------|-------------|
| `claude-usage.refreshInterval` | `60` | Auto-refresh interval in seconds (minimum: 30) |
| `claude-usage.showStatusBar` | `true` | Show/hide the status bar item |

## Status Bar Icons

| Icon | Meaning |
|------|---------|
| $(check) | Usage below 50% |
| $(info) | Usage between 50-80% |
| $(warning) | Usage above 80% |
| $(key) | Session key not configured |

## Security

- Session keys are stored using VS Code's secure secret storage API
- No credentials are logged or transmitted except to Claude's API
- The extension only communicates with `https://claude.ai/api`

## Development

```bash
# Install dependencies
pnpm install

# Compile TypeScript
pnpm run compile

# Watch for changes
pnpm run watch

# Package extension
pnpm run package
```

## License

MIT
