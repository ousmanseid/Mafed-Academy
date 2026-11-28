import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

export interface EmailDispatchResult {
  sent: boolean;
  status: 'SENT' | 'SMTP_NOT_CONFIGURED' | 'SEND_FAILED';
  messageId?: string;
  error?: string;
}

@Injectable()
export class IamMailerService {
  private readonly logger = new Logger(IamMailerService.name);

  constructor(private readonly config: ConfigService) {}

  private getSmtpConfig() {
    const host = this.config.get<string>('SMTP_HOST')?.trim() || process.env.SMTP_HOST?.trim() || '';
    const port = Number(this.config.get<number>('SMTP_PORT') || process.env.SMTP_PORT || 587);
    const user = this.config.get<string>('SMTP_USER')?.trim() || process.env.SMTP_USER?.trim() || '';
    const pass = this.config.get<string>('SMTP_PASS')?.trim() || process.env.SMTP_PASS?.trim() || '';
    const from =
      this.config.get<string>('SMTP_FROM_EMAIL')?.trim() ||
      process.env.SMTP_FROM_EMAIL?.trim() ||
      user ||
      'notifications@mafed.edu.et';
    const webBaseUrl =
      this.config.get<string>('WEB_BASE_URL')?.trim() ||
      process.env.WEB_BASE_URL?.trim() ||
      'http://localhost:3000';

    const configured = Boolean(host && user && pass);
    return { host, port, user, pass, from, webBaseUrl, configured };
  }

  public isConfigured(): boolean {
    return this.getSmtpConfig().configured;
  }

  private async sendMail(params: {
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<EmailDispatchResult> {
    const smtp = this.getSmtpConfig();
    if (!smtp.configured) {
      this.logger.warn(
        `Email not sent to ${params.to} (${params.subject}): SMTP credentials are not configured.`,
      );
      return {
        sent: false,
        status: 'SMTP_NOT_CONFIGURED',
        error: 'SMTP host/user/password is not configured in environment.',
      };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
      });

      const info = await transporter.sendMail({
        from: `"MAFED Academy SMIS" <${smtp.from}>`,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      this.logger.log(`Email dispatched to ${params.to} (messageId=${info.messageId})`);
      return {
        sent: true,
        status: 'SENT',
        messageId: info.messageId,
      };
    } catch (error: any) {
      const message = error?.message || 'Unknown SMTP failure';
      this.logger.error(`SMTP dispatch failed for ${params.to}: ${message}`);
      return {
        sent: false,
        status: 'SEND_FAILED',
        error: message,
      };
    }
  }

  async sendActivationInvite(params: {
    toEmail: string;
    fullName: string;
    username: string;
    roleTitle: string;
    activationToken: string;
    expiresAt: Date;
    purpose: 'Activation' | 'Recovery';
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const modeQuery = params.purpose === 'Recovery' ? '&mode=reset' : '';
    const link = `${webBaseUrl.replace(/\/$/, '')}/activate?token=${encodeURIComponent(
      params.activationToken,
    )}${modeQuery}`;
    const actionLabel =
      params.purpose === 'Recovery' ? 'Reset Your MAFED SMIS Password' : 'Activate Your MAFED SMIS Account';

    const subject =
      params.purpose === 'Recovery'
        ? 'MAFED Academy SMIS — Password Reset Instructions'
        : `MAFED Academy SMIS — Account Activation (${params.roleTitle})`;

    const text = [
      `Hello ${params.fullName},`,
      '',
      params.purpose === 'Recovery'
        ? `A password reset was requested for your MAFED Academy account (${params.username}).`
        : `An institutional account (${params.username}) has been provisioned for you as ${params.roleTitle}.`,
      '',
      `Use the secure one-time link below before ${params.expiresAt.toUTCString()} to set your password:`,
      link,
      '',
      'For security, MAFED Academy never generates or emails plaintext passwords.',
    ].join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <div style="background: #0f172a; color: #fff; padding: 20px 24px; border-radius: 12px 12px 0 0;">
          <h2 style="margin: 0; font-size: 18px;">MAFED Academy SMIS</h2>
          <p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">Enterprise Identity &amp; Access Management</p>
        </div>
        <div style="border: 1px solid #e2e8f0; border-top: none; padding: 24px; border-radius: 0 0 12px 12px;">
          <p>Hello <strong>${params.fullName}</strong>,</p>
          <p>${
            params.purpose === 'Recovery'
              ? `A password reset link has been generated for username <code>${params.username}</code>.`
              : `Your institutional account has been provisioned for role <strong>${params.roleTitle}</strong> with username <code>${params.username}</code>.`
          }</p>
          <p style="margin: 24px 0;">
            <a href="${link}" style="background: #059669; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold; display: inline-block;">
              ${actionLabel}
            </a>
          </p>
          <p style="font-size: 12px; color: #475569;">This one-time token expires on ${params.expiresAt.toUTCString()}. No plaintext password is ever created or emailed.</p>
        </div>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendApplicationConfirmation(params: {
    toEmail: string;
    studentName: string;
    applicationNumber: string;
    gradeLevel: string;
    admissionCycle: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const trackUrl = `${webBaseUrl.replace(/\/$/, '')}/admissions/status?code=${encodeURIComponent(
      params.applicationNumber,
    )}`;

    const subject = `MAFED Academy — Application Received (${params.applicationNumber})`;
    const text = [
      `Dear ${params.studentName},`,
      '',
      `Your admission application for ${params.gradeLevel} (${params.admissionCycle}) has been recorded.`,
      `Application Reference ID: ${params.applicationNumber}`,
      `Track your live verification progress here: ${trackUrl}`,
    ].join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h2>Application Confirmed: ${params.applicationNumber}</h2>
        <p>Dear <strong>${params.studentName}</strong>,</p>
        <p>We have received your application for <strong>${params.gradeLevel}</strong> (${params.admissionCycle}).</p>
        <p><a href="${trackUrl}">Track Application Status</a></p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendStatusUpdateEmail(params: {
    toEmail: string;
    studentName: string;
    applicationNumber: string;
    status: string;
    notes?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const trackUrl = `${webBaseUrl.replace(/\/$/, '')}/admissions/status?code=${encodeURIComponent(
      params.applicationNumber,
    )}`;

    const subject = `MAFED Academy — Application ${params.applicationNumber} Status: ${params.status}`;
    const text = [
      `Hello ${params.studentName},`,
      '',
      `Your application ${params.applicationNumber} status is now: ${params.status}.`,
      params.notes ? `Office Notes: ${params.notes}` : '',
      `Track status: ${trackUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h3>Application Status Update: ${params.status}</h3>
        <p>Application ID: <strong>${params.applicationNumber}</strong></p>
        ${params.notes ? `<p><strong>Office Notes:</strong> ${params.notes}</p>` : ''}
        <p><a href="${trackUrl}">View Live Application Tracker</a></p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendStudentActivationEmail(params: {
    toEmail: string;
    studentName: string;
    studentCode: string;
    username: string;
    activationToken: string;
    expiresAt: Date;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const activateUrl = `${webBaseUrl.replace(/\/$/, '')}/activate?token=${encodeURIComponent(
      params.activationToken,
    )}`;

    const subject = `MAFED Academy — Official Enrollment & Student Portal Activation (${params.studentCode})`;
    const text = [
      `Congratulations ${params.studentName}!`,
      '',
      `You are officially enrolled at MAFED Academy.`,
      `Permanent Student ID: ${params.studentCode}`,
      `Username: ${params.username}`,
      '',
      `Activate your student portal and choose your private password before ${params.expiresAt.toUTCString()}:`,
      activateUrl,
    ].join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h2>Official Student Enrollment Confirmed</h2>
        <p>Congratulations <strong>${params.studentName}</strong>!</p>
        <ul>
          <li><strong>Permanent Student ID:</strong> ${params.studentCode}</li>
          <li><strong>Username:</strong> <code>${params.username}</code></li>
        </ul>
        <p style="margin: 20px 0;">
          <a href="${activateUrl}" style="background: #059669; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold;">
            Set Password &amp; Activate Student Portal
          </a>
        </p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendRecruitmentApplicationConfirmation(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const subject = `MAFED Academy — Teaching Application Received (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Thank you for applying for the position: ${params.vacancyTitle}.`,
      `Your Application Reference: ${params.applicationCode}`,
      '',
      `Track your application privately using your secure personal access link:`,
      params.trackingUrl,
    ].join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h2>Application Confirmed: ${params.applicationCode}</h2>
        <p>Dear <strong>${params.applicantName}</strong>,</p>
        <p>Your application for <strong>${params.vacancyTitle}</strong> has been received by Human Resources.</p>
        <p><a href="${params.trackingUrl}" style="background:#0C3B2E;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:bold;">Track Your Application</a></p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendRecruitmentStageUpdate(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    statusLabel: string;
    comment?: string;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const subject = `MAFED Academy — Application ${params.applicationCode} Update: ${params.statusLabel}`;
    const text = [
      `Hello ${params.applicantName},`,
      '',
      `Your application (${params.applicationCode}) for "${params.vacancyTitle}" is now: ${params.statusLabel}.`,
      params.comment ? `HR Note: ${params.comment}` : '',
      `Track status: ${params.trackingUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h3>Recruitment Application Update</h3>
        <p>Hello <strong>${params.applicantName}</strong>,</p>
        <p>Application <strong>${params.applicationCode}</strong> (${params.vacancyTitle}) progressed to <strong>${params.statusLabel}</strong>.</p>
        ${params.comment ? `<p><strong>Notes:</strong> ${params.comment}</p>` : ''}
        <p><a href="${params.trackingUrl}">View Application Tracker</a></p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendInterviewNotification(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    scheduledAt: Date;
    locationOrLink?: string;
    notes?: string;
    isReschedule?: boolean;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const action = params.isReschedule ? 'Interview Schedule Updated' : 'Interview Invitation';
    const subject = `MAFED Academy — ${action} (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `${action} for "${params.vacancyTitle}" (${params.applicationCode}).`,
      `Scheduled Time: ${params.scheduledAt.toUTCString()}`,
      params.locationOrLink ? `Location / Meeting Link: ${params.locationOrLink}` : '',
      params.notes ? `Instructions: ${params.notes}` : '',
      `Application Tracker: ${params.trackingUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h3>${action}</h3>
        <p>Dear <strong>${params.applicantName}</strong>,</p>
        <p>Position: <strong>${params.vacancyTitle}</strong> (${params.applicationCode})</p>
        <ul>
          <li><strong>Date &amp; Time:</strong> ${params.scheduledAt.toUTCString()}</li>
          ${params.locationOrLink ? `<li><strong>Location / Link:</strong> ${params.locationOrLink}</li>` : ''}
        </ul>
        ${params.notes ? `<p><strong>Instructions:</strong> ${params.notes}</p>` : ''}
        <p><a href="${params.trackingUrl}">Open Application Tracker</a></p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendRecruitmentRejection(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    reason?: string;
  }): Promise<EmailDispatchResult> {
    const subject = `MAFED Academy — Application Outcome (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Thank you for applying for "${params.vacancyTitle}" (${params.applicationCode}).`,
      `After careful evaluation, we are unable to move forward with your application at this time.`,
      params.reason ? `Reason: ${params.reason}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h3>Application Outcome (${params.applicationCode})</h3>
        <p>Dear <strong>${params.applicantName}</strong>,</p>
        <p>Thank you for your interest in <strong>${params.vacancyTitle}</strong>. Your application was not selected to proceed further.</p>
        ${params.reason ? `<p><strong>Remarks:</strong> ${params.reason}</p>` : ''}
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendEmploymentOfferEmail(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    salaryEtb: number;
    contractType: string;
    startDate: string;
    expiresAt: Date;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const subject = `MAFED Academy — Formal Employment Offer (${params.applicationCode})`;
    const text = [
      `Congratulations ${params.applicantName}!`,
      '',
      `Following Director approval, HR has issued a formal employment offer for "${params.vacancyTitle}" (${params.applicationCode}).`,
      `Contract Type: ${params.contractType}`,
      `Monthly Salary: ${params.salaryEtb} ETB`,
      `Proposed Start Date: ${params.startDate}`,
      `Respond (Accept or Decline) before ${params.expiresAt.toUTCString()}:`,
      params.trackingUrl,
    ].join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h2>Official Employment Offer</h2>
        <p>Congratulations <strong>${params.applicantName}</strong>!</p>
        <p>Position: <strong>${params.vacancyTitle}</strong> (${params.applicationCode})</p>
        <ul>
          <li><strong>Contract Type:</strong> ${params.contractType}</li>
          <li><strong>Monthly Salary:</strong> ${params.salaryEtb.toLocaleString()} ETB</li>
          <li><strong>Start Date:</strong> ${params.startDate}</li>
          <li><strong>Offer Valid Until:</strong> ${params.expiresAt.toUTCString()}</li>
        </ul>
        <p><a href="${params.trackingUrl}" style="background:#0C3B2E;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Review &amp; Respond to Offer</a></p>
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }

  async sendOfferDecisionNotificationToHr(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    decision: 'OfferAccepted' | 'OfferDeclined';
    note?: string;
  }): Promise<EmailDispatchResult> {
    const label = params.decision === 'OfferAccepted' ? 'Accepted' : 'Declined';
    const subject = `MAFED HR Alert — Candidate Offer ${label} (${params.applicationCode})`;
    const text = [
      `Candidate ${params.applicantName} has ${label.toLowerCase()} the offer for "${params.vacancyTitle}" (${params.applicationCode}).`,
      params.note ? `Candidate Note: ${params.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h3>Offer ${label}: ${params.applicationCode}</h3>
        <p><strong>${params.applicantName}</strong> has <strong>${label.toLowerCase()}</strong> the offer for <strong>${params.vacancyTitle}</strong>.</p>
        ${params.note ? `<p><strong>Candidate Note:</strong> ${params.note}</p>` : ''}
      </div>
    `;

    return this.sendMail({ to: params.toEmail, subject, text, html });
  }
}
