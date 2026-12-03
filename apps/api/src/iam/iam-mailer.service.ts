import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

export interface EmailDispatchResult {
  sent: boolean;
  status: 'SENT' | 'SMTP_NOT_CONFIGURED' | 'SEND_FAILED';
  messageId?: string;
  error?: string;
  senderEmail?: string;
  replyToEmail?: string;
  subject?: string;
  bodyPreview?: string;
}

@Injectable()
export class IamMailerService {
  private readonly logger = new Logger(IamMailerService.name);

  constructor(private readonly config: ConfigService) {}

  public getHrRecruitmentEmail(): string {
    return (
      this.config.get<string>('HR_RECRUITMENT_EMAIL')?.trim() ||
      process.env.HR_RECRUITMENT_EMAIL?.trim() ||
      'mafedacademysupport@gmail.com'
    );
  }

  private getSmtpConfig() {
    const host = this.config.get<string>('SMTP_HOST')?.trim() || process.env.SMTP_HOST?.trim() || '';
    const port = Number(this.config.get<number>('SMTP_PORT') || process.env.SMTP_PORT || 587);
    const user = this.config.get<string>('SMTP_USER')?.trim() || process.env.SMTP_USER?.trim() || '';
    const rawPass = this.config.get<string>('SMTP_PASS')?.trim() || process.env.SMTP_PASS?.trim() || '';
    const pass = host.toLowerCase().includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
    const from =
      this.config.get<string>('SMTP_FROM_EMAIL')?.trim() ||
      process.env.SMTP_FROM_EMAIL?.trim() ||
      user ||
      this.getHrRecruitmentEmail();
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

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private wrapRecruitmentHtml(params: {
    title: string;
    bodyHtml: string;
    hrContactEmail: string;
  }): string {
    return `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; color: #0f172a; background: #ffffff;">
        <div style="background: #0C3B2E; color: #ffffff; padding: 20px 24px;">
          <p style="margin: 0; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #c7f0dc;">MAFED Academy · Human Resources &amp; Recruitment</p>
          <h2 style="margin: 6px 0 0; font-size: 20px; line-height: 1.3;">${this.escapeHtml(params.title)}</h2>
        </div>
        <div style="padding: 24px; line-height: 1.6; font-size: 14px;">
          ${params.bodyHtml}
        </div>
        <div style="background: #f8fafc; border-top: 1px solid #e2e8f0; padding: 16px 24px; font-size: 12px; color: #475569;">
          <p style="margin: 0;">For questions or follow-up, simply reply to this email or contact MAFED Academy HR at <a href="mailto:${this.escapeHtml(params.hrContactEmail)}" style="color: #0C3B2E; font-weight: 600;">${this.escapeHtml(params.hrContactEmail)}</a>.</p>
          <p style="margin: 6px 0 0; color: #94a3b8;">This is an automated recruitment notification from MAFED Academy School Management Information System.</p>
        </div>
      </div>
    `;
  }

  private async sendMail(params: {
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo?: string;
    fromName?: string;
  }): Promise<EmailDispatchResult> {
    const smtp = this.getSmtpConfig();
    const senderEmail = smtp.from;
    const replyToEmail = params.replyTo?.trim() || this.getHrRecruitmentEmail();
    const bodyPreview = params.text.slice(0, 800);

    if (!smtp.configured) {
      const missing: string[] = [];
      if (!smtp.host) missing.push('SMTP_HOST');
      if (!smtp.user) missing.push('SMTP_USER');
      if (!smtp.pass) missing.push('SMTP_PASS');
      const errorMsg = `SMTP email delivery requires ${missing.join(', ')} in environment.`;
      this.logger.warn(`Email not sent to ${params.to} (${params.subject}): ${errorMsg}`);
      return {
        sent: false,
        status: 'SMTP_NOT_CONFIGURED',
        error: errorMsg,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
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

      const fromHeader = `"${params.fromName || 'MAFED Academy SMIS'}" <${smtp.from}>`;
      const info = await transporter.sendMail({
        from: fromHeader,
        to: params.to,
        replyTo: replyToEmail,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      this.logger.log(`Email dispatched to ${params.to} (messageId=${info.messageId})`);
      return {
        sent: true,
        status: 'SENT',
        messageId: info.messageId,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
      };
    } catch (error: any) {
      const message = error?.message || 'Unknown SMTP failure';
      this.logger.error(`SMTP dispatch failed for ${params.to}: ${message}`);
      return {
        sent: false,
        status: 'SEND_FAILED',
        error: message,
        senderEmail,
        replyToEmail,
        subject: params.subject,
        bodyPreview,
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

  /**
   * Dispatches newly generated Student Portal credentials with temporary password
   * (used on registration completion / transfer / direct enrollment / resend).
   * Plaintext password is only transmitted via SMTP and never persisted or shown in Registrar UI.
   */
  async sendStudentWelcomeCredentialsEmail(params: {
    toEmail: string;
    studentName: string;
    studentCode: string;
    username: string;
    temporaryPassword: string;
    gradeName?: string;
    sectionName?: string | null;
    academicYearName?: string;
  }): Promise<EmailDispatchResult> {
    const { webBaseUrl } = this.getSmtpConfig();
    const loginUrl = `${webBaseUrl.replace(/\/$/, '')}/login`;
    const studentName = this.escapeHtml(params.studentName);
    const studentCode = this.escapeHtml(params.studentCode);
    const academicYearName = params.academicYearName ? this.escapeHtml(params.academicYearName) : '';
    const gradeName = params.gradeName ? this.escapeHtml(params.gradeName) : '';
    const sectionName = params.sectionName ? this.escapeHtml(params.sectionName) : '';
    const username = this.escapeHtml(params.username);
    const temporaryPassword = this.escapeHtml(params.temporaryPassword);
    const safeLoginUrl = this.escapeHtml(loginUrl);

    const subject = `MAFED Academy — Your Student Portal Account & Login Credentials (${params.studentCode})`;
    const text = [
      `Dear ${params.studentName},`,
      '',
      'Your official student registration at MAFED Academy is complete.',
      `Student ID: ${params.studentCode}`,
      params.academicYearName ? `Academic Year: ${params.academicYearName}` : null,
      params.gradeName
        ? `Placement: ${params.gradeName}${params.sectionName ? ` (${params.sectionName})` : ''}`
        : null,
      `Username: ${params.username}`,
      `Temporary Password: ${params.temporaryPassword}`,
      '',
      `Sign in at: ${loginUrl}`,
      'For security, you will be required to change this temporary password immediately after your first login.',
      '',
      'MAFED Academy Office of the Registrar',
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0f172a;">
        <h2 style="color: #0c3b2e;">Official Registration &amp; Student Portal Credentials</h2>
        <p>Dear <strong>${studentName}</strong>,</p>
        <p>Your registration at <strong>MAFED Academy</strong> has been finalized by the Office of the Registrar.</p>
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; margin: 16px 0;">
          <ul style="list-style: none; padding: 0; margin: 0;">
            <li style="margin-bottom: 6px;"><strong>Permanent Student ID:</strong> <code>${studentCode}</code></li>
            ${academicYearName ? `<li style="margin-bottom: 6px;"><strong>Academic Year:</strong> ${academicYearName}</li>` : ''}
            ${gradeName ? `<li style="margin-bottom: 6px;"><strong>Placement:</strong> ${gradeName}${sectionName ? ` — ${sectionName}` : ''}</li>` : ''}
            <li style="margin-bottom: 6px;"><strong>Login Username:</strong> <code>${username}</code></li>
            <li><strong>Temporary Password:</strong> <code>${temporaryPassword}</code></li>
          </ul>
        </div>
        <p style="margin: 20px 0;">
          <a href="${safeLoginUrl}" style="background: #0c3b2e; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: bold;">
            Log In to Student Portal
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">
          Important: You will be required to change your temporary password immediately upon signing in.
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
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `MAFED Academy — Teaching Application Received (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Thank you for applying for the position: ${params.vacancyTitle} at MAFED Academy.`,
      `Your Unique Application Reference ID: ${params.applicationCode}`,
      '',
      'Next Steps:',
      '1. Our Human Resources team will verify your academic credentials and experience.',
      '2. You will receive automated email updates as your application progresses.',
      '3. Track your application anytime using your email and reference ID:',
      params.trackingUrl,
      '',
      `For inquiries, reply to this email or contact ${hrEmail}.`,
    ].join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Thank you for submitting your application for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> at MAFED Academy.</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0;font-size:12px;color:#166534;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;">Application Reference ID</p>
        <p style="margin:4px 0 0;font-size:20px;font-family:monospace;font-weight:700;color:#0C3B2E;">${this.escapeHtml(params.applicationCode)}</p>
      </div>
      <p><strong>What Happens Next:</strong> Our HR team will review your profile, qualifications, and uploaded documents. Keep your Application Reference ID safe to check status updates at any time.</p>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0C3B2E;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Track Your Application</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy HR',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Application Confirmed: ${params.applicationCode}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
  }

  private getStageNextStepGuidance(statusLabel: string): string {
    switch (statusLabel) {
      case 'UnderReview':
        return 'Our Human Resources team is actively reviewing your submitted documents and academic qualifications.';
      case 'Shortlisted':
        return 'Congratulations! You have been shortlisted for the next stage of recruitment. HR will contact you shortly with interview scheduling details.';
      case 'InterviewScheduled':
        return 'Your interview has been scheduled. Please review the scheduled date, time, and location or meeting link in your tracker.';
      case 'InterviewCompleted':
        return 'Thank you for completing your interview with MAFED Academy. Our team is finalizing interview feedback.';
      case 'Selected':
        return 'Congratulations! You have been selected by HR as a finalist for this position and your dossier is advancing toward final leadership sign-off.';
      case 'OnHold':
        return 'Your application is currently placed on hold while HR finalizes upcoming staffing decisions. Your dossier remains active.';
      case 'RecommendedForHiring':
      case 'AwaitingDirectorApproval':
        return 'HR has recommended your candidacy and submitted your file to the School Director for formal hiring approval.';
      case 'Approved':
        return 'The School Director has approved your hiring recommendation. HR will issue your formal employment offer shortly.';
      case 'OfferIssued':
        return 'A formal employment offer is waiting for your review and response in the application tracker.';
      case 'OfferAccepted':
        return 'Thank you for accepting our employment offer! HR will complete your onboarding and send your account activation link.';
      case 'Hired':
        return 'Welcome to MAFED Academy! Your employee onboarding record has been created.';
      case 'Rejected':
        return 'We appreciate your time and interest in MAFED Academy and encourage you to watch our public noticeboard for future openings.';
      default:
        return 'Please open your application tracker to view full timeline updates and next steps.';
    }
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
    const hrEmail = this.getHrRecruitmentEmail();
    const guidance = this.getStageNextStepGuidance(params.statusLabel);
    const subject = `MAFED Academy — Application ${params.applicationCode} Update: ${params.statusLabel}`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `There is a recruitment update for your application (${params.applicationCode}) for "${params.vacancyTitle}".`,
      `New Status: ${params.statusLabel}`,
      '',
      guidance,
      params.comment ? `HR Remarks: ${params.comment}` : '',
      '',
      `Track live status and full history: ${params.trackingUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Your application <strong>${this.escapeHtml(params.applicationCode)}</strong> for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> has been updated to:</p>
      <div style="background:#f8fafc;border-left:4px solid #0C3B2E;padding:12px 16px;margin:14px 0;border-radius:4px;">
        <p style="margin:0;font-size:16px;font-weight:700;color:#0C3B2E;">${this.escapeHtml(params.statusLabel)}</p>
        <p style="margin:6px 0 0;color:#334155;">${this.escapeHtml(guidance)}</p>
      </div>
      ${
        params.comment
          ? `<p><strong>Notes from HR:</strong> ${this.escapeHtml(params.comment)}</p>`
          : ''
      }
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0C3B2E;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">View Application Tracker</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy HR',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Application Status: ${params.statusLabel}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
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
    const hrEmail = this.getHrRecruitmentEmail();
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

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>You are invited to an interview for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (Reference: <strong>${this.escapeHtml(params.applicationCode)}</strong>).</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;margin:16px 0;">
        <p style="margin:0 0 6px;"><strong>Date &amp; Time:</strong> ${this.escapeHtml(params.scheduledAt.toUTCString())}</p>
        ${
          params.locationOrLink
            ? `<p style="margin:0 0 6px;"><strong>Location / Meeting Link:</strong> ${this.escapeHtml(params.locationOrLink)}</p>`
            : ''
        }
        ${
          params.notes
            ? `<p style="margin:0;"><strong>Instructions:</strong> ${this.escapeHtml(params.notes)}</p>`
            : ''
        }
      </div>
      <p style="margin:22px 0;">
        <a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0C3B2E;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Open Application Tracker</a>
      </p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy HR',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: action,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
  }

  async sendRecruitmentRejection(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    reason?: string;
    trackingUrl?: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `MAFED Academy — Application Outcome (${params.applicationCode})`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Thank you for applying for "${params.vacancyTitle}" (${params.applicationCode}).`,
      `After careful evaluation, we are unable to move forward with your application at this time.`,
      params.reason ? `Remarks: ${params.reason}` : '',
      params.trackingUrl ? `View your application summary: ${params.trackingUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Thank you for your interest in teaching at MAFED Academy for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (Reference: <strong>${this.escapeHtml(params.applicationCode)}</strong>).</p>
      <p>After careful review of your application, we regret to inform you that your candidacy was not selected to advance further at this time.</p>
      ${params.reason ? `<p><strong>Remarks:</strong> ${this.escapeHtml(params.reason)}</p>` : ''}
      ${
        params.trackingUrl
          ? `<p style="margin:20px 0;"><a href="${this.escapeHtml(params.trackingUrl)}" style="background:#334155;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">View Application History</a></p>`
          : ''
      }
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy HR',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Application Outcome (${params.applicationCode})`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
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
    const hrEmail = this.getHrRecruitmentEmail();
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

    const bodyHtml = `
      <p>Congratulations <strong>${this.escapeHtml(params.applicantName)}</strong>!</p>
      <p>Following formal School Director approval, MAFED Academy HR is pleased to extend an employment offer for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (${this.escapeHtml(params.applicationCode)}):</p>
      <ul>
        <li><strong>Contract Type:</strong> ${this.escapeHtml(params.contractType)}</li>
        <li><strong>Monthly Salary:</strong> ${this.escapeHtml(params.salaryEtb.toLocaleString())} ETB</li>
        <li><strong>Proposed Start Date:</strong> ${this.escapeHtml(params.startDate)}</li>
        <li><strong>Offer Valid Until:</strong> ${this.escapeHtml(params.expiresAt.toUTCString())}</li>
      </ul>
      <p style="margin:22px 0;"><a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0C3B2E;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block;">Review &amp; Respond to Offer</a></p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy HR',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: 'Official Employment Offer',
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
  }

  async sendOfferDecisionNotificationToHr(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    decision: 'OfferAccepted' | 'OfferDeclined';
    note?: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const label = params.decision === 'OfferAccepted' ? 'Accepted' : 'Declined';
    const subject = `MAFED HR Alert — Candidate Offer ${label} (${params.applicationCode})`;
    const text = [
      `Candidate ${params.applicantName} has ${label.toLowerCase()} the offer for "${params.vacancyTitle}" (${params.applicationCode}).`,
      params.note ? `Candidate Note: ${params.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p><strong>${this.escapeHtml(params.applicantName)}</strong> has <strong>${this.escapeHtml(label.toLowerCase())}</strong> the offer for <strong>${this.escapeHtml(params.vacancyTitle)}</strong> (${this.escapeHtml(params.applicationCode)}).</p>
      ${params.note ? `<p><strong>Candidate Note:</strong> ${this.escapeHtml(params.note)}</p>` : ''}
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy Recruitment',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `Offer ${label}: ${params.applicationCode}`,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
  }

  async sendNewApplicationAlertToHr(params: {
    toEmail?: string;
    applicantName: string;
    applicantEmail: string;
    applicantPhone?: string;
    applicationCode: string;
    vacancyTitle: string;
    teachingMajor?: string;
    experienceYears: number;
    reviewUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = params.toEmail?.trim() || this.getHrRecruitmentEmail();
    const subject = `MAFED HR Alert — New Application ${params.applicationCode}: ${params.vacancyTitle}`;
    const text = [
      `A new teaching application has been submitted on MAFED Academy.`,
      '',
      `Application Reference: ${params.applicationCode}`,
      `Position: ${params.vacancyTitle}`,
      `Applicant Name: ${params.applicantName}`,
      `Applicant Email: ${params.applicantEmail}`,
      params.applicantPhone ? `Phone: ${params.applicantPhone}` : '',
      params.teachingMajor ? `Subject / Major: ${params.teachingMajor}` : '',
      `Experience: ${params.experienceYears} years`,
      '',
      `Review in HR Dashboard: ${params.reviewUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    const bodyHtml = `
      <p>A new teaching candidate application has been received and logged in the MAFED HR dashboard.</p>
      <div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;margin:14px 0;">
        <p style="margin:0 0 6px;"><strong>Reference ID:</strong> <code>${this.escapeHtml(params.applicationCode)}</code></p>
        <p style="margin:0 0 6px;"><strong>Position:</strong> ${this.escapeHtml(params.vacancyTitle)}</p>
        <p style="margin:0 0 6px;"><strong>Applicant:</strong> ${this.escapeHtml(params.applicantName)} (&lt;${this.escapeHtml(params.applicantEmail)}&gt;)</p>
        ${params.applicantPhone ? `<p style="margin:0 0 6px;"><strong>Phone:</strong> ${this.escapeHtml(params.applicantPhone)}</p>` : ''}
        ${params.teachingMajor ? `<p style="margin:0 0 6px;"><strong>Major:</strong> ${this.escapeHtml(params.teachingMajor)}</p>` : ''}
        <p style="margin:0;"><strong>Teaching Experience:</strong> ${params.experienceYears} years</p>
      </div>
      <p style="margin:20px 0;"><a href="${this.escapeHtml(params.reviewUrl)}" style="background:#0C3B2E;color:#ffffff;padding:11px 20px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">Review Application in HR</a></p>
    `;

    return this.sendMail({
      to: hrEmail,
      replyTo: params.applicantEmail,
      fromName: 'MAFED Academy Recruitment',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: `New Application: ${params.applicationCode}`,
        bodyHtml,
        hrContactEmail: this.getHrRecruitmentEmail(),
      }),
    });
  }

  async sendHrDirectApplicantEmail(params: {
    toEmail: string;
    applicantName: string;
    applicationCode: string;
    vacancyTitle: string;
    subjectLine: string;
    messageBody: string;
    senderName?: string;
    trackingUrl: string;
  }): Promise<EmailDispatchResult> {
    const hrEmail = this.getHrRecruitmentEmail();
    const subject = `MAFED Academy HR (${params.applicationCode}) — ${params.subjectLine}`;
    const text = [
      `Dear ${params.applicantName},`,
      '',
      `Regarding your application ${params.applicationCode} for "${params.vacancyTitle}":`,
      '',
      params.messageBody,
      '',
      params.senderName ? `Sent by: ${params.senderName} (${hrEmail})` : `MAFED Academy Human Resources (${hrEmail})`,
      `Track your application: ${params.trackingUrl}`,
    ].join('\n');

    const formattedMessage = this.escapeHtml(params.messageBody).replace(/\n/g, '<br />');
    const bodyHtml = `
      <p>Dear <strong>${this.escapeHtml(params.applicantName)}</strong>,</p>
      <p>Regarding your application <strong>${this.escapeHtml(params.applicationCode)}</strong> for <strong>${this.escapeHtml(params.vacancyTitle)}</strong>:</p>
      <div style="background:#f8fafc;border-left:4px solid #0C3B2E;padding:14px 16px;margin:16px 0;border-radius:4px;">
        <p style="margin:0;">${formattedMessage}</p>
      </div>
      ${
        params.senderName
          ? `<p style="font-size:13px;color:#475569;">Sent by <strong>${this.escapeHtml(params.senderName)}</strong> · MAFED Academy HR</p>`
          : ''
      }
      <p style="margin:20px 0;"><a href="${this.escapeHtml(params.trackingUrl)}" style="background:#0C3B2E;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700;display:inline-block;">View Application Tracker</a></p>
    `;

    return this.sendMail({
      to: params.toEmail,
      replyTo: hrEmail,
      fromName: 'MAFED Academy HR',
      subject,
      text,
      html: this.wrapRecruitmentHtml({
        title: params.subjectLine,
        bodyHtml,
        hrContactEmail: hrEmail,
      }),
    });
  }
}
