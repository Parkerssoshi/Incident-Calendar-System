import type { WorkerBindings } from "../types";

export interface SendOtpEmailParams {
  to: string;
  code: string;
  expiresMinutes: number;
}

export interface SendOtpEmailResult {
  devOtp?: string;
}

function buildEmailContent(code: string, expiresMinutes: number) {
  const subject = `[Incident Calendar] รหัส OTP สำหรับเข้าสู่ระบบ: ${code}`;
  const text = [
    "Incident Calendar — ยืนยันการเข้าสู่ระบบ",
    "",
    `รหัส OTP ของคุณคือ: ${code}`,
    `รหัสนี้มีอายุการใช้งาน ${expiresMinutes} นาที`,
    "",
    "หากคุณไม่ได้เป็นผู้ร้องขอรหัสนี้ กรุณาเพิกเฉยต่ออีเมลฉบับนี้",
    "",
    `Your one-time verification code is: ${code} (expires in ${expiresMinutes} minutes).`,
  ].join("\n");

  const html = `
<!doctype html>
<html lang="th">
  <body style="font-family: 'Noto Sans Thai', Arial, sans-serif; background-color: #f8fafc; padding: 24px; color: #0f172a;">
    <div style="max-width: 480px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
      <h2 style="margin: 0 0 12px; font-size: 18px; color: #1e293b;">Incident Calendar — รหัส OTP เข้าสู่ระบบ</h2>
      <p style="margin: 0 0 16px; font-size: 14px; color: #475569;">กรุณานำรหัส 6 หลักด้านล่างไปกรอกเพื่อยืนยันตัวตน (รหัสหมดอายุใน ${expiresMinutes} นาที):</p>
      <div style="font-size: 32px; font-weight: 700; letter-spacing: 8px; text-align: center; background: #eff6ff; color: #1d4ed8; padding: 16px; border-radius: 8px; margin-bottom: 16px;">
        ${code}
      </div>
      <p style="margin: 0; font-size: 12px; color: #64748b;">
        Your verification code is <strong>${code}</strong> (valid for ${expiresMinutes} minutes). If you did not request this code, you can safely ignore this email.
      </p>
    </div>
  </body>
</html>`.trim();

  return { subject, text, html };
}

/**
 * Dispatch a 6-digit OTP email through the configured provider (`brevo`, `resend`, or `console`).
 * Only returns `{ devOtp }` when `EMAIL_PROVIDER === "console"` AND `ENVIRONMENT === "development"`.
 */
export async function sendOtpEmail(
  env: WorkerBindings,
  params: SendOtpEmailParams
): Promise<SendOtpEmailResult> {
  const provider = (env.EMAIL_PROVIDER || "console").trim().toLowerCase();
  const { subject, text, html } = buildEmailContent(
    params.code,
    params.expiresMinutes
  );

  if (provider === "console") {
    const isDev = env.ENVIRONMENT === "development";
    console.log(
      JSON.stringify({
        message: "OTP email dispatched via console provider",
        provider: "console",
        to: params.to,
        expiresMinutes: params.expiresMinutes,
        ...(isDev ? { devOtp: params.code } : {}),
      })
    );
    return isDev ? { devOtp: params.code } : {};
  }

  if (provider === "brevo") {
    const apiKey = env.BREVO_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("BREVO_API_KEY is not configured");
    }

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: {
          name: env.EMAIL_FROM_NAME || "Incident Calendar",
          email: env.EMAIL_FROM,
        },
        to: [{ email: params.to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      console.error(
        JSON.stringify({
          message: "Brevo email API failed",
          status: response.status,
          body: errorBody.slice(0, 300),
        })
      );
      throw new Error(`Brevo API error (${response.status})`);
    }
    return {};
  }

  if (provider === "resend") {
    const apiKey = env.RESEND_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("RESEND_API_KEY is not configured");
    }

    const fromName = env.EMAIL_FROM_NAME || "Incident Calendar";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${fromName} <${env.EMAIL_FROM}>`,
        to: [params.to],
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text().catch(() => "");
      console.error(
        JSON.stringify({
          message: "Resend email API failed",
          status: response.status,
          body: errorBody.slice(0, 300),
        })
      );
      throw new Error(`Resend API error (${response.status})`);
    }
    return {};
  }

  throw new Error(`Unsupported EMAIL_PROVIDER: ${provider}`);
}
