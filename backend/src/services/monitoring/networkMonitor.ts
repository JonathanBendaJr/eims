import net from 'net';
import dns from 'dns';
import { promisify } from 'util';
import { exec } from 'child_process';
import { MonitorResult } from './httpMonitor';

const execAsync = promisify(exec);
const dnsResolve = promisify(dns.resolve);

export async function checkTcpPort(hostname: string, port: number, timeoutSeconds: number): Promise<MonitorResult> {
  const start = Date.now();

  return new Promise((resolve) => {
    const socket = new net.Socket();
    const timeout = timeoutSeconds * 1000;

    const cleanup = (success: boolean, errorCode?: string, errorMessage?: string) => {
      socket.destroy();
      resolve({
        success,
        responseTime: Date.now() - start,
        errorCode,
        errorMessage,
        technicalDetails: success ? { host: hostname, port } : { host: hostname, port },
      });
    };

    socket.setTimeout(timeout);

    socket.on('connect', () => cleanup(true));
    socket.on('timeout', () => cleanup(false, 'TIMEOUT', `TCP connection to ${hostname}:${port} timed out`));
    socket.on('error', (err: any) => {
      if (err.code === 'ECONNREFUSED') {
        cleanup(false, 'CONNECTION_REFUSED', `Port ${port} is closed on ${hostname}`);
      } else if (err.code === 'ENOTFOUND') {
        cleanup(false, 'DNS_FAILURE', `Cannot resolve hostname: ${hostname}`);
      } else {
        cleanup(false, err.code || 'TCP_ERROR', err.message);
      }
    });

    try {
      socket.connect(port, hostname);
    } catch (err: any) {
      cleanup(false, 'SOCKET_ERROR', err.message);
    }
  });
}

export async function checkPing(hostname: string, timeoutSeconds: number): Promise<MonitorResult> {
  const start = Date.now();

  try {
    const isWindows = process.platform === 'win32';
    const cmd = isWindows
      ? `ping -n 1 -w ${timeoutSeconds * 1000} ${hostname}`
      : `ping -c 1 -W ${timeoutSeconds} ${hostname}`;

    const { stdout } = await execAsync(cmd, { timeout: (timeoutSeconds + 5) * 1000 });
    const responseTime = Date.now() - start;

    // Parse response time from ping output
    let pingTime: number | undefined;
    const timeMatch = stdout.match(/time[<=]?(\d+\.?\d*)\s?ms/i);
    if (timeMatch) pingTime = parseFloat(timeMatch[1]);

    return {
      success: true,
      responseTime: pingTime || responseTime,
      technicalDetails: { host: hostname, pingTime },
    };
  } catch (err: any) {
    const responseTime = Date.now() - start;
    const stderr = err.stderr || '';
    const stdout = err.stdout || '';

    if (stdout.includes('Request timeout') || stdout.includes('100% packet loss') || stderr.includes('timeout')) {
      return { success: false, responseTime, errorCode: 'PING_TIMEOUT', errorMessage: `No ping response from ${hostname}` };
    }
    if (err.code === 'ENOTFOUND' || stdout.includes('could not find host') || stdout.includes('Unknown host')) {
      return { success: false, responseTime, errorCode: 'DNS_FAILURE', errorMessage: `Cannot resolve hostname: ${hostname}` };
    }

    // If ping exits non-zero (host unreachable)
    return {
      success: false,
      responseTime,
      errorCode: 'HOST_UNREACHABLE',
      errorMessage: `${hostname} is not responding to ICMP ping`,
      technicalDetails: { exitCode: err.code },
    };
  }
}

export async function checkDns(hostname: string, expectedIp?: string, timeoutSeconds = 10): Promise<MonitorResult> {
  const start = Date.now();

  try {
    const addresses = await Promise.race([
      dnsResolve(hostname),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DNS timeout')), timeoutSeconds * 1000)
      ),
    ]) as string[];

    const responseTime = Date.now() - start;

    if (expectedIp && !addresses.includes(expectedIp)) {
      return {
        success: false,
        responseTime,
        errorCode: 'DNS_MISMATCH',
        errorMessage: `DNS resolved to ${addresses.join(', ')} but expected ${expectedIp}`,
        technicalDetails: { resolved: addresses, expected: expectedIp },
      };
    }

    return {
      success: true,
      responseTime,
      technicalDetails: { resolved: addresses },
    };
  } catch (err: any) {
    return {
      success: false,
      responseTime: Date.now() - start,
      errorCode: err.code || 'DNS_FAILURE',
      errorMessage: err.message,
    };
  }
}

export async function checkNetwork(config: {
  hostname: string;
  protocol: string;
  port?: number | null;
  ports?: number[];
  dnsExpected?: string | null;
  connectionTimeout: number;
  deviceType?: string;
  // SNMP
  snmpVersion?: string;
  snmpCommunity?: string;
  snmpPort?: number | null;
  snmpOids?: string | null;
  // SSH
  sshPort?: number | null;
  sshUsername?: string;
  sshPassword?: string;
  sshCommand?: string;
  sshOs?: string;
  // SSH Jump Host
  jumpHost?: string;
  jumpPort?: number | null;
  jumpUsername?: string;
  jumpPassword?: string;
  jumpOs?: string;
  // Server metrics
  collectMetrics?: boolean;
  cpuAlertThreshold?: number | null;
  memoryAlertThreshold?: number | null;
  storageAlertThreshold?: number | null;
}): Promise<MonitorResult> {
  const protocol = config.protocol.toUpperCase();

  switch (protocol) {
    case 'PING':
      return checkPing(config.hostname, config.connectionTimeout);

    case 'TCP':
      if (!config.port) {
        return { success: false, responseTime: 0, errorCode: 'NO_PORT', errorMessage: 'TCP check requires a port' };
      }
      return checkTcpPort(config.hostname, config.port, config.connectionTimeout);

    case 'DNS':
      return checkDns(config.hostname, config.dnsExpected || undefined, config.connectionTimeout);

    case 'HTTP':
    case 'HTTPS': {
      const url = `${protocol.toLowerCase()}://${config.hostname}${config.port ? ':' + config.port : ''}`;
      const { checkHttpService } = await import('./httpMonitor');
      return checkHttpService({ url, requestTimeout: config.connectionTimeout });
    }

    case 'SNMP': {
      const { checkSnmp } = await import('./snmpMonitor');
      return checkSnmp({
        hostname: config.hostname,
        port: config.snmpPort || 161,
        snmpVersion: config.snmpVersion,
        snmpCommunity: config.snmpCommunity || 'public',
        snmpOids: config.snmpOids,
        connectionTimeout: config.connectionTimeout,
      });
    }

    case 'SSH': {
      const SERVER_TYPES = ['PHYSICAL_SERVER', 'VIRTUAL_SERVER'];
      const isServer = SERVER_TYPES.includes(config.deviceType || '');
      const { checkSsh } = await import('./sshMonitor');
      return checkSsh({
        hostname: config.hostname,
        sshPort: config.sshPort || 22,
        sshUsername: config.sshUsername,
        sshPassword: config.sshPassword,
        sshCommand: config.sshCommand,
        sshOs: config.sshOs,
        connectionTimeout: config.connectionTimeout,
        jumpHost: config.jumpHost,
        jumpPort: config.jumpPort ?? undefined,
        jumpUsername: config.jumpUsername,
        jumpPassword: config.jumpPassword,
        jumpOs: config.jumpOs,
        collectMetrics: config.collectMetrics ?? isServer,
        cpuAlertThreshold: config.cpuAlertThreshold ?? undefined,
        memoryAlertThreshold: config.memoryAlertThreshold ?? undefined,
        storageAlertThreshold: config.storageAlertThreshold ?? undefined,
      });
    }

    default:
      return { success: false, responseTime: 0, errorCode: 'UNSUPPORTED_PROTOCOL', errorMessage: `Protocol ${protocol} not supported` };
  }
}
