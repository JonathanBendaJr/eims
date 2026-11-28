import { MonitorResult } from './httpMonitor';

const DEFAULT_OIDS = ['1.3.6.1.2.1.1.1.0', '1.3.6.1.2.1.1.5.0']; // sysDescr, sysName

export async function checkSnmp(config: {
  hostname: string;
  port?: number;
  snmpVersion?: string;
  snmpCommunity?: string;
  snmpOids?: string | null;
  connectionTimeout: number;
}): Promise<MonitorResult> {
  const start = Date.now();
  let session: any = null;

  try {
    const snmpMod = await import('net-snmp');
    const snmp: any = (snmpMod as any).default ?? snmpMod;

    const version = config.snmpVersion === 'v1' ? snmp.Version1 : snmp.Version2c;
    const community = config.snmpCommunity || 'public';
    const port = config.port || 161;

    let oids: string[] = DEFAULT_OIDS;
    if (config.snmpOids) {
      try { oids = JSON.parse(config.snmpOids); } catch {}
    }

    session = snmp.createSession(config.hostname, community, {
      port,
      version,
      timeout: config.connectionTimeout * 1000,
      retries: 1,
    });

    const varbinds: any[] = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('SNMP timeout')), (config.connectionTimeout + 2) * 1000);
      session.get(oids, (err: any, vbs: any[]) => {
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(vbs);
      });
    });

    const responseTime = Date.now() - start;
    const details: Record<string, string> = {};
    for (const vb of varbinds) {
      if (vb.oid === DEFAULT_OIDS[0]) details.sysDescr = String(vb.value);
      else if (vb.oid === DEFAULT_OIDS[1]) details.sysName = String(vb.value);
      else details[vb.oid] = String(vb.value);
    }

    return { success: true, responseTime, technicalDetails: { ...details, varbindCount: varbinds.length } };
  } catch (err: any) {
    return {
      success: false,
      responseTime: Date.now() - start,
      errorCode: err.code || 'SNMP_ERROR',
      errorMessage: err.message,
    };
  } finally {
    if (session) {
      try { session.close(); } catch {}
    }
  }
}
