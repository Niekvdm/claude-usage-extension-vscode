import * as vscode from 'vscode';
import { UsageResponse, UsageLimit } from './types';
import { getUsage } from './claudeApi';

export class UsageViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'claude-usage.usageView';

  private _view?: vscode.WebviewView;
  private _extensionUri: vscode.Uri;
  private _context: vscode.ExtensionContext;
  private _refreshInterval?: NodeJS.Timeout;

  constructor(
    extensionUri: vscode.Uri,
    context: vscode.ExtensionContext
  ) {
    this._extensionUri = extensionUri;
    this._context = context;
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ) {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this._extensionUri]
    };

    webviewView.webview.html = this._getHtmlForWebview(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (data) => {
      console.log('[Claude Usage] Received message:', data.type);
      switch (data.type) {
        case 'refresh':
          await this.refresh();
          break;
        case 'saveSessionKey':
          console.log('[Claude Usage] Saving session key, length:', data.sessionKey?.length);
          await this._saveSessionKey(data.sessionKey);
          break;
        case 'clearSessionKey':
          console.log('[Claude Usage] Clearing session key');
          await this._clearSessionKey();
          break;
        case 'ready':
          await this._sendInitialState();
          break;
      }
    });

    this._setupAutoRefresh();
  }

  private async _sendInitialState() {
    const sessionKey = await this._context.secrets.get('claude-usage.sessionKey');
    const configured = !!sessionKey;
    const preview = sessionKey ? sessionKey.substring(0, 8) + '...' : '';

    this._view?.webview.postMessage({
      type: 'sessionKeyStatus',
      configured,
      preview
    });

    if (configured) {
      await this.refresh();
    }
  }

  private async _saveSessionKey(sessionKey: string) {
    await this._context.secrets.store('claude-usage.sessionKey', sessionKey);
    this._view?.webview.postMessage({
      type: 'sessionKeyStatus',
      configured: true,
      preview: sessionKey.substring(0, 8) + '...'
    });
    await this.refresh();
  }

  private async _clearSessionKey() {
    await this._context.secrets.delete('claude-usage.sessionKey');
    this._view?.webview.postMessage({
      type: 'sessionKeyStatus',
      configured: false,
      preview: ''
    });
    this._view?.webview.postMessage({
      type: 'usageData',
      data: null
    });
  }

  public async refresh() {
    const sessionKey = await this._context.secrets.get('claude-usage.sessionKey');

    if (!sessionKey) {
      this._view?.webview.postMessage({
        type: 'error',
        message: 'Session key not configured'
      });
      return;
    }

    this._view?.webview.postMessage({ type: 'loading' });

    try {
      const usageData = await getUsage(sessionKey);

      if (usageData.error) {
        this._view?.webview.postMessage({
          type: 'error',
          message: usageData.error
        });
      } else {
        this._view?.webview.postMessage({
          type: 'usageData',
          data: usageData
        });
      }
    } catch (error) {
      this._view?.webview.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to fetch usage'
      });
    }
  }

  public getUsageSummary(): string | undefined {
    return undefined; // Will be updated when we have data
  }

  private _setupAutoRefresh() {
    const config = vscode.workspace.getConfiguration('claude-usage');
    const intervalSeconds = config.get<number>('refreshInterval', 60);

    if (this._refreshInterval) {
      clearInterval(this._refreshInterval);
    }

    this._refreshInterval = setInterval(() => {
      this.refresh();
    }, intervalSeconds * 1000);
  }

  public dispose() {
    if (this._refreshInterval) {
      clearInterval(this._refreshInterval);
    }
  }

  private _getHtmlForWebview(webview: vscode.Webview): string {
    const nonce = getNonce();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Claude Usage</title>
  <style>
    :root {
      --vscode-font-family: var(--vscode-editor-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: var(--vscode-font-family);
      padding: 12px;
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
    }

    .tabs {
      display: flex;
      gap: 8px;
      border-bottom: 1px solid var(--vscode-panel-border);
      padding-bottom: 8px;
      margin-bottom: 16px;
    }

    .tab {
      background: transparent;
      border: none;
      color: var(--vscode-foreground);
      opacity: 0.6;
      padding: 6px 12px;
      cursor: pointer;
      font-size: 13px;
      border-radius: 4px;
      transition: all 0.2s;
    }

    .tab:hover {
      opacity: 1;
      background: var(--vscode-toolbar-hoverBackground);
    }

    .tab.active {
      opacity: 1;
      color: var(--vscode-textLink-foreground);
      background: var(--vscode-toolbar-activeBackground, rgba(255, 255, 255, 0.1));
    }

    .content {
      min-height: 200px;
    }

    .message {
      text-align: center;
      padding: 40px 20px;
      color: var(--vscode-descriptionForeground);
    }

    .error {
      color: var(--vscode-errorForeground);
    }

    .spinner {
      width: 32px;
      height: 32px;
      border: 3px solid var(--vscode-panel-border);
      border-top-color: var(--vscode-textLink-foreground);
      border-radius: 50%;
      animation: spin 1s linear infinite;
      margin: 0 auto 12px;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .btn {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 8px 16px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 13px;
      transition: background 0.2s;
    }

    .btn:hover {
      background: var(--vscode-button-hoverBackground);
    }

    .btn-secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }

    .btn-secondary:hover {
      background: var(--vscode-button-secondaryHoverBackground);
    }

    .org-info {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: var(--vscode-editor-background);
      border-radius: 4px;
      margin-bottom: 16px;
    }

    .org-name {
      font-size: 13px;
      font-weight: 500;
    }

    .tier-badge {
      font-size: 10px;
      padding: 2px 6px;
      background: var(--vscode-badge-background);
      color: var(--vscode-badge-foreground);
      border-radius: 4px;
      text-transform: uppercase;
    }

    .usage-limits {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .usage-bar {
      background: var(--vscode-editor-background);
      border-radius: 4px;
      padding: 12px;
    }

    .usage-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }

    .usage-name {
      font-size: 13px;
      font-weight: 500;
    }

    .usage-reset {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }

    .bar-container {
      position: relative;
      height: 16px;
      background: var(--vscode-input-background);
      border-radius: 4px;
      overflow: visible;
      border: 1px solid var(--vscode-panel-border);
      margin-bottom: 8px;
    }

    .bar-fill {
      height: 100%;
      border-radius: 3px;
      transition: width 0.3s ease-out;
    }

    .bar-fill.safe {
      background: linear-gradient(90deg, #22c55e, #16a34a);
    }

    .bar-fill.warning {
      background: linear-gradient(90deg, #eab308, #ca8a04);
    }

    .bar-fill.danger {
      background: linear-gradient(90deg, #ef4444, #dc2626);
    }

    .usage-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .usage-percentage {
      font-size: 14px;
      font-weight: 600;
    }

    .usage-percentage.safe { color: #22c55e; }
    .usage-percentage.warning { color: #eab308; }
    .usage-percentage.danger { color: #ef4444; }

    .usage-remaining {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
    }

    .refresh-btn {
      width: 100%;
      margin-top: 16px;
    }

    /* Settings form */
    .settings-form {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .form-group label {
      font-size: 13px;
      font-weight: 500;
    }

    .form-group input {
      padding: 8px 12px;
      border: 1px solid var(--vscode-input-border);
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border-radius: 4px;
      font-size: 13px;
    }

    .form-group input:focus {
      outline: 1px solid var(--vscode-focusBorder);
    }

    .form-hint {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      line-height: 1.4;
    }

    .current-key {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 12px;
      background: var(--vscode-editor-background);
      border-radius: 4px;
      margin-bottom: 16px;
    }

    .current-key-label {
      font-size: 12px;
      color: var(--vscode-descriptionForeground);
    }

    .current-key-value {
      font-family: monospace;
      font-size: 12px;
    }

    .btn-group {
      display: flex;
      gap: 8px;
    }

    /* Hover reticle styles */
    .bar-container:hover .hover-element {
      opacity: 1;
    }

    .hover-element {
      opacity: 0;
      transition: opacity 0.2s;
    }

    .reticle {
      position: absolute;
      top: 0;
      height: 100%;
      pointer-events: none;
      z-index: 10;
    }

    .reticle-line {
      position: absolute;
      width: 2px;
      height: 100%;
      transform: translateX(-50%);
    }

    .reticle-arrow-down {
      position: absolute;
      top: -5px;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
    }

    .reticle-arrow-up {
      position: absolute;
      bottom: -5px;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
    }

    .reticle-label {
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      padding: 2px 4px;
      border-radius: 2px;
      font-size: 10px;
      font-weight: 600;
      white-space: nowrap;
      color: white;
      text-shadow: 0 1px 2px rgba(0,0,0,0.9);
    }

    .overlay {
      position: absolute;
      top: 0;
      height: 100%;
      pointer-events: none;
      border-radius: 3px;
      z-index: 4;
    }

    .glow {
      position: absolute;
      top: 0;
      height: 100%;
      pointer-events: none;
      border-radius: 3px;
    }

    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="tabs">
    <button class="tab active" data-tab="usage">Usage</button>
    <button class="tab" data-tab="settings">Settings</button>
  </div>

  <div class="content">
    <div id="usage-tab">
      <div id="not-configured" class="message hidden">
        <p style="margin-bottom: 16px;">Session key not configured.</p>
        <button class="btn" id="configure-btn">Configure Session Key</button>
      </div>

      <div id="loading" class="message hidden">
        <div class="spinner"></div>
        <p>Loading usage data...</p>
      </div>

      <div id="error" class="message error hidden">
        <p id="error-message" style="margin-bottom: 12px;"></p>
        <button class="btn btn-secondary" id="retry-btn">Retry</button>
      </div>

      <div id="usage-content" class="hidden">
        <div id="org-info" class="org-info hidden">
          <span id="org-name" class="org-name"></span>
          <span id="tier-badge" class="tier-badge hidden"></span>
        </div>

        <div id="usage-limits" class="usage-limits"></div>

        <button class="btn btn-secondary refresh-btn" id="refresh-btn">Refresh</button>
      </div>
    </div>

    <div id="settings-tab" class="hidden">
      <div id="current-key-info" class="current-key hidden">
        <span class="current-key-label">Current key:</span>
        <span id="current-key-preview" class="current-key-value"></span>
      </div>

      <div class="settings-form">
        <div class="form-group">
          <label for="session-key">Session Key</label>
          <input type="password" id="session-key" placeholder="Enter your Claude session key">
        </div>

        <p class="form-hint">
          To get your session key:<br>
          1. Go to claude.ai and log in<br>
          2. Open DevTools (F12)<br>
          3. Go to Application > Cookies<br>
          4. Copy the value of "sessionKey"
        </p>

        <div class="btn-group">
          <button class="btn" id="save-btn">Save</button>
          <button id="clear-btn" class="btn btn-secondary hidden">Clear</button>
        </div>

        <p class="form-hint" style="margin-top: 8px; opacity: 0.7;">
          Your session key is stored securely in VS Code's secret storage and is only sent to claude.ai.
        </p>
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();

    let sessionKeyConfigured = false;
    let currentUsageData = null;

    // Tab switching
    document.querySelectorAll('.tab').forEach(tab => {
      tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // Button event listeners
    document.getElementById('save-btn')?.addEventListener('click', saveSessionKey);
    document.getElementById('clear-btn')?.addEventListener('click', clearSessionKey);
    document.getElementById('configure-btn')?.addEventListener('click', () => switchTab('settings'));
    document.getElementById('retry-btn')?.addEventListener('click', refresh);
    document.getElementById('refresh-btn')?.addEventListener('click', refresh);

    function switchTab(tabName) {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelector('[data-tab="' + tabName + '"]').classList.add('active');

      document.getElementById('usage-tab').classList.toggle('hidden', tabName !== 'usage');
      document.getElementById('settings-tab').classList.toggle('hidden', tabName !== 'settings');
    }

    function refresh() {
      vscode.postMessage({ type: 'refresh' });
    }

    function saveSessionKey() {
      console.log('[Claude Usage] saveSessionKey called');
      const input = document.getElementById('session-key');
      console.log('[Claude Usage] input element:', input);
      const sessionKey = input ? input.value.trim() : '';
      console.log('[Claude Usage] sessionKey length:', sessionKey.length);
      if (sessionKey) {
        console.log('[Claude Usage] Sending saveSessionKey message');
        vscode.postMessage({ type: 'saveSessionKey', sessionKey: sessionKey });
        input.value = '';
        switchTab('usage');
      } else {
        console.log('[Claude Usage] No session key to save');
      }
    }

    function clearSessionKey() {
      console.log('[Claude Usage] clearSessionKey called');
      vscode.postMessage({ type: 'clearSessionKey' });
    }

    function showView(viewId) {
      ['not-configured', 'loading', 'error', 'usage-content'].forEach(id => {
        document.getElementById(id).classList.add('hidden');
      });
      document.getElementById(viewId).classList.remove('hidden');
    }

    function updateSessionKeyStatus(configured, preview) {
      sessionKeyConfigured = configured;

      const currentKeyInfo = document.getElementById('current-key-info');
      const currentKeyPreview = document.getElementById('current-key-preview');
      const clearBtn = document.getElementById('clear-btn');

      if (configured) {
        currentKeyInfo.classList.remove('hidden');
        currentKeyPreview.textContent = preview;
        clearBtn.classList.remove('hidden');
      } else {
        currentKeyInfo.classList.add('hidden');
        clearBtn.classList.add('hidden');
        showView('not-configured');
      }
    }

    function renderUsageData(data) {
      currentUsageData = data;

      // Organization info
      const orgInfo = document.getElementById('org-info');
      if (data.organization) {
        orgInfo.classList.remove('hidden');
        document.getElementById('org-name').textContent = data.organization.name;

        const tierBadge = document.getElementById('tier-badge');
        if (data.organization.rateLimitTier) {
          tierBadge.textContent = data.organization.rateLimitTier;
          tierBadge.classList.remove('hidden');
        } else {
          tierBadge.classList.add('hidden');
        }
      } else {
        orgInfo.classList.add('hidden');
      }

      // Usage limits
      const limitsContainer = document.getElementById('usage-limits');
      limitsContainer.innerHTML = '';

      if (data.limits.length === 0) {
        limitsContainer.innerHTML = '<div class="message">No usage limits found</div>';
      } else {
        data.limits.forEach(limit => {
          limitsContainer.appendChild(createUsageBar(limit));
        });
      }

      showView('usage-content');
    }

    function createUsageBar(limit) {
      const colorClass = limit.used >= 80 ? 'danger' : limit.used >= 50 ? 'warning' : 'safe';

      // Calculate expected position
      const resetTime = new Date(limit.resetsAt);
      const now = new Date();
      const diffMs = resetTime.getTime() - now.getTime();
      const windowHrs = limit.name.includes('5-Hour') ? 5 : 168;
      const hrsUntil = diffMs / (1000 * 60 * 60);
      const expectedPosition = Math.max(0, Math.min(100, ((windowHrs - hrsUntil) / windowHrs) * 100));

      // Delta calculations
      const delta = limit.used - expectedPosition;
      const deltaHrs = (delta / 100) * windowHrs;
      const isOver = delta > 0;

      // Delta label
      const hrs = Math.abs(deltaHrs);
      const days = Math.floor(hrs / 24);
      const hours = Math.floor(hrs % 24);
      const minutes = Math.round((hrs - Math.floor(hrs)) * 60);
      let deltaTime = '';
      if (days > 0) {
        deltaTime = days + 'd ' + hours + 'h';
      } else if (hours > 0) {
        deltaTime = minutes > 0 ? hours + 'h ' + minutes + 'm' : hours + 'h';
      } else {
        deltaTime = minutes + 'm';
      }
      const deltaLabel = deltaTime + ' ' + (isOver ? 'OVER' : 'UNDER') + ' (' + Math.abs(delta).toFixed(0) + '%)';

      // Delta color
      const intensity = Math.min(Math.abs(delta) / 100 * 2, 1);
      const base = 0.35 + (1 - 0.35) * intensity;
      let deltaColor;
      if (delta < 0) {
        const sat = 5 + base * 70;
        const lit = 95 - base * 55;
        deltaColor = 'hsl(142, ' + sat + '%, ' + lit + '%)';
      } else {
        const sat = 5 + base * 75;
        const lit = 95 - base * 55;
        deltaColor = 'hsl(0, ' + sat + '%, ' + lit + '%)';
      }

      // Overlay style
      let overlayStyle = '';
      if (delta > 0) {
        overlayStyle = 'left: ' + expectedPosition + '%; width: ' + Math.abs(delta) + '%; background: hsla(0, ' + (60 + intensity * 20) + '%, ' + (40 - intensity * 10) + '%, ' + (0.55 + intensity * 0.25) + ');';
      } else if (delta < 0) {
        overlayStyle = 'left: ' + limit.used + '%; width: ' + Math.abs(delta) + '%; background: hsla(142, ' + (40 + intensity * 30) + '%, ' + (50 - intensity * 10) + '%, ' + (0.4 + intensity * 0.35) + ');';
      }

      // Glow style
      let glowStyle = '';
      if (delta > 0) {
        glowStyle = 'left: ' + expectedPosition + '%; width: ' + Math.abs(delta) + '%; box-shadow: 0 0 ' + (8 + intensity * 15) + 'px ' + (2 + intensity * 5) + 'px hsla(0, ' + (50 + intensity * 30) + '%, ' + (50 - intensity * 10) + '%, ' + (0.4 + intensity * 0.4) + ');';
      }

      const div = document.createElement('div');
      div.className = 'usage-bar';
      div.innerHTML = \`
        <div class="usage-header">
          <span class="usage-name">\${limit.name}</span>
          <span class="usage-reset">Resets in \${limit.resetsIn}</span>
        </div>
        <div class="bar-container">
          <div class="bar-fill \${colorClass}" style="width: \${limit.used}%"></div>
          \${glowStyle ? '<div class="glow hover-element" style="' + glowStyle + '"></div>' : ''}
          \${overlayStyle ? '<div class="overlay hover-element" style="' + overlayStyle + '"></div>' : ''}
          <div class="reticle hover-element" style="left: \${expectedPosition}%">
            <div class="reticle-line" style="background: \${deltaColor}; box-shadow: 0 0 2px rgba(0,0,0,0.5);"></div>
            <div class="reticle-arrow-down" style="border-top: 5px solid \${deltaColor};"></div>
            <div class="reticle-label" style="top: -22px; background: \${deltaColor}; border: 1px solid black;">\${deltaLabel}</div>
          </div>
          <div class="reticle hover-element" style="left: \${limit.used}%">
            <div class="reticle-line" style="background: #3b82f6; box-shadow: 0 0 2px rgba(0,0,0,0.5);"></div>
            <div class="reticle-arrow-up" style="border-bottom: 5px solid #3b82f6;"></div>
            <div class="reticle-label" style="bottom: -22px; background: #3b82f6;">\${limit.used.toFixed(1)}%</div>
          </div>
        </div>
        <div class="usage-footer">
          <span class="usage-percentage \${colorClass}">\${limit.used.toFixed(1)}%</span>
          <span class="usage-remaining">\${(100 - limit.used).toFixed(1)}% remaining</span>
        </div>
      \`;

      return div;
    }

    // Handle messages from extension
    window.addEventListener('message', event => {
      const message = event.data;

      switch (message.type) {
        case 'sessionKeyStatus':
          updateSessionKeyStatus(message.configured, message.preview);
          break;
        case 'loading':
          showView('loading');
          break;
        case 'error':
          document.getElementById('error-message').textContent = message.message;
          showView('error');
          break;
        case 'usageData':
          if (message.data) {
            renderUsageData(message.data);
          }
          break;
      }
    });

    // Signal ready
    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}

function getNonce() {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
