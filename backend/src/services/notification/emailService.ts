import nodemailer from 'nodemailer';
import prisma from '../../config/database';
import { decryptPassword } from '../../utils/encryption';
import { env } from '../../config/env';
import logger from '../../utils/logger';

function parseEmailList(value: string | null | undefined): string[] {
  if (!value || !value.trim()) return [];
  // Try JSON array first (["a@b.com","c@d.com"]), then fall back to comma-separated plain text
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter(Boolean);
  } catch {}
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} seconds`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h} hour(s) ${m} minute(s)`;
}

function formatDateTime(date: Date | null): string {
  if (!date) return 'N/A';
  return new Date(date).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

async function getTransporter() {
  // Try to load SMTP config from database first
  const dbConfig = await prisma.emailConfig.findFirst({ where: { isActive: true } });

  if (dbConfig) {
    let smtpPass = '';
    if (dbConfig.smtpPassEncrypted && dbConfig.smtpPassIv && dbConfig.smtpPassTag) {
      try {
        smtpPass = decryptPassword(dbConfig.smtpPassEncrypted, dbConfig.smtpPassIv, dbConfig.smtpPassTag);
      } catch {}
    }

    const port = dbConfig.smtpPort;
    const secure = dbConfig.smtpSecure;
    return {
      transporter: nodemailer.createTransport({
        host: dbConfig.smtpHost,
        port,
        secure,
        ...(port === 587 ? { requireTLS: true } : {}),
        auth: dbConfig.smtpUser && smtpPass ? { user: dbConfig.smtpUser, pass: smtpPass } : undefined,
        connectionTimeout: 15000,
        greetingTimeout: 10000,
        tls: { rejectUnauthorized: false },
      }),
      fromEmail: dbConfig.fromEmail,
      fromName: dbConfig.fromName,
      defaultCc: parseEmailList(dbConfig.defaultCc),
      defaultBcc: parseEmailList(dbConfig.defaultBcc),
    };
  }

  // Fall back to env config
  if (!env.SMTP_HOST) return null;

  return {
    transporter: nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    }),
    fromEmail: env.SMTP_FROM_EMAIL,
    fromName: env.SMTP_FROM_NAME,
    defaultCc: [] as string[],
    defaultBcc: [] as string[],
  };
}

async function sendEmail(options: { to: string[]; cc?: string[]; bcc?: string[]; subject: string; html: string; text?: string }): Promise<{ success: boolean; error?: string }> {
  const smtp = await getTransporter();
  if (!smtp) {
    logger.warn('No SMTP configuration available, email not sent', { subject: options.subject });
    return { success: false, error: 'No SMTP configuration' };
  }

  const { transporter, fromEmail, fromName, defaultCc, defaultBcc } = smtp;

  const MAX_RETRIES = 3;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: options.to.join(', '),
        cc: [...(options.cc || []), ...defaultCc].join(', ') || undefined,
        bcc: [...(options.bcc || []), ...defaultBcc].join(', ') || undefined,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });
      return { success: true };
    } catch (err: any) {
      logger.warn(`Email send attempt ${attempt} failed`, { error: err.message });
      if (attempt === MAX_RETRIES) return { success: false, error: err.message };
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  return { success: false, error: 'Max retries exceeded' };
}

function getTypeLabel(resourceType: string): string {
  const labels: Record<string, string> = {
    WEB_SERVICE: 'Web Service / Application',
    DATABASE: 'Database',
    NETWORK_DEVICE: 'Network Device / Server',
    SERVER: 'Server',
  };
  return labels[resourceType] || resourceType;
}

function buildHostDisplay(resource: any): string {
  if (resource.serviceConfig?.url) return resource.serviceConfig.url;
  if (resource.databaseConfig) return `${resource.databaseConfig.hostname}:${resource.databaseConfig.port}`;
  if (resource.networkConfig) return resource.networkConfig.hostname || resource.networkConfig.ipAddress || '';
  return 'N/A';
}

export async function sendWelcomeEmail(params: {
  fullName: string;
  email: string;
  password: string;
  roles: string[];
  teamName?: string;
  teamRole?: string;
  createdByName: string;
}): Promise<void> {
  const { fullName, email, password, roles, teamName, teamRole, createdByName } = params;
  const appUrl = env.FRONTEND_URL || 'http://localhost:5173';

  const rolesHtml = roles.length
    ? roles.map((r) => `<span style="display:inline-block;background:#dbeafe;color:#1e40af;padding:2px 10px;border-radius:12px;font-size:12px;font-weight:600;margin:2px 3px 2px 0">${r}</span>`).join('')
    : '<span style="color:#94a3b8;font-size:13px;">No roles assigned</span>';

  const teamRow = teamName
    ? `<tr>
        <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;font-weight:600;font-size:13px;width:160px">Team</td>
        <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b">${teamName}</td>
      </tr>
      <tr>
        <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;font-weight:600;font-size:13px">Team Role</td>
        <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b">${teamRole === 'LEAD' ? 'Team Lead' : 'Member'}</td>
      </tr>`
    : '';

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
<div style="max-width:580px;margin:32px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08)">

  <!-- Header -->
  <div style="background:linear-gradient(135deg,#1e40af 0%,#1d4ed8 100%);padding:32px 36px">
    <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px">Welcome to EIMS</h1>
    <p style="margin:6px 0 0;color:#bfdbfe;font-size:14px">Enterprise Infrastructure Monitoring System</p>
  </div>

  <!-- Body -->
  <div style="padding:32px 36px">
    <p style="margin:0 0 20px;font-size:15px;color:#1e293b">Hi <strong>${fullName}</strong>,</p>
    <p style="margin:0 0 24px;font-size:14px;color:#475569;line-height:1.6">
      Your account has been created by <strong>${createdByName}</strong>. Below are your login credentials and account details.
      You will be required to change your password upon first login.
    </p>

    <!-- Credentials box -->
    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:20px 24px;margin-bottom:24px">
      <p style="margin:0 0 14px;font-size:12px;font-weight:700;text-transform:uppercase;color:#94a3b8;letter-spacing:0.8px">Login Credentials</p>
      <table style="width:100%;border-collapse:collapse">
        <tr>
          <td style="padding:8px 0;color:#64748b;font-weight:600;font-size:13px;width:120px">Email</td>
          <td style="padding:8px 0;font-size:13px;color:#1e293b;font-family:monospace">${email}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#64748b;font-weight:600;font-size:13px">Password</td>
          <td style="padding:8px 0;font-size:13px;font-family:monospace;color:#dc2626;font-weight:700">${password}</td>
        </tr>
      </table>
    </div>

    <!-- Account details -->
    <div style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;margin-bottom:24px">
      <div style="background:#f8fafc;padding:10px 16px;border-bottom:1px solid #e2e8f0">
        <span style="font-size:12px;font-weight:700;text-transform:uppercase;color:#94a3b8;letter-spacing:0.8px">Account Details</span>
      </div>
      <table style="width:100%;border-collapse:collapse;padding:0 8px">
        <tr>
          <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;font-weight:600;font-size:13px;width:160px">Full Name</td>
          <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b">${fullName}</td>
        </tr>
        <tr>
          <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;color:#64748b;font-weight:600;font-size:13px">Email Address</td>
          <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#1e293b">${email}</td>
        </tr>
        <tr>
          <td style="padding:9px 8px;${teamName ? 'border-bottom:1px solid #f1f5f9;' : ''}color:#64748b;font-weight:600;font-size:13px">System Role(s)</td>
          <td style="padding:9px 8px;${teamName ? 'border-bottom:1px solid #f1f5f9;' : ''}">${rolesHtml}</td>
        </tr>
        ${teamRow}
      </table>
    </div>

    <!-- Warning -->
    <div style="background:#fffbeb;border:1px solid #fcd34d;border-radius:8px;padding:14px 18px;margin-bottom:24px;display:flex;align-items:flex-start;gap:12px">
      <span style="font-size:18px;line-height:1">&#9888;</span>
      <div>
        <p style="margin:0;font-size:13px;color:#92400e;font-weight:600">Password Change Required</p>
        <p style="margin:4px 0 0;font-size:13px;color:#78350f;line-height:1.5">
          You will be prompted to change your password immediately after your first login.
          Please keep your credentials confidential and do not share them.
        </p>
      </div>
    </div>

    <!-- Login button -->
    <div style="text-align:center;margin:28px 0 8px">
      <a href="${appUrl}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:14px;font-weight:600;letter-spacing:0.2px">
        Log In to EIMS &rarr;
      </a>
      <p style="margin:10px 0 0;font-size:12px;color:#94a3b8">Or copy this link: <a href="${appUrl}" style="color:#3b82f6">${appUrl}</a></p>
    </div>

    <p style="margin:20px 0 0;font-size:14px;color:#475569">If you have any issues accessing your account, please contact your system administrator.</p>
  </div>

  <!-- Footer -->
  <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 36px;text-align:center">
    <p style="margin:0;font-size:12px;color:#94a3b8">
      This is an automated message from <strong>Enterprise Infrastructure Monitoring System (EIMS)</strong>.<br>
      Please do not reply to this email.
    </p>
  </div>
</div>
</body>
</html>`;

  const result = await sendEmail({
    to: [email],
    subject: 'Your EIMS Account Has Been Created',
    html,
    text: `Welcome to EIMS, ${fullName}!\n\nYour account credentials:\nEmail: ${email}\nPassword: ${password}\n\nYou must change your password on first login.\n\nAccount details:\nSystem Roles: ${roles.join(', ') || 'None'}${teamName ? `\nTeam: ${teamName}\nTeam Role: ${teamRole}` : ''}\n\nLog in here: ${appUrl}`,
  });

  if (!result.success) {
    logger.warn('Failed to send welcome email', { email, error: result.error });
  }
}

export async function sendPasswordResetEmail(params: {
  fullName: string;
  email: string;
  newPassword: string;
  resetByName: string;
}): Promise<void> {
  const { fullName, email, newPassword, resetByName } = params;
  const appUrl = env.FRONTEND_URL || 'http://localhost:5173';

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif">
<div style="max-width:520px;margin:32px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,0.08)">

  <div style="background:linear-gradient(135deg,#b45309 0%,#d97706 100%);padding:28px 32px">
    <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700">Password Reset — EIMS</h1>
    <p style="margin:5px 0 0;color:#fde68a;font-size:13px">Enterprise Infrastructure Monitoring System</p>
  </div>

  <div style="padding:28px 32px">
    <p style="margin:0 0 16px;font-size:15px;color:#1e293b">Hi <strong>${fullName}</strong>,</p>
    <p style="margin:0 0 20px;font-size:14px;color:#475569;line-height:1.6">
      Your EIMS account password has been reset by <strong>${resetByName}</strong>. Use the temporary password below to log in.
      You will be required to set a new password immediately after logging in.
    </p>

    <div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;padding:18px 22px;margin-bottom:22px">
      <table style="width:100%;border-collapse:collapse">
        <tr>
          <td style="padding:7px 0;color:#78350f;font-weight:600;font-size:13px;width:140px">Email</td>
          <td style="padding:7px 0;font-size:13px;color:#1e293b;font-family:monospace">${email}</td>
        </tr>
        <tr>
          <td style="padding:7px 0;color:#78350f;font-weight:600;font-size:13px">New Password</td>
          <td style="padding:7px 0;font-size:14px;font-family:monospace;color:#dc2626;font-weight:700">${newPassword}</td>
        </tr>
      </table>
    </div>

    <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:8px;padding:14px 18px">
      <p style="margin:0;font-size:13px;color:#9f1239;font-weight:600">&#9888; Action Required</p>
      <p style="margin:4px 0 0;font-size:13px;color:#be123c;line-height:1.5">
        This password is temporary. You must change it immediately after login.
        Do not share this email with anyone.
      </p>
    </div>

    <!-- Login button -->
    <div style="text-align:center;margin:24px 0 8px">
      <a href="${appUrl}" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;padding:12px 32px;border-radius:8px;font-size:14px;font-weight:600;letter-spacing:0.2px">
        Log In &amp; Change Password &rarr;
      </a>
      <p style="margin:10px 0 0;font-size:12px;color:#94a3b8">Or copy this link: <a href="${appUrl}" style="color:#3b82f6">${appUrl}</a></p>
    </div>
  </div>

  <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 32px;text-align:center">
    <p style="margin:0;font-size:12px;color:#94a3b8">Automated message from <strong>EIMS</strong>. Do not reply.</p>
  </div>
</div>
</body>
</html>`;

  const result = await sendEmail({
    to: [email],
    subject: 'Your EIMS Password Has Been Reset',
    html,
    text: `Hi ${fullName},\n\nYour EIMS password was reset by ${resetByName}.\n\nEmail: ${email}\nTemporary Password: ${newPassword}\n\nYou must change this password immediately after login.\n\nLog in here: ${appUrl}`,
  });

  if (!result.success) {
    logger.warn('Failed to send password reset email', { email, error: result.error });
  }
}

export async function sendFailureNotification(params: {
  incident: any;
  resource: any;
  checkResult: any;
  totalAttempts: number;
  recipients: string[];
}) {
  const { incident, resource, checkResult, totalAttempts, recipients } = params;

  const isDb = resource.resourceType === 'DATABASE';
  const subjectPrefix = resource.criticality === 'CRITICAL' ? '[CRITICAL ALERT]' : '[ALERT]';
  const subjectAction = isDb ? 'DATABASE CONNECTION FAILURE' : 'SERVICE UNAVAILABLE';
  const subject = `${subjectPrefix} ${subjectAction} - ${resource.name}`;

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: Arial, sans-serif; color: #333; background: #f5f5f5; margin: 0; padding: 0; }
  .container { max-width: 700px; margin: 20px auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
  .header { background: #c0392b; color: white; padding: 20px 30px; }
  .header h1 { margin: 0; font-size: 20px; }
  .header p { margin: 5px 0 0; opacity: 0.9; font-size: 14px; }
  .body { padding: 25px 30px; }
  .alert-badge { background: #c0392b; color: white; padding: 6px 14px; border-radius: 20px; font-size: 12px; font-weight: bold; display: inline-block; margin-bottom: 15px; }
  .section { margin-bottom: 20px; }
  .section-title { font-size: 13px; font-weight: bold; text-transform: uppercase; color: #777; border-bottom: 1px solid #eee; padding-bottom: 5px; margin-bottom: 10px; letter-spacing: 0.5px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 7px 5px; font-size: 14px; }
  td:first-child { font-weight: bold; color: #555; width: 220px; }
  .error-box { background: #fff5f5; border-left: 4px solid #c0392b; padding: 12px 15px; border-radius: 0 4px 4px 0; font-family: monospace; font-size: 13px; word-break: break-word; }
  .action-box { background: #fff9e6; border: 1px solid #f0d050; border-radius: 6px; padding: 15px; }
  .footer { background: #f5f5f5; padding: 15px 30px; font-size: 12px; color: #888; text-align: center; border-top: 1px solid #eee; }
  .criticality-critical { color: #c0392b; font-weight: bold; }
  .criticality-high { color: #e67e22; font-weight: bold; }
  .criticality-medium { color: #f39c12; }
  .criticality-low { color: #27ae60; }
</style></head>
<body>
<div class="container">
  <div class="header">
    <h1>&#9888; Infrastructure Alert</h1>
    <p>${subject}</p>
  </div>
  <div class="body">
    <div class="alert-badge">&#128308; ${incident.severity} SEVERITY</div>
    <p>Dear ${resource.responsibleName || 'Administrator'},</p>
    <p>The <strong>Enterprise Infrastructure Monitoring System</strong> has detected a failure involving the following monitored resource.</p>

    <div class="section">
      <div class="section-title">Resource Information</div>
      <table>
        <tr><td>Resource Name</td><td>${resource.name}</td></tr>
        <tr><td>Resource Type</td><td>${getTypeLabel(resource.resourceType)}</td></tr>
        <tr><td>Host / URL</td><td>${buildHostDisplay(resource)}</td></tr>
        ${resource.databaseConfig ? `<tr><td>Database Name</td><td>${resource.databaseConfig.databaseName}</td></tr>` : ''}
        <tr><td>Responsible Person</td><td>${resource.responsibleName}</td></tr>
        <tr><td>Criticality</td><td class="criticality-${resource.criticality?.toLowerCase()}">${resource.criticality}</td></tr>
        <tr><td>Incident Number</td><td>${incident.incidentNumber}</td></tr>
      </table>
    </div>

    <div class="section">
      <div class="section-title">Monitoring Details</div>
      <table>
        <tr><td>Detection Date &amp; Time</td><td>${formatDateTime(incident.detectedAt)}</td></tr>
        <tr><td>Last Successful Check</td><td>${formatDateTime(resource.lastSuccessAt)}</td></tr>
        <tr><td>Configured Retry Attempts</td><td>${(resource.monitoringConfig?.retryAttempts || 3)}</td></tr>
        <tr><td>Total Attempts Made</td><td>${totalAttempts}</td></tr>
        <tr><td>Connection Timeout</td><td>${resource.monitoringConfig?.connectionTimeout || 30} seconds</td></tr>
        <tr><td>Response Time</td><td>${checkResult.responseTime ? checkResult.responseTime + ' ms' : 'N/A'}</td></tr>
      </table>
    </div>

    <div class="section">
      <div class="section-title">Error Information</div>
      <div class="error-box">
        <strong>Error Code:</strong> ${checkResult.errorCode || 'UNKNOWN'}<br>
        <strong>Error Message:</strong> ${checkResult.errorMessage || 'No error message available'}<br>
        ${checkResult.technicalDetails ? `<strong>Technical Details:</strong> ${JSON.stringify(checkResult.technicalDetails, null, 2)}` : ''}
      </div>
    </div>

    <div class="action-box">
      <strong>&#128073; Action Required</strong><br>
      Please investigate the reported issue and restore the affected resource as soon as possible.
      This incident has been logged in the EIMS system as <strong>${incident.incidentNumber}</strong>.
    </div>
  </div>
  <div class="footer">
    This is an automated notification generated by the <strong>Enterprise Infrastructure Monitoring System (EIMS)</strong>.<br>
    Please do not reply to this email. Log in to the EIMS dashboard to manage this incident.
  </div>
</div>
</body>
</html>`;

  const result = await sendEmail({ to: recipients, subject, html });

  // Log notification
  for (const recipient of recipients) {
    await prisma.notificationLog.create({
      data: {
        incidentId: incident.id,
        resourceId: resource.id,
        recipientEmail: recipient,
        subject,
        bodyPreview: `Failure notification for ${resource.name}`,
        notifType: 'FAILURE',
        status: result.success ? 'SENT' : 'FAILED',
        sentAt: result.success ? new Date() : null,
        failedAt: result.success ? null : new Date(),
        errorMessage: result.error,
      },
    });
  }

  if (result.success) {
    await prisma.incident.update({
      where: { id: incident.id },
      data: { notificationSentAt: new Date() },
    });
  }

  return result;
}

export async function sendRecoveryNotification(params: {
  incident: any;
  resource: any;
  checkResult: any;
  recipients: string[];
}) {
  const { incident, resource, checkResult, recipients } = params;

  const downtimeDuration = formatDuration(incident.totalDowntimeSeconds || 0);
  const subject = `[RECOVERED] ${resource.name} IS BACK ONLINE`;

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>
  body { font-family: Arial, sans-serif; color: #333; background: #f5f5f5; margin: 0; padding: 0; }
  .container { max-width: 700px; margin: 20px auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
  .header { background: #27ae60; color: white; padding: 20px 30px; }
  .header h1 { margin: 0; font-size: 20px; }
  .body { padding: 25px 30px; }
  .section-title { font-size: 13px; font-weight: bold; text-transform: uppercase; color: #777; border-bottom: 1px solid #eee; padding-bottom: 5px; margin-bottom: 10px; letter-spacing: 0.5px; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 7px 5px; font-size: 14px; }
  td:first-child { font-weight: bold; color: #555; width: 220px; }
  .status-badge { background: #27ae60; color: white; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: bold; }
  .footer { background: #f5f5f5; padding: 15px 30px; font-size: 12px; color: #888; text-align: center; border-top: 1px solid #eee; }
</style></head>
<body>
<div class="container">
  <div class="header">
    <h1>&#10003; Service Recovered</h1>
    <p>${subject}</p>
  </div>
  <div class="body">
    <p>Dear ${resource.responsibleName || 'Administrator'},</p>
    <p>The monitored resource <strong>${resource.name}</strong> has recovered and is now operational.</p>

    <div class="section-title" style="margin-top:20px;">Recovery Details</div>
    <table>
      <tr><td>Resource Name</td><td>${resource.name}</td></tr>
      <tr><td>Resource Type</td><td>${getTypeLabel(resource.resourceType)}</td></tr>
      <tr><td>Current Status</td><td><span class="status-badge">&#128994; ONLINE</span></td></tr>
      <tr><td>Recovery Time</td><td>${formatDateTime(new Date())}</td></tr>
      <tr><td>Total Downtime</td><td>${downtimeDuration}</td></tr>
      <tr><td>Original Detection</td><td>${formatDateTime(incident.detectedAt)}</td></tr>
      <tr><td>Last Error</td><td>${incident.errorMessage || 'N/A'}</td></tr>
      <tr><td>Failed Attempts</td><td>${incident.failedAttempts}</td></tr>
      <tr><td>Incident Number</td><td>${incident.incidentNumber}</td></tr>
      <tr><td>Response Time</td><td>${checkResult.responseTime ? checkResult.responseTime + ' ms' : 'N/A'}</td></tr>
    </table>

    <p style="margin-top:20px;color:#27ae60;font-weight:bold;">&#10004; No further action is required. This incident has been automatically closed.</p>
  </div>
  <div class="footer">
    Automated recovery notification from <strong>Enterprise Infrastructure Monitoring System (EIMS)</strong>
  </div>
</div>
</body>
</html>`;

  const result = await sendEmail({ to: recipients, subject, html });

  for (const recipient of recipients) {
    await prisma.notificationLog.create({
      data: {
        incidentId: incident.id,
        resourceId: resource.id,
        recipientEmail: recipient,
        subject,
        bodyPreview: `Recovery notification for ${resource.name}`,
        notifType: 'RECOVERY',
        status: result.success ? 'SENT' : 'FAILED',
        sentAt: result.success ? new Date() : null,
        failedAt: result.success ? null : new Date(),
        errorMessage: result.error,
      },
    });
  }

  return result;
}

export async function sendEscalationEmail(
  resource: any,
  incident: any,
  teamLeads: Array<{ email: string; fullName: string }>,
  downMinutes: number,
): Promise<void> {
  const recipients = teamLeads.map((l) => l.email);
  if (recipients.length === 0) return;

  const subject = `[ESCALATION] ${resource.name} has been DOWN for ${downMinutes} minutes`;

  const html = `
<!DOCTYPE html>
<html>
<body style="font-family:Arial,sans-serif;background:#f4f4f4;padding:20px">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.1)">
  <div style="background:#dc2626;padding:20px;color:#fff">
    <h2 style="margin:0">⚠ Escalation Alert — Resource Down 60+ Minutes</h2>
  </div>
  <div style="padding:24px">
    <p>This is an escalation notification. The following resource has been offline for <strong>${downMinutes} minutes</strong> and requires immediate attention.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0">
      <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc;width:40%"><strong>Resource</strong></td><td style="padding:8px;border:1px solid #e2e8f0">${resource.name}</td></tr>
      <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Type</strong></td><td style="padding:8px;border:1px solid #e2e8f0">${resource.resourceType?.replace('_', ' ')}</td></tr>
      <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Criticality</strong></td><td style="padding:8px;border:1px solid #e2e8f0">${resource.criticality}</td></tr>
      <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Down Since</strong></td><td style="padding:8px;border:1px solid #e2e8f0">${resource.statusChangedAt ? new Date(resource.statusChangedAt).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : 'N/A'}</td></tr>
      <tr><td style="padding:8px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Incident #</strong></td><td style="padding:8px;border:1px solid #e2e8f0">${incident.incidentNumber}</td></tr>
    </table>
    <p style="color:#dc2626"><strong>Action required:</strong> Please investigate and resolve this incident immediately.</p>
    <p style="color:#64748b;font-size:12px;margin-top:24px">This escalation was triggered automatically by EIMS because the resource has been offline for more than 60 minutes. All team leads have been notified.</p>
  </div>
</div>
</body>
</html>`;

  const result = await sendEmail({ to: recipients, subject, html });

  for (const recipient of recipients) {
    await prisma.notificationLog.create({
      data: {
        incidentId: incident.id,
        resourceId: resource.id,
        recipientEmail: recipient,
        subject,
        bodyPreview: `Escalation: ${resource.name} has been DOWN for ${downMinutes} minutes`,
        notifType: 'REMINDER',
        status: result.success ? 'SENT' : 'FAILED',
        sentAt: result.success ? new Date() : null,
        failedAt: result.success ? null : new Date(),
        errorMessage: result.error,
      },
    });
  }
}

export async function testEmailConfig(config: any): Promise<{ success: boolean; message: string }> {
  try {
    const port = config.smtpPort || 587;
    const secure = config.smtpSecure || false;

    const transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port,
      secure,
      ...(port === 587 ? { requireTLS: true } : {}),
      auth: config.smtpUser && config.smtpPass ? { user: config.smtpUser, pass: config.smtpPass } : undefined,
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      tls: { rejectUnauthorized: false },
    });

    await transporter.verify();

    await transporter.sendMail({
      from: `"${config.fromName}" <${config.fromEmail}>`,
      to: config.testEmail || config.fromEmail,
      subject: '[EIMS] Email Configuration Test',
      html: `<p>This is a test email from the Enterprise Infrastructure Monitoring System (EIMS).</p><p>Your SMTP configuration is working correctly.</p><p>Sent at: ${new Date().toISOString()}</p>`,
    });

    return { success: true, message: 'Test email sent successfully' };
  } catch (err: any) {
    return { success: false, message: err.message };
  }
}
