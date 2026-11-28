import axios, { AxiosRequestConfig } from 'axios';
import https from 'https';
import { env } from '../../config/env';
import logger from '../../utils/logger';

export interface ServerMetrics {
  cpuPercent?: number;
  memoryPercent?: number;
  storagePercent?: number;
}

export interface MonitorResult {
  success: boolean;
  degraded?: boolean;
  statusCode?: number;
  responseTime: number;
  errorCode?: string;
  errorMessage?: string;
  serverMetrics?: ServerMetrics;
  technicalDetails?: Record<string, any>;
}

function isSsrfBlocked(url: string): boolean {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    // Block cloud metadata endpoints
    const BLOCKED = ['169.254.169.254', '100.100.100.200', 'metadata.google.internal'];
    if (BLOCKED.includes(hostname)) return true;

    // Block file:// and other non-http(s) protocols
    if (!['http:', 'https:'].includes(parsed.protocol)) return true;

    return false;
  } catch {
    return true;
  }
}

export async function checkHttpService(config: {
  url: string;
  httpMethod?: string;
  expectedStatusCode?: number;
  requestTimeout?: number;
  customHeaders?: Record<string, string>;
  authType?: string | null;
  authCredentials?: Record<string, any> | null;
  expectedResponseText?: string | null;
  checkSsl?: boolean;
  verifySsl?: boolean;
  requestBody?: string | null;
  followRedirects?: boolean;
}): Promise<MonitorResult> {
  if (isSsrfBlocked(config.url)) {
    return {
      success: false,
      responseTime: 0,
      errorCode: 'SSRF_BLOCKED',
      errorMessage: 'URL is not allowed for monitoring',
    };
  }

  const startTime = Date.now();

  try {
    const headers: Record<string, string> = {
      'User-Agent': 'EIMS-Monitor/1.0',
      ...(config.customHeaders || {}),
    };

    if (config.authType === 'bearer' && config.authCredentials?.token) {
      headers['Authorization'] = `Bearer ${config.authCredentials.token}`;
    } else if (config.authType === 'basic' && config.authCredentials?.username) {
      const b64 = Buffer.from(`${config.authCredentials.username}:${config.authCredentials.password}`).toString('base64');
      headers['Authorization'] = `Basic ${b64}`;
    } else if (config.authType === 'apikey' && config.authCredentials?.header) {
      headers[config.authCredentials.header] = config.authCredentials.value;
    }

    const axiosConfig: AxiosRequestConfig = {
      method: (config.httpMethod || 'GET') as any,
      url: config.url,
      timeout: (config.requestTimeout || 30) * 1000,
      headers,
      maxRedirects: config.followRedirects !== false ? 5 : 0,
      validateStatus: () => true, // Don't throw on any status
      httpsAgent: config.verifySsl === false
        ? new https.Agent({ rejectUnauthorized: false })
        : new https.Agent({ rejectUnauthorized: true }),
    };

    if (config.requestBody) {
      axiosConfig.data = config.requestBody;
    }

    const response = await axios(axiosConfig);
    const responseTime = Date.now() - startTime;
    const expectedStatus = config.expectedStatusCode || 200;

    const statusOk = response.status === expectedStatus;
    let contentOk = true;

    if (config.expectedResponseText && response.data) {
      const bodyStr = typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
      contentOk = bodyStr.includes(config.expectedResponseText);
    }

    if (!statusOk) {
      return {
        success: false,
        statusCode: response.status,
        responseTime,
        errorCode: 'UNEXPECTED_STATUS',
        errorMessage: `Expected HTTP ${expectedStatus}, got ${response.status}`,
        technicalDetails: { expectedStatus, actualStatus: response.status },
      };
    }

    if (!contentOk) {
      return {
        success: false,
        statusCode: response.status,
        responseTime,
        errorCode: 'CONTENT_MISMATCH',
        errorMessage: `Expected response text not found in body`,
      };
    }

    return { success: true, statusCode: response.status, responseTime };
  } catch (err: any) {
    const responseTime = Date.now() - startTime;

    if (err.code === 'ECONNREFUSED') {
      return { success: false, responseTime, errorCode: 'CONNECTION_REFUSED', errorMessage: 'Connection refused', technicalDetails: { code: err.code } };
    }
    if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
      return { success: false, responseTime, errorCode: 'DNS_FAILURE', errorMessage: `DNS resolution failed for ${config.url}`, technicalDetails: { code: err.code } };
    }
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNABORTED' || err.message?.includes('timeout')) {
      return { success: false, responseTime, errorCode: 'TIMEOUT', errorMessage: `Request timed out after ${config.requestTimeout}s`, technicalDetails: { code: err.code } };
    }
    if (err.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || err.code === 'CERT_HAS_EXPIRED' || err.message?.includes('certificate')) {
      return { success: false, responseTime, errorCode: 'SSL_ERROR', errorMessage: err.message, technicalDetails: { code: err.code } };
    }

    return {
      success: false,
      responseTime,
      errorCode: err.code || 'UNKNOWN_ERROR',
      errorMessage: err.message,
      technicalDetails: { code: err.code, stack: err.stack?.split('\n')[0] },
    };
  }
}
