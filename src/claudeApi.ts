import {
  ClaudeOrganization,
  ClaudeUsageResponse,
  OrganizationInfo,
  UsageLimit,
  UsageResponse,
} from './types';

const CLAUDE_API_BASE = 'https://claude.ai/api';

const LIMIT_NAME_MAP: Record<string, string> = {
  'five_hour': '5-Hour Limit',
  'seven_day': '7-Day Limit',
  'seven_day_opus': '7-Day Opus',
  'seven_day_sonnet': '7-Day Sonnet',
  'seven_day_oauth_apps': '7-Day OAuth Apps',
};

function getHeaders(sessionKey: string): Record<string, string> {
  return {
    'Cookie': `sessionKey=${sessionKey}`,
    'Content-Type': 'application/json',
    'Accept': '*/*',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    'anthropic-client-platform': 'web_claude_ai',
    'anthropic-client-version': '1.0.0',
    'sec-ch-ua': '"Microsoft Edge";v="131", "Chromium";v="131", "Not A(Brand";v="24"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
    'sec-fetch-dest': 'empty',
    'sec-fetch-mode': 'cors',
    'sec-fetch-site': 'same-origin',
  };
}

async function fetchOrganizations(sessionKey: string): Promise<ClaudeOrganization[]> {
  const headers = getHeaders(sessionKey);

  const response = await fetch(`${CLAUDE_API_BASE}/organizations`, {
    method: 'GET',
    headers,
  });


  if (!response.ok) {
    const text = await response.text();
    console.log('[Claude Usage] Error response:', text);
    throw new Error(`Failed to fetch organizations: ${response.status}`);
  }

  return response.json() as Promise<ClaudeOrganization[]>;
}

async function fetchUsageData(sessionKey: string, orgId: string): Promise<ClaudeUsageResponse> {
  const response = await fetch(`${CLAUDE_API_BASE}/organizations/${orgId}/usage`, {
    method: 'GET',
    headers: getHeaders(sessionKey),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch usage: ${response.status}`);
  }

  return response.json() as Promise<ClaudeUsageResponse>;
}

function formatResetsIn(resetsAt: string): string {
  const resetTime = new Date(resetsAt);
  const now = new Date();
  const diffMs = resetTime.getTime() - now.getTime();

  if (diffMs <= 0) return 'now';

  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  if (hours > 24) {
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return `${days}d ${remainingHours}h`;
  }

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  return `${minutes}m`;
}

function parseUsageLimits(data: ClaudeUsageResponse): UsageLimit[] {
  const limits: UsageLimit[] = [];

  for (const [type, limitData] of Object.entries(data)) {
    if (!limitData) continue;

    const used = limitData.utilization;
    limits.push({
      name: LIMIT_NAME_MAP[type] || type,
      used,
      remaining: 100 - used,
      resetsIn: formatResetsIn(limitData.resets_at),
      resetsAt: limitData.resets_at,
    });
  }

  return limits;
}

export async function getUsage(sessionKey: string): Promise<UsageResponse> {
  try {
    const orgs = await fetchOrganizations(sessionKey);

    if (!orgs || orgs.length === 0) {
      return {
        limits: [],
        summary: 'No organizations found',
        error: 'No organizations found for this account',
      };
    }

    const org = orgs[0];
    const orgInfo: OrganizationInfo = {
      id: org.uuid,
      name: org.name,
      rateLimitTier: org.rate_limit_tier,
    };

    const usageData = await fetchUsageData(sessionKey, org.uuid);
    const limits = parseUsageLimits(usageData);

    const summaryParts = limits.map(
      (l) => `${l.name}: ${l.used.toFixed(1)}% (resets ${l.resetsIn})`
    );

    return {
      limits,
      summary: summaryParts.join('; '),
      organization: orgInfo,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return {
      limits: [],
      summary: '',
      error: message,
    };
  }
}

export async function validateSessionKey(sessionKey: string): Promise<{ valid: boolean; error?: string }> {
  try {
    const result = await getUsage(sessionKey);
    if (result.error) {
      return { valid: false, error: result.error };
    }
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      error: error instanceof Error ? error.message : 'Invalid session key',
    };
  }
}
