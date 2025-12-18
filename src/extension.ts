import * as vscode from 'vscode';
import { UsageViewProvider } from './UsageViewProvider';
import { getUsage } from './claudeApi';

let statusBarItem: vscode.StatusBarItem;
let usageViewProvider: UsageViewProvider;
let refreshInterval: NodeJS.Timeout | undefined;

export function activate(context: vscode.ExtensionContext) {
  // Create status bar item
  statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100
  );
  statusBarItem.command = 'claude-usage.showUsage';
  statusBarItem.tooltip = 'Click to view Claude usage details';
  context.subscriptions.push(statusBarItem);

  // Create webview provider
  usageViewProvider = new UsageViewProvider(context.extensionUri, context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      UsageViewProvider.viewType,
      usageViewProvider
    )
  );

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand('claude-usage.showUsage', () => {
      vscode.commands.executeCommand('claude-usage.usageView.focus');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('claude-usage.refresh', async () => {
      await usageViewProvider.refresh();
      await updateStatusBar(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('claude-usage.setSessionKey', async () => {
      const sessionKey = await vscode.window.showInputBox({
        prompt: 'Enter your Claude session key',
        password: true,
        placeHolder: 'sk-ant-...',
        ignoreFocusOut: true
      });

      if (sessionKey) {
        await context.secrets.store('claude-usage.sessionKey', sessionKey);
        vscode.window.showInformationMessage('Claude session key saved');
        await usageViewProvider.refresh();
        await updateStatusBar(context);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('claude-usage.clearSessionKey', async () => {
      await context.secrets.delete('claude-usage.sessionKey');
      vscode.window.showInformationMessage('Claude session key cleared');
      updateStatusBarNotConfigured();
    })
  );

  // Check configuration and update status bar
  const config = vscode.workspace.getConfiguration('claude-usage');
  if (config.get<boolean>('showStatusBar', true)) {
    statusBarItem.show();
    updateStatusBar(context);
    setupAutoRefresh(context);
  }

  // Listen for configuration changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('claude-usage')) {
        const newConfig = vscode.workspace.getConfiguration('claude-usage');
        if (newConfig.get<boolean>('showStatusBar', true)) {
          statusBarItem.show();
          setupAutoRefresh(context);
        } else {
          statusBarItem.hide();
          if (refreshInterval) {
            clearInterval(refreshInterval);
          }
        }
      }
    })
  );
}

async function updateStatusBar(context: vscode.ExtensionContext) {
  const sessionKey = await context.secrets.get('claude-usage.sessionKey');

  if (!sessionKey) {
    updateStatusBarNotConfigured();
    return;
  }

  statusBarItem.text = '$(sync~spin) Claude';

  try {
    const usageData = await getUsage(sessionKey);

    if (usageData.error) {
      statusBarItem.text = '$(warning) Claude: Error';
      statusBarItem.tooltip = usageData.error;
      return;
    }

    // Find the highest usage limit for status bar display
    const highestLimit = usageData.limits.reduce(
      (max, limit) => (limit.used > max.used ? limit : max),
      { used: 0, name: '', resetsIn: '' }
    );

    if (highestLimit.used > 0) {
      const icon = highestLimit.used >= 80 ? '$(warning)' : highestLimit.used >= 50 ? '$(info)' : '$(check)';
      statusBarItem.text = `${icon} Claude: ${highestLimit.used.toFixed(0)}%`;
      statusBarItem.tooltip = `${highestLimit.name}: ${highestLimit.used.toFixed(1)}% (resets ${highestLimit.resetsIn})\nClick to view all limits`;
    } else {
      statusBarItem.text = '$(check) Claude: 0%';
      statusBarItem.tooltip = 'No usage\nClick to view details';
    }
  } catch (error) {
    statusBarItem.text = '$(error) Claude';
    statusBarItem.tooltip = error instanceof Error ? error.message : 'Failed to fetch usage';
  }
}

function updateStatusBarNotConfigured() {
  statusBarItem.text = '$(key) Claude';
  statusBarItem.tooltip = 'Session key not configured. Click to configure.';
}

function setupAutoRefresh(context: vscode.ExtensionContext) {
  if (refreshInterval) {
    clearInterval(refreshInterval);
  }

  const config = vscode.workspace.getConfiguration('claude-usage');
  const intervalSeconds = config.get<number>('refreshInterval', 60);

  refreshInterval = setInterval(() => {
    updateStatusBar(context);
  }, intervalSeconds * 1000);
}

export function deactivate() {
  if (refreshInterval) {
    clearInterval(refreshInterval);
  }
  usageViewProvider?.dispose();
}
