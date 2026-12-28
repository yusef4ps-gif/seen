'use server';

import prisma from '@/lib/prisma';
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { sendEmail, sendWhatsAppMessage, EmailTemplates } from '@/lib/notification-engine';
import {
  signSessionToken,
  verifySessionToken,
  createOtpChallengeToken,
  verifyOtpChallengeToken,
} from '@/lib/session';
import { enforceServerRateLimit } from '@/lib/rate-limit';

const googleClient = new OAuth2Client(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);

const CUSTOMER_SESSION_COOKIE = 'seen_customer_session';
const CUSTOMER_OTP_COOKIE = 'seen_cust_otp';

async function issueCustomerSessionCookie(sessionData: {
  customerId: string;
  storeId: string;
  name: string;
  email: string | null;
  phone?: string | null;
}) {
  const token = await signSessionToken({
    userId: sessionData.customerId,
    customerId: sessionData.customerId,
    storeId: sessionData.storeId,
    role: 'CUSTOMER',
    name: sessionData.name,
    email: sessionData.email,
    phone: sessionData.phone ?? null,
    kind: 'customer',
  });
  cookies().set(CUSTOMER_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function registerCustomerAction(storeId: string, name: string, email: string, phone: string, password?: string) {
  try {
    const cleanName = name?.trim() || '';
    const cleanEmail = email?.trim().toLowerCase() || '';
    const cleanPhone = phone?.trim() || '';
    if (!cleanName || (!cleanEmail && !cleanPhone)) {
      return { success: false, error: 'الاسم ورقم الهاتف أو الإيميل مطلوبة' };
    }

    const rl = await enforceServerRateLimit({
      scope: 'auth:customer:register',
      identifierSuffix: storeId,
      maxRequests: 12,
      windowMs: 15 * 60 * 1000,
    });
    if (!rl.allowed) return { success: false, error: rl.error };
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { success: false, error: 'يرجى إدخال بريد إلكتروني صحيح' };
    }
    if (password !== undefined && password.trim().length < 6) {
      return { success: false, error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' };
    }

    const existingEmail = cleanEmail
      ? await prisma.customer.findFirst({
          where: {
            storeId,
            email: { equals: cleanEmail, mode: 'insensitive' },
          },
        })
      : null;
    if (existingEmail && (existingEmail.authProvider !== 'guest' || existingEmail.password)) {
      return { success: false, error: 'هذا الإيميل مسجل مسبقاً في هذا المتجر' };
    }

    const existingPhone = cleanPhone
      ? await prisma.customer.findUnique({ where: { storeId_phone: { storeId, phone: cleanPhone } } })
      : null;
    if (existingPhone && (existingPhone.authProvider !== 'guest' || existingPhone.password)) {
      return { success: false, error: 'رقم الهاتف مسجل مسبقاً في هذا المتجر' };
    }

    if (existingEmail && existingPhone && existingEmail.id !== existingPhone.id) {
      return { success: false, error: 'بيانات البريد الإلكتروني ورقم الهاتف مرتبطة بحسابين مختلفين' };
    }

    const hashedPassword = password ? await bcrypt.hash(password, 10) : null;
    const guestToUpgrade = existingPhone || existingEmail;

    const newCustomer = guestToUpgrade
      ? await prisma.customer.update({
          where: { id: guestToUpgrade.id },
          data: {
            name: cleanName,
            email: cleanEmail || guestToUpgrade.email || null,
            phone: cleanPhone || guestToUpgrade.phone || null,
            password: hashedPassword,
            authProvider: password ? 'credentials' : 'google',
            lastLoginAt: new Date(),
          },
        })
      : await prisma.customer.create({
          data: {
            storeId,
            name: cleanName,
            email: cleanEmail || null,
            phone: cleanPhone || null,
            password: hashedPassword,
            authProvider: password ? 'credentials' : 'google',
          },
        });

    const sessionData = {
      customerId: newCustomer.id,
      storeId: newCustomer.storeId,
      name: newCustomer.name,
      email: newCustomer.email,
      phone: newCustomer.phone,
    };

    await issueCustomerSessionCookie(sessionData);

    return { success: true, authenticated: true, customer: sessionData };
  } catch (error: any) {
    console.error('Customer Registration Error:', error);
    return { success: false, error: 'حدث خطأ غير متوقع أثناء التسجيل' };
  }
}

export async function loginCustomerAction(storeId: string, emailOrPhone: string, password?: string) {
  try {
    const cleanInput = emailOrPhone?.trim() || '';
    if (!cleanInput) {
      return { success: false, error: 'يرجى إدخال البريد الإلكتروني أو رقم الهاتف' };
    }
    const normalizedEmail = cleanInput.includes('@') ? cleanInput.toLowerCase() : cleanInput;

    const rl = await enforceServerRateLimit({
      scope: 'auth:customer:login',
      identifierSuffix: `${storeId}:${normalizedEmail}`,
      maxRequests: 15,
      windowMs: 10 * 60 * 1000,
    });
    if (!rl.allowed) return { success: false, error: rl.error };

    const customer = await prisma.customer.findFirst({
      where: {
        storeId,
        OR: [
          { email: { equals: normalizedEmail, mode: 'insensitive' } },
          { phone: cleanInput },
        ],
      },
    });

    if (!customer) {
      return { success: false, error: 'الحساب غير موجود في هذا المتجر' };
    }

    if (customer.password) {
      if (!password) {
        return { success: false, error: 'يرجى إدخال كلمة المرور' };
      }
      const isMatch = await bcrypt.compare(password, customer.password);
      if (!isMatch) {
        return { success: false, error: 'كلمة المرور غير صحيحة' };
      }
    } else if (password) {
      return { success: false, error: 'هذا الحساب مسجل باستخدام جوجل' };
    }

    await prisma.customer.update({
      where: { id: customer.id },
      data: { lastLoginAt: new Date() },
    }).catch(() => {});

    const sessionData = {
      customerId: customer.id,
      storeId: customer.storeId,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    };

    await issueCustomerSessionCookie(sessionData);

    return { success: true, authenticated: true, customer: sessionData };
  } catch (error: any) {
    console.error('Customer Login Error:', error);
    return { success: false, error: 'حدث خطأ غير متوقع أثناء تسجيل الدخول' };
  }
}

export async function logoutCustomerAction() {
  cookies().delete(CUSTOMER_SESSION_COOKIE);
  cookies().delete(CUSTOMER_OTP_COOKIE);
  return { success: true };
}

export async function getCurrentCustomerAction() {
  try {
    const token = cookies().get(CUSTOMER_SESSION_COOKIE)?.value;
    if (!token) return null;
    const payload = await verifySessionToken(token);
    if (!payload || payload.kind !== 'customer' || !payload.customerId) {
      return null;
    }
    return {
      customerId: payload.customerId,
      storeId: payload.storeId,
      name: payload.name || '',
      email: payload.email ?? null,
      phone: payload.phone ?? null,
    };
  } catch {
    return null;
  }
}

export async function changeCustomerPasswordAction(oldPassword: string, newPassword: string) {
  try {
    const session = await getCurrentCustomerAction();
    if (!session) return { success: false, error: 'غير مسجل الدخول' };

    const customer = await prisma.customer.findUnique({ where: { id: session.customerId } });
    if (!customer) return { success: false, error: 'العميل غير موجود' };
    if (!customer.password) return { success: false, error: 'هذا الحساب مسجل عبر جوجل، لا يمكن تغيير كلمة المرور' };

    const isMatch = await bcrypt.compare(oldPassword, customer.password);
    if (!isMatch) return { success: false, error: 'كلمة المرور الحالية غير صحيحة' };

    const hashed = await bcrypt.hash(newPassword, 10);
    await prisma.customer.update({
      where: { id: customer.id },
      data: { password: hashed },
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteCustomerAccountAction() {
  return {
    success: false,
    error: 'خاصية حذف الحساب غير متاحة، يمكنك تسجيل الخروج من حسابك فقط.',
  };
}

export async function customerForgotPasswordAction(storeId: string, email: string) {
  try {
    const cleanEmail = email?.trim().toLowerCase() || '';
    if (!cleanEmail) return { success: false, error: 'يرجى إدخال البريد الإلكتروني' };
    const rl = await enforceServerRateLimit({
      scope: 'auth:otp:send',
      identifierSuffix: `${storeId}:${cleanEmail}`,
      maxRequests: 6,
      windowMs: 10 * 60 * 1000,
    });
    if (!rl.allowed) return { success: false, error: rl.error };
    const customer = await prisma.customer.findFirst({
      where: {
        storeId,
        email: { equals: cleanEmail, mode: 'insensitive' },
      },
    });
    if (!customer) return { success: false, error: 'البريد الإلكتروني غير مسجل' };
    if (!customer.password) return { success: false, error: 'هذا الحساب مسجل عبر جوجل' };

    const targetEmail = customer.email || cleanEmail;
    const token = Math.random().toString(36).substring(2, 15);
    const expiry = new Date(Date.now() + 1000 * 60 * 60);

    await prisma.customer.update({
      where: { id: customer.id },
      data: { resetToken: token, resetTokenExpiry: expiry },
    });

    const store = await prisma.store.findUnique({ where: { id: storeId } });
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3000';
    const resetLink = `${baseUrl}/store/${store?.slug}/reset-password?token=${token}&email=${encodeURIComponent(targetEmail)}`;

    await sendEmail({
      to: targetEmail,
      subject: `إعادة تعيين كلمة المرور - متجر ${store?.name}`,
      html: `
        <div dir='rtl' style='font-family: Arial; padding: 20px;'>
          <h2>إعادة تعيين كلمة المرور</h2>
          <p>لقد طلبت إعادة تعيين كلمة المرور الخاصة بك في متجر ${store?.name}.</p>
          <p>اضغط على الرابط التالي لإنشاء كلمة مرور جديدة:</p>
          <a href='${resetLink}' style='background: #6366f1; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin-top: 10px;'>تعيين كلمة المرور</a>
          <p style='margin-top: 20px; color: #666; font-size: 12px;'>هذا الرابط صالح لمدة ساعة واحدة فقط.</p>
        </div>
      `,
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function resetCustomerPasswordAction(slug: string, email: string, token: string, newPassword: string) {
  try {
    const cleanEmail = email?.trim().toLowerCase() || '';
    if (!cleanEmail || !token || !newPassword || newPassword.length < 6) {
      return { success: false, error: 'بيانات غير مكتملة أو كلمة المرور قصيرة جداً (6 أحرف على الأقل)' };
    }
    const store = await prisma.store.findFirst({ where: { OR: [{ slug }, { id: slug }] } });
    if (!store) return { success: false, error: 'المتجر غير موجود' };

    const customer = await prisma.customer.findFirst({
      where: {
        storeId: store.id,
        email: { equals: cleanEmail, mode: 'insensitive' },
        resetToken: token,
      },
    });
    if (!customer || !customer.resetTokenExpiry || customer.resetTokenExpiry < new Date()) {
      return { success: false, error: 'رابط إعادة التعيين غير صالح أو منتهي الصلاحية' };
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        password: hashedPassword,
        resetToken: null,
        resetTokenExpiry: null,
      },
    });

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'تعذر تحديث كلمة المرور' };
  }
}

export async function sendCustomerVerificationCodeAction(emailOrPhone: string, name: string) {
  try {
    const cleanTarget = emailOrPhone?.trim() || '';
    const normalizedTarget = cleanTarget.includes('@') ? cleanTarget.toLowerCase() : cleanTarget;
    const rl = await enforceServerRateLimit({
      scope: 'auth:otp:send',
      identifierSuffix: normalizedTarget,
      maxRequests: 6,
      windowMs: 10 * 60 * 1000,
    });
    if (!rl.allowed) return { success: false, error: rl.error };
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    const challenge = await createOtpChallengeToken(normalizedTarget, code, 600);

    cookies().set(CUSTOMER_OTP_COOKIE, challenge, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 600,
    });

    if (normalizedTarget.includes('@')) {
      const result = await sendEmail({
        to: normalizedTarget,
        subject: 'كود التحقق الخاص بك من منصة سِين',
        html: EmailTemplates.VerificationCode(name, code),
      });
      if (!result.success && !result.simulated) {
        return { success: false, error: 'فشل إرسال كود التحقق للبريد الإلكتروني.' };
      }
    } else {
      const result = await sendWhatsAppMessage({
        to: normalizedTarget,
        message: `مرحباً ${name}،\nكود التحقق الخاص بك هو: *${code}*\nلا تشارك هذا الكود مع أحد.`,
      });
      if (!result.success && !result.simulated) {
        return { success: false, error: 'فشل إرسال كود التحقق لرقم الهاتف.' };
      }
    }

    return { success: true };
  } catch (error) {
    console.error('Error sending customer verification code:', error);
    return { success: false, error: 'حدث خطأ في النظام، يرجى المحاولة لاحقاً.' };
  }
}

export async function verifyCustomerOtpAction(emailOrPhone: string, code: string, customerId: string) {
  try {
    const cleanTarget = emailOrPhone?.trim() || '';
    const normalizedTarget = cleanTarget.includes('@') ? cleanTarget.toLowerCase() : cleanTarget;
    const rl = await enforceServerRateLimit({
      scope: 'auth:otp:verify',
      identifierSuffix: normalizedTarget,
      maxRequests: 10,
      windowMs: 10 * 60 * 1000,
    });
    if (!rl.allowed) return { success: false, error: rl.error };
    const challengeToken = cookies().get(CUSTOMER_OTP_COOKIE)?.value;
    const valid = await verifyOtpChallengeToken(challengeToken, normalizedTarget, code);
    if (!valid) {
      return { success: false, error: 'كود التحقق غير صحيح أو منتهي الصلاحية' };
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) {
      return { success: false, error: 'الحساب غير موجود' };
    }

    await prisma.customer.update({
      where: { id: customer.id },
      data: { lastLoginAt: new Date() },
    }).catch(() => {});

    const sessionData = {
      customerId: customer.id,
      storeId: customer.storeId,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    };

    await issueCustomerSessionCookie(sessionData);
    cookies().delete(CUSTOMER_OTP_COOKIE);
    return { success: true, customer: sessionData };
  } catch {
    return { success: false, error: 'حدث خطأ أثناء التحقق من الرمز' };
  }
}

export async function recordCustomerVisitAction(storeId: string) {
  try {
    const session = await getCurrentCustomerAction();
    if (!session || session.storeId !== storeId) {
      return { success: false };
    }
    const cust = await prisma.customer.findUnique({
      where: { id: session.customerId },
      select: { id: true, lastLoginAt: true },
    });
    if (!cust) return { success: false };

    const lastMs = cust.lastLoginAt ? new Date(cust.lastLoginAt).getTime() : 0;
    if (Date.now() - lastMs > 3 * 60 * 1000) {
      await prisma.customer.update({
        where: { id: cust.id },
        data: { lastLoginAt: new Date() },
      });
    }
    return { success: true };
  } catch {
    return { success: false };
  }
}

export async function getCustomerProfileAction(storeId: string) {
  try {
    const session = await getCurrentCustomerAction();
    if (!session || session.storeId !== storeId) {
      return { success: false, error: 'غير مسجل الدخول' };
    }

    const customer = await prisma.customer.findUnique({
      where: { id: session.customerId },
      select: {
        id: true,
        storeId: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        authProvider: true,
        ordersCount: true,
        totalSpent: true,
        createdAt: true,
      },
    });

    if (!customer || customer.storeId !== storeId) {
      return { success: false, error: 'الحساب غير موجود' };
    }

    return { success: true, profile: customer };
  } catch (err: any) {
    console.error('getCustomerProfileAction error:', err);
    return { success: false, error: 'تعذر تحميل بيانات الملف الشخصي' };
  }
}

export async function updateCustomerProfileAction(
  storeId: string,
  data: { name: string; phone?: string; email?: string; avatarUrl?: string | null }
) {
  try {
    const session = await getCurrentCustomerAction();
    if (!session || session.storeId !== storeId) {
      return { success: false, error: 'غير مسجل الدخول' };
    }

    const existing = await prisma.customer.findUnique({
      where: { id: session.customerId },
    });
    if (!existing || existing.storeId !== storeId) {
      return { success: false, error: 'الحساب غير موجود' };
    }

    const cleanName = data.name?.trim() || '';
    if (cleanName.length < 2) {
      return { success: false, error: 'يرجى إدخال الاسم الكامل بشكل صحيح' };
    }

    const cleanPhone = data.phone !== undefined ? data.phone.trim() : existing.phone || '';
    if (cleanPhone) {
      const phoneConflict = await prisma.customer.findFirst({
        where: {
          storeId,
          phone: cleanPhone,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (phoneConflict) {
        return { success: false, error: 'رقم الجوال مستخدم لحساب آخر في هذا المتجر' };
      }
    }

    let nextEmail = existing.email;
    if (!existing.email && data.email && data.email.trim()) {
      const candidateEmail = data.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidateEmail)) {
        return { success: false, error: 'صيغة البريد الإلكتروني غير صحيحة' };
      }
      const emailConflict = await prisma.customer.findFirst({
        where: {
          storeId,
          email: { equals: candidateEmail, mode: 'insensitive' },
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (emailConflict) {
        return { success: false, error: 'البريد الإلكتروني مرتبط بحساب آخر في هذا المتجر' };
      }
      nextEmail = candidateEmail;
    }

    let nextAvatarUrl = existing.avatarUrl;
    if (data.avatarUrl === null || data.avatarUrl === '') {
      nextAvatarUrl = null;
    } else if (typeof data.avatarUrl === 'string' && data.avatarUrl.trim()) {
      const trimmedAvatar = data.avatarUrl.trim();
      const isAllowedAvatar =
        trimmedAvatar.startsWith('data:image/') ||
        trimmedAvatar.startsWith('https://') ||
        trimmedAvatar.startsWith('http://') ||
        trimmedAvatar.startsWith('/api/');
      if (!isAllowedAvatar || trimmedAvatar.length > 450_000) {
        return { success: false, error: 'تنسيق أو حجم الصورة الشخصية غير صالح' };
      }
      nextAvatarUrl = trimmedAvatar;
    }

    if (!cleanPhone && !nextEmail) {
      return { success: false, error: 'يجب توفر بريد إلكتروني أو رقم جوال واحد على الأقل' };
    }

    const updated = await prisma.customer.update({
      where: { id: existing.id },
      data: {
        name: cleanName,
        phone: cleanPhone || null,
        email: nextEmail,
        avatarUrl: nextAvatarUrl,
      },
      select: {
        id: true,
        storeId: true,
        name: true,
        email: true,
        phone: true,
        avatarUrl: true,
        authProvider: true,
      },
    });

    const sessionData = {
      customerId: updated.id,
      storeId: updated.storeId,
      name: updated.name,
      email: updated.email,
      phone: updated.phone,
    };
    await issueCustomerSessionCookie(sessionData);

    return {
      success: true,
      customer: sessionData,
      profile: updated,
    };
  } catch (err: any) {
    console.error('updateCustomerProfileAction error:', err);
    return { success: false, error: 'تعذر حفظ التغييرات، حاول مرة أخرى' };
  }
}
