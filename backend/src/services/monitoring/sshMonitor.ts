import { MonitorResult, ServerMetrics } from './httpMonitor';
import { checkTcpPort } from './networkMonitor';

// ── Metric collection commands ────────────────────────────────────────────────
// Output format: "CPU=<n> MEM=<n> DISK=<n>"  (integers 0-100)

const LINUX_METRICS_CMD =
  'CPUS=$(nproc 2>/dev/null||grep -c ^processor /proc/cpuinfo 2>/dev/null||echo 1);' +
  'LOAD=$(awk \'{print $1}\' /proc/loadavg);' +
  'MEM=$(awk \'/^MemTotal/{t=$2}/^MemAvailable/{a=$2}END{printf "%d",(t-a)/t*100}\' /proc/meminfo 2>/dev/null||echo 0);' +
  'DISK=$(df / 2>/dev/null|awk \'NR==2{gsub(/%/,"");print $5}\'||echo 0);' +
  'awk -v c="$CPUS" -v l="$LOAD" -v m="$MEM" -v d="$DISK" ' +
  '\'BEGIN{v=l/c*100;if(v>100)v=100;printf "CPU=%.0f MEM=%s DISK=%s",v,m,d}\'';

// Runs via powershell.exe — works whether default SSH shell is cmd.exe or PowerShell
const WINDOWS_METRICS_CMD =
  'powershell.exe -NoProfile -NonInteractive -Command ' +
  '"$c=0;$m=0;$d=0;' +
  'try{$c=[math]::Round((Get-WmiObject Win32_Processor|Measure-Object LoadPercentage -Average).Average,0)}catch{};' +
  'try{$o=Get-WmiObject Win32_OperatingSystem;' +
  '$m=[math]::Round(($o.TotalVisibleMemorySize-$o.FreePhysicalMemory)/$o.TotalVisibleMemorySize*100,0)}catch{};' +
  'try{$lk=Get-WmiObject Win32_LogicalDisk|Where-Object{$_.DriveType -eq 3}|Select-Object -First 1;' +
  '$d=[math]::Round(($lk.Size-$lk.FreeSpace)/$lk.Size*100,0)}catch{};' +
  'Write-Host(\'CPU=\'+$c+\' MEM=\'+$m+\' DISK=\'+$d)"';

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseMetrics(output: string): ServerMetrics {
  const cpu  = parseInt(output.match(/CPU=(\d+)/)?.[1]  ?? 'NaN');
  const mem  = parseInt(output.match(/MEM=(\d+)/)?.[1]  ?? 'NaN');
  const disk = parseInt(output.match(/DISK=(\d+)/)?.[1] ?? 'NaN');
  return {
    cpuPercent:     isNaN(cpu)  ? undefined : Math.min(100, Math.max(0, cpu)),
    memoryPercent:  isNaN(mem)  ? undefined : Math.min(100, Math.max(0, mem)),
    storagePercent: isNaN(disk) ? undefined : Math.min(100, Math.max(0, disk)),
  };
}

interface SshConfig {
  hostname: string;
  sshPort?: number;
  sshUsername?: string;
  sshPassword?: string;
  sshCommand?: string;
  sshOs?: string;          // LINUX | WINDOWS
  connectionTimeout: number;
  jumpHost?: string;
  jumpPort?: number;
  jumpUsername?: string;
  jumpPassword?: string;
  jumpOs?: string;
  // Server metrics
  collectMetrics?: boolean;
  cpuAlertThreshold?: number;
  memoryAlertThreshold?: number;
  storageAlertThreshold?: number;
}

async function getSshClient(): Promise<any> {
  const sshMod = await import('ssh2');
  return (sshMod as any).default?.Client ?? (sshMod as any).Client;
}

// Wide algorithm set — required for Windows Server OpenSSH compatibility
const SSH_ALGORITHMS = {
  kex: [
    'curve25519-sha256',
    'ecdh-sha2-nistp256',
    'ecdh-sha2-nistp384',
    'ecdh-sha2-nistp521',
    'diffie-hellman-group14-sha256',
    'diffie-hellman-group16-sha512',
    'diffie-hellman-group-exchange-sha256',
    'diffie-hellman-group14-sha1',
    'diffie-hellman-group-exchange-sha1',
  ],
  cipher: [
    'aes128-gcm',
    'aes256-gcm',
    'aes128-ctr',
    'aes192-ctr',
    'aes256-ctr',
    'aes128-cbc',
    'aes256-cbc',
  ],
  serverHostKey: [
    'rsa-sha2-512',
    'rsa-sha2-256',
    'ssh-rsa',
    'ecdsa-sha2-nistp256',
    'ecdsa-sha2-nistp384',
    'ssh-ed25519',
  ],
  hmac: [
    'hmac-sha2-256',
    'hmac-sha2-512',
    'hmac-sha1',
    'hmac-sha1-96',
  ],
};

function connectClient(SshClient: any, opts: object): { client: any; promise: Promise<any> } {
  const client = new SshClient();
  const promise = new Promise((resolve, reject) => {
    client.on('ready', () => resolve(client));
    client.on('error', reject);
    client.connect({
      tryKeyboard: false,
      keepaliveInterval: 0,
      algorithms: SSH_ALGORITHMS,
      ...opts,
    });
  });
  return { client, promise };
}

function runOnClient(
  client: any,
  config: SshConfig,
  hostname: string,
  port: number,
  start: number,
): Promise<MonitorResult> {
  return new Promise((resolve) => {
    // Simple connectivity — no command needed
    if (!config.collectMetrics && !config.sshCommand) {
      client.end();
      resolve({
        success: true,
        responseTime: Date.now() - start,
        technicalDetails: { host: hostname, port, user: config.sshUsername },
      });
      return;
    }

    const isWindows = config.sshOs === 'WINDOWS';
    const cmd = config.collectMetrics
      ? (isWindows ? WINDOWS_METRICS_CMD : LINUX_METRICS_CMD)
      : config.sshCommand!;

    // Per-command timeout (2× connection timeout)
    const cmdTimer = setTimeout(() => {
      try { client.destroy(); } catch {}
      resolve({
        success: true,          // connection worked; just metrics collection timed out
        responseTime: Date.now() - start,
        technicalDetails: { host: hostname, port, user: config.sshUsername, note: 'Metrics collection timed out' },
      });
    }, config.connectionTimeout * 2000);

    client.exec(cmd, (err: any, stream: any) => {
      if (err) {
        clearTimeout(cmdTimer);
        client.end();
        resolve({
          success: false,
          responseTime: Date.now() - start,
          errorCode: 'SSH_EXEC_ERROR',
          errorMessage: err.message,
        });
        return;
      }

      let stdout = '';
      stream.on('data', (d: Buffer) => { stdout += d.toString(); });
      stream.stderr.on('data', () => {});
      stream.on('close', () => {
        clearTimeout(cmdTimer);
        client.end();

        if (config.collectMetrics) {
          const metrics = parseMetrics(stdout);
          const breaches: string[] = [];

          if (config.cpuAlertThreshold    != null && metrics.cpuPercent     != null && metrics.cpuPercent     >= config.cpuAlertThreshold)    breaches.push(`CPU ${metrics.cpuPercent}% ≥ ${config.cpuAlertThreshold}%`);
          if (config.memoryAlertThreshold != null && metrics.memoryPercent  != null && metrics.memoryPercent  >= config.memoryAlertThreshold)  breaches.push(`Memory ${metrics.memoryPercent}% ≥ ${config.memoryAlertThreshold}%`);
          if (config.storageAlertThreshold != null && metrics.storagePercent != null && metrics.storagePercent >= config.storageAlertThreshold) breaches.push(`Storage ${metrics.storagePercent}% ≥ ${config.storageAlertThreshold}%`);

          const degraded = breaches.length > 0;
          resolve({
            success: true,
            degraded,
            responseTime: Date.now() - start,
            serverMetrics: metrics,
            technicalDetails: {
              host: hostname, port, user: config.sshUsername,
              serverMetrics: metrics,
              ...(degraded && { thresholdBreaches: breaches }),
            },
          });
        } else {
          resolve({
            success: true,
            responseTime: Date.now() - start,
            technicalDetails: { host: hostname, port, user: config.sshUsername, commandOutput: stdout.slice(0, 500) },
          });
        }
      });
    });
  });
}

// ── Public entry point ────────────────────────────────────────────────────────

export async function checkSsh(config: SshConfig): Promise<MonitorResult> {
  const port = config.sshPort || 22;

  // No credentials — TCP port check only
  if (!config.sshUsername || !config.sshPassword) {
    const result = await checkTcpPort(config.hostname, port, config.connectionTimeout);
    return { ...result, technicalDetails: { ...result.technicalDetails, note: 'TCP port check only (no SSH credentials provided)' } };
  }

  const start = Date.now();
  const timeoutMs = config.connectionTimeout * 1000;
  let jumpClient: any = null;
  let targetClient: any = null;

  try {
    const SshClient = await getSshClient();

    // ── Jump host path ────────────────────────────────────────────────────────
    if (config.jumpHost) {
      const jumpPort = config.jumpPort || 22;

      // 1. Connect to jump host
      const { client: jc, promise: jumpReady } = connectClient(SshClient, {
        host: config.jumpHost,
        port: jumpPort,
        username: config.jumpUsername || config.sshUsername,
        password: config.jumpPassword || config.sshPassword,
        readyTimeout: timeoutMs,
        hostVerifier: () => true,
      });
      jumpClient = jc;

      await Promise.race([
        jumpReady,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Jump host connection timed out')), timeoutMs)),
      ]);

      // 2. Open TCP tunnel: jump host → target
      const stream: any = await new Promise((resolve, reject) => {
        jumpClient.forwardOut('127.0.0.1', 0, config.hostname, port, (err: any, s: any) => {
          if (err) reject(err); else resolve(s);
        });
      });

      // 3. Connect target over that stream
      const { client: tc, promise: targetReady } = connectClient(SshClient, {
        sock: stream,
        username: config.sshUsername,
        password: config.sshPassword,
        readyTimeout: timeoutMs,
        hostVerifier: () => true,
      });
      targetClient = tc;

      await Promise.race([
        targetReady,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Target connection through jump host timed out')), timeoutMs)),
      ]);

      const result = await runOnClient(targetClient, config, config.hostname, port, start);
      return { ...result, technicalDetails: { ...result.technicalDetails, via: config.jumpHost } };
    }

    // ── Direct path ───────────────────────────────────────────────────────────
    const { client: tc, promise: ready } = connectClient(SshClient, {
      host: config.hostname,
      port,
      username: config.sshUsername,
      password: config.sshPassword,
      readyTimeout: timeoutMs,
      hostVerifier: () => true,
    });
    targetClient = tc;

    await Promise.race([
      ready,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`SSH connection to ${config.hostname}:${port} timed out`)), timeoutMs)),
    ]);

    return await runOnClient(targetClient, config, config.hostname, port, start);

  } catch (err: any) {
    return {
      success: false,
      responseTime: Date.now() - start,
      errorCode: err.code || 'SSH_ERROR',
      errorMessage: err.message,
    };
  } finally {
    try { targetClient?.destroy(); } catch {}
    try { jumpClient?.destroy(); } catch {}
  }
}
