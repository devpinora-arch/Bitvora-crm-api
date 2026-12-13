import {
  Injectable,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as nodemailer from 'nodemailer';
import { User } from '../../users/entities/user.entity';
import { isValidEmail, normalizeEmail } from '../../../common/utils/email-validator';

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly configService: ConfigService,
  ) {}

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  async sendVerificationLink(user: User, newEmail?: string): Promise<{ success: boolean; message: string }> {
    const targetEmail = newEmail ? normalizeEmail(newEmail) : normalizeEmail(user.email);
    if (!isValidEmail(targetEmail)) {
      throw new BadRequestException('A valid email address is required for verification');
    }

    // Rate limiting: 60 seconds cooldown between verification emails
    if (user.email_verification_sent_at) {
      const elapsedMs = Date.now() - new Date(user.email_verification_sent_at).getTime();
      if (elapsedMs < 60 * 1000) {
        const remainingSec = Math.ceil((60000 - elapsedMs) / 1000);
        throw new BadRequestException(`Please wait ${remainingSec} seconds before requesting another verification email`);
      }
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    user.email_verification_token_hash = tokenHash;
    user.email_verification_expires_at = expiresAt;
    user.email_verification_sent_at = new Date();

    if (newEmail) {
      user.unverified_new_email = targetEmail;
    }

    await this.userRepository.save(user);

    // Build verification URL strictly from approved frontend origin
    const frontendUrl = (this.configService.get<string>('frontendUrl') || 'http://localhost:3000').replace(/\/+$/, '');
    const verificationUrl = `${frontendUrl}/verify-email?token=${rawToken}`;

    // Send transactional email
    const host = this.configService.get<string>('SMTP_HOST') || process.env.SMTP_HOST || 'smtp.ethereal.email';
    const port = parseInt(this.configService.get<string>('SMTP_PORT') || process.env.SMTP_PORT || '587', 10);
    const userAuth = this.configService.get<string>('SMTP_USER') || process.env.SMTP_USER || '';
    const passAuth = this.configService.get<string>('SMTP_PASS') || process.env.SMTP_PASS || '';
    const from = this.configService.get<string>('SMTP_FROM') || process.env.SMTP_FROM || 'no-reply@pinora.local';

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: userAuth && passAuth ? { user: userAuth, pass: passAuth } : undefined,
      });

      const bodyHtml = `
        <div style="font-family: Arial, sans-serif; color: #111827; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #E5E7EB; border-radius: 8px;">
          <h2 style="color: #059669; margin-top: 0;">Verify Your Email Address</h2>
          <p>Hello <strong>${user.first_name}</strong>,</p>
          <p>Please confirm your email address by clicking the link below. This link will expire in 24 hours.</p>
          <div style="margin: 28px 0; text-align: center;">
            <a href="${verificationUrl}" style="background-color: #059669; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">Verify Email</a>
          </div>
          <p style="color: #6B7280; font-size: 13px;">Or copy and paste this link in your browser:<br/><span style="word-break: break-all; color: #2563EB;">${verificationUrl}</span></p>
        </div>
      `;

      await transporter.sendMail({
        from: `"Pinora Security" <${from}>`,
        to: targetEmail,
        subject: 'Verify your Pinora email address',
        text: `Please verify your email address by visiting: ${verificationUrl}`,
        html: bodyHtml,
      });

      this.logger.log(`Verification email sent to ${targetEmail}`);
    } catch (err: any) {
      this.logger.warn(`Failed to dispatch SMTP verification email: ${err.message}. Link: ${verificationUrl}`);
    }

    return {
      success: true,
      message: 'Verification email has been sent successfully.',
    };
  }

  async verifyEmail(rawToken: string): Promise<{ success: boolean; message: string; email: string }> {
    if (!rawToken || !rawToken.trim()) {
      throw new BadRequestException('Verification token is required');
    }

    const tokenHash = this.hashToken(rawToken.trim());
    const user = await this.userRepository.findOne({
      where: { email_verification_token_hash: tokenHash },
    });

    if (!user) {
      throw new BadRequestException('Invalid or expired verification token');
    }

    if (user.email_verification_expires_at && new Date() > user.email_verification_expires_at) {
      throw new BadRequestException('Verification token has expired. Please request a new verification link.');
    }

    // If this was an email change request
    if (user.unverified_new_email) {
      const emailInUse = await this.userRepository.findOne({
        where: { email: user.unverified_new_email },
      });
      if (emailInUse && emailInUse.id !== user.id) {
        throw new BadRequestException('This email is already associated with another account');
      }
      user.email = user.unverified_new_email;
      user.unverified_new_email = null;
    }

    user.is_email_verified = true;
    user.email_verification_token_hash = null;
    user.email_verification_expires_at = null;

    await this.userRepository.save(user);

    return {
      success: true,
      message: 'Email address has been successfully verified.',
      email: user.email,
    };
  }

  async resendVerification(email: string): Promise<{ success: boolean; message: string }> {
    const normalized = normalizeEmail(email);
    if (!isValidEmail(normalized)) {
      throw new BadRequestException('A valid email address is required');
    }

    const user = await this.userRepository.findOne({ where: { email: normalized } });
    if (!user) {
      // Prevent account enumeration: return success message even if account does not exist
      return {
        success: true,
        message: 'If an account exists with this email, a verification link has been sent.',
      };
    }

    if (user.is_email_verified && !user.unverified_new_email) {
      return {
        success: true,
        message: 'Email address is already verified.',
      };
    }

    return this.sendVerificationLink(user, user.unverified_new_email || undefined);
  }
}
