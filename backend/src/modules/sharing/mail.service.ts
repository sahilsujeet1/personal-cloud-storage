/**
 * MailService — sends share invitations when SMTP is configured.
 *
 * Env: SMTP_HOST, SMTP_PORT (587), SMTP_SECURE ("true" for port 465),
 *      SMTP_USER, SMTP_PASS, MAIL_FROM (default "PCS <no-reply@localhost>").
 * Without SMTP_HOST nothing is sent; the app shows the link to copy instead.
 * A failed send never fails the share itself.
 */

import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export interface ShareInvite {
  to: string[];
  ownerName: string;
  title: string;
  url: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: nodemailer.Transporter;

  get configured(): boolean {
    return !!process.env.SMTP_HOST;
  }

  /** @returns true if the email was handed to the SMTP server */
  async sendShareInvite(invite: ShareInvite): Promise<boolean> {
    if (invite.to.length === 0) return false;
    if (!this.configured) {
      this.logger.log(`Email not configured (SMTP_HOST); share link for ${invite.to.join(', ')}: ${invite.url}`);
      return false;
    }

    try {
      this.transporter ??= nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      });

      const subject = `${invite.ownerName} shared "${invite.title}" with you`;
      const text = `${invite.ownerName} shared "${invite.title}" with you on PCS.\n\nOpen it: ${invite.url}\n\nSign in (or create an account) with this email address to view it.`;
      const html = `<p><strong>${escapeHtml(invite.ownerName)}</strong> shared <strong>${escapeHtml(invite.title)}</strong> with you on PCS.</p>
<p><a href="${escapeHtml(invite.url)}" style="display:inline-block;padding:10px 18px;background:#2563eb;color:#fff;border-radius:8px;text-decoration:none">Open</a></p>
<p style="color:#6b7280">Sign in (or create an account) with this email address to view it.</p>`;

      await this.transporter.sendMail({
        from: process.env.MAIL_FROM || 'PCS <no-reply@localhost>',
        to: invite.to.join(', '),
        subject,
        text,
        html,
      });
      return true;
    } catch (error) {
      this.logger.warn(`Could not send share email: ${(error as Error).message}`);
      return false;
    }
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
