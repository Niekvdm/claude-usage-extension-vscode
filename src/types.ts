export interface UsageLimit {
  name: string;
  used: number;       // Percentage 0-100
  remaining: number;  // Percentage 0-100
  resetsIn: string;   // Human readable, e.g., "2h 30m"
  resetsAt: string;   // ISO timestamp
}

export interface UsageResponse {
  limits: UsageLimit[];
  summary: string;
  organization?: OrganizationInfo;
  error?: string;
}

export interface OrganizationInfo {
  id: string;
  name: string;
  rateLimitTier?: string;
}

export interface SessionKeyStatus {
  configured: boolean;
  preview?: string;
}

// Claude.ai API response types
export interface ClaudeOrganization {
  uuid: string;
  name: string;
  rate_limit_tier?: string;
  capabilities?: string[];
}

export interface ClaudeUsageLimitData {
  utilization: number;
  resets_at: string;
}

// Response is an object with limit types as keys, values can be null
export type ClaudeUsageResponse = Record<string, ClaudeUsageLimitData | null>;
