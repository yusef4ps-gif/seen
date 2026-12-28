'use server';

import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/app/actions/auth';
import { enforceServerRateLimit } from '@/lib/rate-limit';
import { AiProvider, executeWithAiFailover } from '@/lib/ai-resilience';
import { measureOperation } from '@/lib/observability';

// Helper to resolve primary AI provider + all configured fallback provider keys
async function getAiConfig(): Promise<{
  preferredProvider: AiProvider;
  keys: { gemini: string; openai: string };
}> {
  const [providerRow, openaiRow, geminiRow] = await Promise.all([
    prisma.siteContent.findUnique({ where: { key: 'ai_provider' } }),
    prisma.siteContent.findUnique({ where: { key: 'ai_openai_api_key' } }),
    prisma.siteContent.findUnique({ where: { key: 'ai_gemini_api_key' } }),
  ]);

  const preferredProvider: AiProvider =
    providerRow?.value === 'openai' ? 'openai' : 'gemini';

  return {
    preferredProvider,
    keys: {
      openai: openaiRow?.value || process.env.OPENAI_API_KEY || '',
      gemini: geminiRow?.value || process.env.GEMINI_API_KEY || '',
    },
  };
}

export async function generateCampaignAction(prompt: string, storeName: string, storeSlug: string, storeCity: string) {
  try {
    const auth = await requireAuth();
    const rl = await enforceServerRateLimit({
      scope: 'ai:generate',
      identifierSuffix: auth.userId,
      maxRequests: 20,
      windowMs: 10 * 60 * 1000,
      errorMessage: 'تم تجاوز الحد المؤقت لطلبات الذكاء الاصطناعي. يرجى الانتظار قليلاً.',
    });
    if (!rl.allowed) {
      return { success: false, error: rl.error || 'RATE_LIMITED' };
    }

    const { preferredProvider, keys } = await getAiConfig();
    if (!keys.gemini && !keys.openai) {
      throw new Error('API_KEY_MISSING');
    }

    const systemPrompt = `
      أنت مستشار ذكاء اصطناعي متخصص في كتابة حملات تسويقية وإعلانات جذابة لمتاجر إلكترونية.
      اسم المتجر: ${storeName}
      رابط المتجر: https://seens.net/store/${storeSlug}
      المدينة المستهدفة: ${storeCity}

      المطلوب:
      بناءً على الهدف التالي من التاجر: "${prompt}"
      اكتب رسالة واتساب تسويقية احترافية ومقنعة (نص الإعلان فقط بدون مقدمات لك)، مع استخدام الإيموجيز المناسبة، وتنسيقات الواتساب (*للنص العريض*، _للنص المائل_). 
      في نهاية الرسالة أضف رابط المتجر أو عبارة تحث على الشراء (Call to action).
    `;

    const { result, usedProvider, failoverUsed } = await measureOperation(
      'ai:generate_campaign',
      () =>
        executeWithAiFailover({
          preferredProvider,
          keys,
          execute: async (activeProvider, apiKey) => {
            if (activeProvider === 'openai') {
              const openai = new OpenAI({ apiKey });
              const response = await openai.chat.completions.create({
                model: 'gpt-4o',
                messages: [{ role: 'system', content: systemPrompt }],
              });
              return response.choices[0]?.message?.content?.trim() || '';
            }
            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: 'gemini-3.6-flash' });
            const genRes = await model.generateContent(systemPrompt);
            const response = await genRes.response;
            return response.text().trim();
          },
        }),
      { slowThresholdMs: 6000, metadata: { preferredProvider } }
    );

    return { success: true, text: result, usedProvider, failoverUsed };
  } catch (error: any) {
    console.error('Error generating AI campaign:', error);
    return { success: false, error: error.message === 'API_KEY_MISSING' ? 'MISSING_KEY' : 'FAILED' };
  }
}

export async function generateAdDesignAction(prompt: string, storeName: string, imageBase64?: string, mimeType?: string) {
  try {
    const auth = await requireAuth();
    const rl = await enforceServerRateLimit({
      scope: 'ai:generate',
      identifierSuffix: auth.userId,
      maxRequests: 20,
      windowMs: 10 * 60 * 1000,
      errorMessage: 'تم تجاوز الحد المؤقت لطلبات الذكاء الاصطناعي. يرجى الانتظار قليلاً.',
    });
    if (!rl.allowed) {
      return { success: false, error: rl.error || 'RATE_LIMITED' };
    }

    const { preferredProvider, keys } = await getAiConfig();
    if (!keys.gemini && !keys.openai) {
      throw new Error('API_KEY_MISSING');
    }

    const systemPrompt = `
      You are an expert AI Marketing Designer and Art Director for e-commerce.
      Store Name: ${storeName}
      User Request: ${prompt}
      
      Your job is to act as a data extractor for a graphic design template.
      Analyze the user request and the provided image (if any) to extract key specifications of the product (mobile phone, perfume, food, etc.).
      If the user doesn't provide specific details, make a highly educated guess for the specific product mentioned, or invent compelling marketing values based on the product category.
      
      Respond STRICTLY in JSON format with the following keys:
      - "deviceName": (string) The exact name of the product (e.g., "iPhone 15 Pro Max", "عطر سوفاج", "وجبة برجر").
      - "features": (array of objects) Generate 3 to 5 key features based on the product type. Each object MUST have:
          - "label": (string) Short title (e.g., "السعة", "الرام", "الحجم", "الرائحة", "السعرات").
          - "value": (string) The value (e.g., "256 جيجا", "12 جيجا", "100 مل", "أخشاب وزهور", "500 كالوري").
      - "price": (string) Price in local currency (e.g., "2470 سعودي", "150 درهم").
      - "priceUsd": (string) Price in USD (e.g., "$650", "$40").
      - "badge": (string) A promotional badge or urgency tag (e.g., "خصم خاص", "حصري", "جديد").
      - "primaryColor": (string) A hex color code representing the main theme color of the product/brand (e.g., "#FFB000", "#1E3A8A").
      - "secondaryColor": (string) A contrasting hex color code for accents or text against the primary color (e.g., "#FFFFFF", "#0F172A").
      
      No markdown, no backticks, ONLY pure JSON object.
    `;

    const { result, usedProvider, failoverUsed } = await measureOperation(
      'ai:generate_ad_design',
      () =>
        executeWithAiFailover({
          preferredProvider,
          keys,
          execute: async (activeProvider, apiKey) => {
            if (activeProvider === 'openai') {
              const openai = new OpenAI({ apiKey });
              const messages: any[] = [{ role: 'system', content: systemPrompt }];

              if (imageBase64 && mimeType) {
                messages.push({
                  role: 'user',
                  content: [
                    { type: 'text', text: 'Analyze this product image according to the instructions.' },
                    { type: 'image_url', image_url: { url: imageBase64 } },
                  ],
                });
              } else {
                messages.push({ role: 'user', content: 'Generate the data based on my request.' });
              }

              const response = await openai.chat.completions.create({
                model: 'gpt-4o',
                messages,
                response_format: { type: 'json_object' },
              });

              return JSON.parse(response.choices[0]?.message?.content || '{}');
            }

            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: 'gemini-3.6-flash' });

            const content: any[] = [systemPrompt];
            if (imageBase64 && mimeType) {
              content.push({
                inlineData: {
                  data: imageBase64.split(',')[1] || imageBase64,
                  mimeType,
                },
              });
            }

            const genRes = await model.generateContent(content);
            const response = await genRes.response;
            let text = response.text().trim();
            text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
            return JSON.parse(text);
          },
        }),
      { slowThresholdMs: 7000, metadata: { preferredProvider } }
    );

    return { success: true, data: result, usedProvider, failoverUsed };
  } catch (error: any) {
    console.error('Error generating Ad Design:', error);
    return { success: false, error: error.message === 'API_KEY_MISSING' ? 'MISSING_KEY' : 'FAILED' };
  }
}

export async function generateLegalPageAction(storeName: string, category: string, pageType: string) {
  try {
    const auth = await requireAuth();
    const rl = await enforceServerRateLimit({
      scope: 'ai:generate',
      identifierSuffix: auth.userId,
      maxRequests: 20,
      windowMs: 10 * 60 * 1000,
      errorMessage: 'تم تجاوز الحد المؤقت لطلبات التوليد. يرجى الانتظار قليلاً.',
    });
    if (!rl.allowed) {
      return { success: false, error: rl.error };
    }

    const titles: Record<string, string> = {
      privacy: 'سياسة الخصوصية',
      terms: 'الشروط والأحكام',
      returns: 'سياسة الاستبدال والاسترجاع',
      shipping: 'سياسة الشحن والتوصيل'
    };
    const title = titles[pageType] || pageType;
    return {
      success: true,
      text: `### ${title} - متجر ${storeName}\n\nنرحب بكم في متجر **${storeName}** المتخصص في **${category}**.\n\nنلتزم بتقديم تجربة تسوق موثوقة وآمنة وفق أفضل الممارسات التجارية والمعايير المعتمدة في منصة سِين.\n\n1. **الالتزام والجودة:** نحرص على مطابقة كافة المنتجات للمواصفات المعروضة وتوفير الدعم اللازم لكافة العملاء.\n2. **الحقوق والواجبات:** يحق للعميل التواصل معنا عبر قنوات الدعم الرسمية لأي استفسار أو طلب مساعدة.\n3. **التواصل:** لأي استفسار يرجى التواصل مع فريق دعم المتجر عبر بيانات الاتصال الموضحة في المتجر.`
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function checkAiAccessAction(storeSlug?: string) {
  try {
    const globalRow = await prisma.siteContent.findUnique({ where: { key: 'ai_enabled' } });
    const globalEnabled = globalRow ? globalRow.value !== 'false' : true;
    if (!globalEnabled) return { success: true, allowed: false };

    if (!storeSlug) return { success: true, allowed: globalEnabled };

    const store = await prisma.store.findUnique({ where: { slug: storeSlug } });
    if (!store) return { success: true, allowed: globalEnabled };

    if (store.themeConfig) {
      try {
        const cfg = JSON.parse(store.themeConfig);
        if (cfg.hideAi === true) return { success: true, allowed: false };
      } catch {}
    }

    if (store.storeServices) {
      try {
        const svcs = JSON.parse(store.storeServices);
        if (svcs && svcs.aiAdvisor === false) return { success: true, allowed: false };
      } catch {}
    }

    return { success: true, allowed: true };
  } catch {
    return { success: true, allowed: true };
  }
}
