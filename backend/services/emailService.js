import dotenv from 'dotenv';
dotenv.config();

async function sendEmail({ to, subject, html }) {
  const url = (process.env.APPS_SCRIPT_URL || '').trim();
  const secret = (process.env.APPS_SCRIPT_SECRET || '').trim();

  if (!url || !secret) {
    throw new Error('APPS_SCRIPT_URL / APPS_SCRIPT_SECRET not configured in environment.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, to, subject, html, fromName: 'PawsCare' }),
      redirect: 'follow',
      signal: controller.signal
    });

    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { throw new Error('Apps Script returned non-JSON: ' + text.slice(0, 120)); }

    if (!json.success) throw new Error(json.error || 'Apps Script failed to send email');
    console.log(`✉️ Email sent to ${to}: ${subject}`);
    return { success: true };
  } finally {
    clearTimeout(timer);
  }
}

const wrap = (borderColor, headerGradient, headerTitle, bodyHtml) => `
<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#FAF6F0;margin:0;padding:24px;color:#2B2D42;">
  <div style="background:#fff;max-width:560px;margin:0 auto;border-radius:20px;overflow:hidden;border:2px solid ${borderColor};">
    <div style="background:${headerGradient};padding:28px 24px;text-align:center;">
      <div style="font-size:36px;">🐾</div>
      <h1 style="margin:6px 0 0;font-size:22px;">${headerTitle}</h1>
    </div>
    <div style="padding:26px 24px;">${bodyHtml}</div>
    <div style="background:#FAF6F0;padding:14px;text-align:center;font-size:12px;color:#8D99AE;">
      With love, <strong>PawsCare Team 🐾</strong>
    </div>
  </div>
</body></html>`;

// 1. Signup OTP
export async function sendVerificationOtpEmail(email, fullName, otp) {
  const html = wrap('#FFCAD4', 'linear-gradient(135deg,#FFCAD4,#FFE5D9)', 'PawsCare Account Verification', `
    <p>Hi <strong>${fullName}</strong>,</p>
    <p style="color:#5C677D;">Use this 6-digit code to complete your signup:</p>
    <div style="background:#FFF0F3;border:2px dashed #E07A5F;border-radius:16px;padding:18px;margin:20px 0;
                font-size:34px;letter-spacing:8px;font-weight:800;color:#C92A2A;font-family:monospace;text-align:center;">${otp}</div>
    <p style="font-size:13px;color:#8D99AE;">⏳ Valid for <strong>10 minutes</strong>. If you didn't request this, ignore this email.</p>
  `);
  return sendEmail({ to: email, subject: `Your PawsCare Verification Code: ${otp} 🐾`, html });
}

// 2. Welcome email
export async function sendWelcomeEmail(email, fullName) {
  try {
    const html = wrap('#B7E4C7', 'linear-gradient(135deg,#D8F3DC,#B7E4C7)', 'Welcome to PawsCare!', `
      <p>Hi <strong>${fullName}</strong>,</p>
      <div style="background:#FAF6F0;border-left:4px solid #52B788;padding:16px;border-radius:12px;">
        <p style="margin:0 0 8px;font-weight:700;color:#1B4332;">Thank you for creating your PawsCare account! 🐾</p>
        <p style="margin:0;">Your account has been successfully created and verified. Welcome to the PawsCare family! ❤️</p>
      </div>
      <p style="color:#5C677D;">You can now adopt pets, report injured animals, chat with our AI vet assistant and use first-aid guides.</p>
    `);
    return await sendEmail({ to: email, subject: 'Welcome to PawsCare! 🐾', html });
  } catch (err) {
    console.warn('Welcome email warning:', err.message);
    return { success: false, note: err.message };
  }
}

// 3. Login notification
export async function sendLoginNotificationEmail(email, fullName, loginTime) {
  try {
    const html = wrap('#E8DEF8', 'linear-gradient(135deg,#F3E8FF,#E8DEF8)', 'New Login Detected', `
      <p>Hi <strong>${fullName}</strong>,</p>
      <p style="color:#5C677D;">You have successfully logged in to your PawsCare account.</p>
      <div style="background:#FAF6F0;border-left:4px solid #9D4EDD;padding:14px;border-radius:12px;">
        🗓️ <strong>Login Time:</strong> ${loginTime || new Date().toLocaleString()}<br>
        ✉️ <strong>Account:</strong> ${email}
      </div>
      <p style="font-size:13px;color:#5C677D;">If this wasn't you, please secure your account immediately.</p>
    `);
    return await sendEmail({ to: email, subject: 'New Login to Your PawsCare Account 🐾', html });
  } catch (err) {
    console.warn('Login notification warning:', err.message);
    return { success: false, note: err.message };
  }
}

// 4. Adoption request → admin
export async function sendAdoptionRequestEmail(data) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  if (!adminEmail) throw new Error('ADMIN_EMAIL is not configured.');

  const petName = data.petName || 'Rescued Pet';
  const html = wrap('#B7E4C7', 'linear-gradient(135deg,#D8F3DC,#B7E4C7)', 'New Adoption Application', `
    <p><strong>Pet:</strong> ${petName} (${data.petBreed || 'Adoptable Pet'}, ${data.petAge || ''})</p>
    <p><strong>Applicant:</strong> ${data.applicantName}</p>
    <p><strong>Email:</strong> ${data.email}<br><strong>Phone:</strong> ${data.phone}</p>
    <p><strong>Housing:</strong> ${data.housingType || '-'}<br><strong>Other pets:</strong> ${data.hasOtherPets || 'No'}</p>
    <div style="background:#FAF6F0;border-left:4px solid #52B788;padding:12px;border-radius:12px;font-style:italic;">
      "${data.message || 'No additional message provided.'}"
    </div>
    <p style="font-size:12px;color:#8D99AE;">Application ID: #${data.id || 'N/A'} • ${new Date(data.submittedAt || Date.now()).toLocaleString()}</p>
  `);
  await sendEmail({ to: adminEmail, subject: `New Adoption Application — ${petName}`, html });
  return { success: true, recipient: adminEmail };
}

export const sendAdoptionApplicationEmail = sendAdoptionRequestEmail;

// 5. Rescue report → admin
export async function sendRescueReportEmail(report) {
  try {
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
    if (!adminEmail) throw new Error('ADMIN_EMAIL is not configured.');

    const html = wrap('#FFCAD4', 'linear-gradient(135deg,#FFCAD4,#FFE5D9)', `Injured Animal Report (#${report.id})`, `
      <p><strong>Type:</strong> ${report.animalType} (${report.breed || 'Unknown'})</p>
      <p><strong>Severity:</strong> ${report.severity}</p>
      <p><strong>Summary:</strong> ${report.title}</p>
      <p><strong>Location:</strong> ${report.locationName}</p>
      <p><strong>Description:</strong> ${report.description}</p>
      <p><strong>Reporter:</strong> ${report.reporterName || 'Anonymous'} (${report.contactPhone || 'No Phone'}, ${report.reporterEmail || 'No Email'})</p>
    `);
    await sendEmail({
      to: adminEmail,
      subject: `🚨 [NEW INJURED ANIMAL REPORT] ${report.animalType} — ${report.title} (#${report.id})`,
      html
    });
    return { success: true };
  } catch (err) {
    console.warn('Rescue email warning:', err.message);
    return { success: false, note: err.message };
  }
}