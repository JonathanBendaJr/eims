import { MonitorResult } from './httpMonitor';
import logger from '../../utils/logger';

async function checkMssql(config: { hostname: string; port: number; databaseName: string; username: string; password: string; connectionTimeout: number }): Promise<MonitorResult> {
  const start = Date.now();
  let pool: any = null;
  try {
    // Dynamic import to avoid loading mssql at startup if not configured
    const mssqlMod = await import('mssql');
    // mssql v9+ removed the top-level connect() shorthand; use ConnectionPool directly
    const mssql: any = (mssqlMod as any).default ?? mssqlMod;

    // Support "HOST\INSTANCE" notation for named SQL Server instances.
    // Named instances use dynamic ports (SQL Browser), so omit the port
    // when an instance name is present — tedious resolves it automatically.
    const [serverHost, instanceName] = config.hostname.split('\\');
    const cfg: any = {
      server: serverHost,
      database: config.databaseName,
      user: config.username,
      password: config.password,
      options: {
        encrypt: false,
        trustServerCertificate: true,
        enableArithAbort: true,
        ...(instanceName ? { instanceName } : {}),
      },
      connectionTimeout: config.connectionTimeout * 1000,
      requestTimeout: config.connectionTimeout * 1000,
    };
    // Only set port for default instances; named instances resolve via SQL Browser
    if (!instanceName) cfg.port = config.port;

    pool = new mssql.ConnectionPool(cfg);
    await pool.connect();
    const result = await pool.request().query('SELECT 1 AS alive, @@VERSION AS version, @@SERVERNAME AS serverName');
    const responseTime = Date.now() - start;

    return {
      success: true,
      responseTime,
      technicalDetails: {
        serverName: result.recordset[0]?.serverName,
        version: result.recordset[0]?.version?.split('\n')[0],
      },
    };
  } catch (err: any) {
    const responseTime = Date.now() - start;
    return {
      success: false,
      responseTime,
      errorCode: err.code || 'DB_CONNECTION_FAILED',
      errorMessage: err.message,
      technicalDetails: { code: err.code, originalError: err.originalError?.message },
    };
  } finally {
    if (pool) {
      try { await pool.close(); } catch {}
    }
  }
}

async function checkMysql(config: { hostname: string; port: number; databaseName: string; username: string; password: string; connectionTimeout: number }): Promise<MonitorResult> {
  const start = Date.now();
  let connection: any = null;
  try {
    const mysql = await import('mysql2/promise');
    connection = await (mysql as any).createConnection({
      host: config.hostname,
      port: config.port,
      database: config.databaseName,
      user: config.username,
      password: config.password,
      connectTimeout: config.connectionTimeout * 1000,
    });
    await connection.query('SELECT 1 AS alive');
    const [[rows]] = await connection.query('SELECT VERSION() AS version') as any;
    const responseTime = Date.now() - start;

    return {
      success: true,
      responseTime,
      technicalDetails: { version: rows?.version },
    };
  } catch (err: any) {
    const responseTime = Date.now() - start;
    return {
      success: false,
      responseTime,
      errorCode: err.code || 'DB_CONNECTION_FAILED',
      errorMessage: err.message,
    };
  } finally {
    if (connection) {
      try { await connection.end(); } catch {}
    }
  }
}

async function checkPostgresql(config: { hostname: string; port: number; databaseName: string; username: string; password: string; connectionTimeout: number }): Promise<MonitorResult> {
  const start = Date.now();
  let client: any = null;
  try {
    const { Client } = await import('pg');
    client = new Client({
      host: config.hostname,
      port: config.port,
      database: config.databaseName,
      user: config.username,
      password: config.password,
      connectionTimeoutMillis: config.connectionTimeout * 1000,
      query_timeout: config.connectionTimeout * 1000,
    });

    await client.connect();
    const result = await client.query('SELECT 1 AS alive, version() AS version');
    const responseTime = Date.now() - start;

    return {
      success: true,
      responseTime,
      technicalDetails: { version: result.rows[0]?.version?.split(' ')[0] + ' ' + result.rows[0]?.version?.split(' ')[1] },
    };
  } catch (err: any) {
    const responseTime = Date.now() - start;
    return {
      success: false,
      responseTime,
      errorCode: err.code || 'DB_CONNECTION_FAILED',
      errorMessage: err.message,
    };
  } finally {
    if (client) {
      try { await client.end(); } catch {}
    }
  }
}

async function checkOracle(config: { hostname: string; port: number; databaseName: string; username: string; password: string; connectionTimeout: number; oracleConnType?: string }): Promise<MonitorResult> {
  const start = Date.now();
  let connection: any = null;
  try {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore – oracledb has no bundled types in this version
    const oracledb = await import('oracledb');
    const odb: any = (oracledb as any).default ?? oracledb;
    // Use thin mode (no Oracle Instant Client required, oracledb v6+)
    if (!odb.thin) {
      try { odb.initOracleClient(); } catch {}
    }
    // SID requires TNS descriptor; Service Name uses EZConnect slash notation
    const connectString = config.oracleConnType === 'SERVICE_NAME'
      ? `${config.hostname}:${config.port}/${config.databaseName}`
      : `(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=${config.hostname})(PORT=${config.port}))(CONNECT_DATA=(SID=${config.databaseName})))`;

    connection = await odb.getConnection({
      user: config.username,
      password: config.password,
      connectString,
    });

    const result = await connection.execute('SELECT 1 FROM DUAL');
    const responseTime = Date.now() - start;

    return {
      success: true,
      responseTime,
      technicalDetails: { rows: result.rows?.length },
    };
  } catch (err: any) {
    const responseTime = Date.now() - start;
    return {
      success: false,
      responseTime,
      errorCode: err.code?.toString() || 'DB_CONNECTION_FAILED',
      errorMessage: err.message,
    };
  } finally {
    if (connection) {
      try { await connection.close(); } catch {}
    }
  }
}

export async function checkDatabase(config: {
  dbType: string;
  hostname: string;
  port: number;
  databaseName: string;
  username: string;
  password: string;
  connectionTimeout: number;
  oracleConnType?: string;
}): Promise<MonitorResult> {
  try {
    switch (config.dbType.toUpperCase()) {
      case 'MSSQL':
        return await checkMssql(config);
      case 'MYSQL':
        return await checkMysql(config);
      case 'POSTGRESQL':
        return await checkPostgresql(config);
      case 'ORACLE':
        return await checkOracle(config);
      default:
        return { success: false, responseTime: 0, errorCode: 'UNSUPPORTED_DB', errorMessage: `Unsupported database type: ${config.dbType}` };
    }
  } catch (err: any) {
    logger.error('Database monitor error', { error: err.message, dbType: config.dbType, hostname: config.hostname });
    return {
      success: false,
      responseTime: 0,
      errorCode: 'DRIVER_ERROR',
      errorMessage: err.message || 'Database driver not available',
      technicalDetails: { hint: `Install the driver for ${config.dbType}` },
    };
  }
}
