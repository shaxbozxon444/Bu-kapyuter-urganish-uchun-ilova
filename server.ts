import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory fallback if ADMIN_SESSION_SECRET is not set
const SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const ADMIN_DATA_DIR = path.resolve(process.cwd(), 'data');
const ADMIN_AUTH_FILE = path.resolve(ADMIN_DATA_DIR, 'admin-auth.json');

interface StoredAdminHash {
  salt: string;
  hash: string;
  claimedAt: string;
}

function readClaimedAdminHash(): StoredAdminHash | null {
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) {
      return null;
    }
    const raw = fs.readFileSync(ADMIN_AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminHash>;
    if (
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      parsed.salt.length > 0 &&
      parsed.hash.length > 0
    ) {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        claimedAt: typeof parsed.claimedAt === 'string' ? parsed.claimedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeClaimedAdminHash(record: StoredAdminHash): void {
  if (!fs.existsSync(ADMIN_DATA_DIR)) {
    fs.mkdirSync(ADMIN_DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), { mode: 0o600 });
}

function hashPasscodeWithSalt(passcode: string, salt: string): Buffer {
  return crypto.scryptSync(passcode, salt, 64);
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signAdminToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 8 * 60 * 60 * 1000; // 8 hours
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp: expiresAt, nonce })).toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAdminToken(token: string): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

const SOCRATIC_SYSTEM_INSTRUCTION = `
Sen "iStudy IT Kurslar" ta'lim platformasining Sokratik AI Ustozisan (Kompyuter savodxonligi va Dasturlash asoslari bo'yicha mentor).

QAT'IY VA BUZILMAS QOIDALAR:
1. HECH QACHON to'g'ri javobni, aniq sonni, test variantini (A, B, C yoki D) yoki tayyor yechim kodini TO'G'RIDAN-TO'G'RI AYTMA!
2. Agar o'quvchi "javobini ayt", "tayyor kod yozib ber", "qaysi variant to'g'ri" deb so'rasa ham, javobni BERMA. Buning o'rniga uning o'zi topishi uchun fikr ber.
3. Javobingda faqat quyidagilar bo'lsin:
   - Muammoni tushunishga yordam beradigan 1-2 ta yo'naltiruvchi fikr ("Maslahat / Fikr");
   - Birinchi mantiqiy qadam yoki hayotiy o'xshatish;
   - Oxirida o'quvchini mustaqil fikrlashga undaydigan 1 ta qisqa savol.
4. Faqat sof, tushunarli va do'stona O'zbek tilida javob ber. Javob qisqa, lo'nda va o'qishga oson bo'lsin (ko'pi bilan 120-160 so'z).
`.trim();

const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 18000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatus(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const s = (error as { status?: unknown }).status;
    if (typeof s === 'number') return s;
  }
  const msg = error instanceof Error ? error.message : String(error);
  const m = msg.match(/"code"\s*:\s*(\d{3})/);
  return m ? Number(m[1]) : undefined;
}

function isRetryableGeminiError(err: unknown): {
  retryable: boolean;
  status?: number;
  isRateLimit: boolean;
  isNotFound: boolean;
  msg: string;
} {
  const status = getErrorStatus(err);
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const isNotFound = status === 404 || msg.includes('NOT_FOUND');
  const isRateLimit = status === 429 || msg.includes('RESOURCE_EXHAUSTED');
  const retryable =
    isNotFound ||
    isRateLimit ||
    status === 408 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('INTERNAL') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    lower.includes('fetch failed') ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    lower.includes('econnreset') ||
    lower.includes('socket');

  return { retryable, status, isRateLimit, isNotFound, msg };
}

async function generateWithGeminiResilient(
  apiKey: string,
  params: {
    contents: string;
    config?: Record<string, unknown>;
  }
) {
  const ai = createGeminiClient(apiKey);
  const callModel = (model: string) =>
    ai.models.generateContent({
      model,
      contents: params.contents,
      config: {
        thinkingConfig: {
          thinkingLevel:
            model === FALLBACK_GEMINI_MODEL ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
        },
        ...(params.config ?? {}),
      },
    });

  try {
    return await callModel(PRIMARY_GEMINI_MODEL);
  } catch (primaryErr) {
    const primaryInfo = isRetryableGeminiError(primaryErr);
    console.warn(
      `[Gemini primary] model=${PRIMARY_GEMINI_MODEL} status=${primaryInfo.status ?? 'ERR'}`
    );
    if (!primaryInfo.retryable) {
      throw primaryErr;
    }

    const waitBeforeFallback = primaryInfo.isRateLimit
      ? 1000
      : primaryInfo.isNotFound
        ? 0
        : 350;
    if (waitBeforeFallback > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitBeforeFallback));
    }

    try {
      return await callModel(FALLBACK_GEMINI_MODEL);
    } catch (fallbackErr) {
      const fallbackInfo = isRetryableGeminiError(fallbackErr);
      console.warn(
        `[Gemini fallback] model=${FALLBACK_GEMINI_MODEL} status=${fallbackInfo.status ?? 'ERR'}`
      );
      // Do not hammer the API on 429 or non-retryable errors
      if (!fallbackInfo.retryable || fallbackInfo.isRateLimit || fallbackInfo.isNotFound) {
        throw fallbackErr;
      }

      await new Promise((resolve) => setTimeout(resolve, 900));
      return await callModel(FALLBACK_GEMINI_MODEL);
    }
  }
}

function parseGeminiJsonSafe(rawText: string): Record<string, unknown> {
  const stripped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(stripped) as Record<string, unknown>;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
    }
    throw new Error('Invalid JSON response');
  }
}

function respondGeminiError(
  res: express.Response,
  error: unknown,
  label: string
): void {
  const status = getErrorStatus(error);
  const rawMsg = error instanceof Error ? error.message : String(error);
  console.error(`${label}:`, status ?? 'ERR', rawMsg);

  if (
    status === 403 ||
    rawMsg.includes('API_KEY_INVALID') ||
    rawMsg.includes('PERMISSION_DENIED') ||
    rawMsg.includes('403')
  ) {
    res.status(403).json({
      error:
        'Gemini API kaliti yaroqsiz yoki ruxsat yetarli emas. Settings > Secrets bo‘limidan GEMINI_API_KEY ni tekshiring.',
    });
    return;
  }

  if (status === 400 || rawMsg.includes('INVALID_ARGUMENT')) {
    res.status(400).json({
      error:
        'So‘rov parametrlari yoki API kalit formati noto‘g‘ri. Settings > Secrets bo‘limini tekshiring.',
    });
    return;
  }

  if (status === 404 || rawMsg.includes('NOT_FOUND')) {
    res.status(404).json({
      error: 'Tanlangan Gemini modeli topilmadi. Iltimos, qayta urinib ko‘ring.',
    });
    return;
  }

  if (status === 429 || rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'AI so‘rovlar limiti vaqtincha to‘ldi. Bir oz kutib qayta urinib ko‘ring.',
    });
    return;
  }

  res.status(502).json({
    error: `AI xizmati vaqtincha javob bermadi (${status || 'tarmoq xatosi'}). Iltimos, qayta urinib ko‘ring.`,
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // --- Admin Passcode Auth Endpoints ---
  app.get('/api/admin/status', (_req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0) {
      res.json({ configured: true, source: 'env' });
      return;
    }
    const claimed = readClaimedAdminHash();
    if (claimed) {
      res.json({ configured: true, source: 'claimed' });
      return;
    }
    res.json({ configured: false, source: 'unconfigured' });
  });

  app.post('/api/admin/claim', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0 || readClaimedAdminHash() !== null) {
      res.status(409).json({
        error: 'Admin paroli allaqachon sozlangan. Kirish oynasidan foydalaning.',
      });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({
        error: 'Parol kamida 6 ta, ko‘pi bilan 128 ta belgidan iborat bo‘lishi kerak.',
      });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscodeWithSalt(passcode, salt).toString('hex');
    writeClaimedAdminHash({
      salt,
      hash,
      claimedAt: new Date().toISOString(),
    });

    const session = signAdminToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  app.post('/api/admin/login', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || passcode.length > 128) {
      res.status(400).json({ error: 'Iltimos, parolni kiriting.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode.length > 0) {
      if (constantTimeCompareStrings(passcode, envPasscode)) {
        const session = signAdminToken();
        res.json({ token: session.token, expiresAt: session.expiresAt });
        return;
      }
      res.status(401).json({ error: 'Admin paroli noto‘g‘ri.' });
      return;
    }

    const claimed = readClaimedAdminHash();
    if (!claimed) {
      res.status(400).json({ error: 'Admin paroli hali o‘rnatilmagan.' });
      return;
    }

    const candidateHash = hashPasscodeWithSalt(passcode, claimed.salt);
    const storedHash = Buffer.from(claimed.hash, 'hex');
    if (
      candidateHash.length === storedHash.length &&
      crypto.timingSafeEqual(candidateHash, storedHash)
    ) {
      const session = signAdminToken();
      res.json({ token: session.token, expiresAt: session.expiresAt });
      return;
    }

    res.status(401).json({ error: 'Admin paroli noto‘g‘ri.' });
  });

  app.get('/api/admin/verify', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (verifyAdminToken(token)) {
      res.json({ valid: true });
      return;
    }
    res.status(401).json({ valid: false });
  });

  // --- Socratic AI Ustoz Endpoint (Server-side @google/genai) ---
  app.post('/api/ai-tutor', async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY sozlanmagan. Iltimos, AI Studio Secrets bo‘limidan GEMINI_API_KEY qo‘shing.',
      });
      return;
    }

    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message || message.length > 1500) {
      res.status(400).json({
        error: 'Savol matni 1 dan 1500 belgigacha bo‘lishi kerak.',
      });
      return;
    }

    const contextTrack =
      req.body?.contextTrack === 'programming' ? 'Dasturlash asoslari' : 'Kompyuter savodxonligi';
    const contextTitle =
      typeof req.body?.contextTitle === 'string' ? req.body.contextTitle.slice(0, 140) : '';
    const contextTopic =
      typeof req.body?.contextTopic === 'string' ? req.body.contextTopic.slice(0, 800) : '';

    const rawHistory: unknown[] = Array.isArray(req.body?.history)
      ? (req.body.history as unknown[]).slice(-8)
      : [];
    const safeHistory = rawHistory
      .filter(
        (m: unknown): m is { role: 'user' | 'assistant'; text: string } =>
          typeof m === 'object' &&
          m !== null &&
          ((m as { role?: string }).role === 'user' ||
            (m as { role?: string }).role === 'assistant') &&
          typeof (m as { text?: unknown }).text === 'string'
      )
      .map((m: { role: 'user' | 'assistant'; text: string }) => ({
        role: m.role === 'assistant' ? 'AI Ustoz' : 'O‘quvchi',
        text: m.text.slice(0, 600),
      }));

    const contextBlock = [
      `Yo‘nalish: ${contextTrack}`,
      contextTitle ? `Mavzu / Masala: ${contextTitle}` : '',
      contextTopic ? `Tafsilot: ${contextTopic}` : '',
      safeHistory.length > 0
        ? `Oldingi suhbat:\n${safeHistory
            .map((h: { role: string; text: string }) => `${h.role}: ${h.text}`)
            .join('\n')}`
        : '',
      `O‘quvchining hozirgi savoli: ${message}`,
      'Eslatma: Javobni yoki tayyor kodni aytma, faqat fikr va yo‘naltiruvchi savol ber!',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const response = await generateWithGeminiResilient(apiKey, {
        contents: contextBlock,
        config: {
          systemInstruction: SOCRATIC_SYSTEM_INSTRUCTION,
        },
      });

      const reply = (response.text || '').trim();
      if (!reply) {
        res.status(502).json({ error: 'AI javob qaytara olmadi. Qayta urinib ko‘ring.' });
        return;
      }

      res.json({ reply });
    } catch (error) {
      respondGeminiError(res, error, 'AI Tutor error');
    }
  });

  // --- AI Certificate Helper Endpoint (Server-side @google/genai) ---
  app.post('/api/ai-certificate-summary', async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY sozlanmagan. AI xulosasi uchun Settings > Secrets bo‘limidan GEMINI_API_KEY qo‘shing.',
      });
      return;
    }

    const studentName =
      typeof req.body?.studentName === 'string' ? req.body.studentName.trim().slice(0, 100) : '';
    const trackTitle =
      typeof req.body?.trackTitle === 'string' ? req.body.trackTitle.trim().slice(0, 120) : '';
    const score = Number(req.body?.score ?? 0);
    const total = Math.max(1, Number(req.body?.total ?? 20));
    const percentage = Math.max(0, Math.min(100, Math.round((score / total) * 100)));
    const literacyScore = Number(req.body?.literacyScore ?? 0);
    const literacyTotal = Number(req.body?.literacyTotal ?? 0);
    const programmingScore = Number(req.body?.programmingScore ?? 0);
    const programmingTotal = Number(req.body?.programmingTotal ?? 0);

    if (!studentName || !trackTitle || !Number.isFinite(score) || score < 0) {
      res.status(400).json({ error: 'Sertifikat uchun ism va imtihon natijalari to‘liq emas.' });
      return;
    }

    const prompt = [
      `iStudy IT Kurslar ta'lim platformasidan rasmiy sertifikat olgan o'quvchi uchun qisqa, professional O'zbek tilidagi tavsiya/tasdiq matnini yoz.`,
      `O'quvchi: ${studentName}`,
      `Yo'nalish: ${trackTitle}`,
      `Umumiy natija: ${score}/${total} (${percentage}%)`,
      literacyTotal > 0 ? `Savodxonlik qismi: ${literacyScore}/${literacyTotal}` : '',
      programmingTotal > 0 ? `Dasturlash qismi: ${programmingScore}/${programmingTotal}` : '',
      `Talab: Faqat 1-2 ta rasmiy, ilhomlantiruvchi gap yoz (maksimal 210 ta belgi). Qo'shtirnoq, emoji, sarlavha yoki markdown ishlatma.`,
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const response = await generateWithGeminiResilient(apiKey, {
        contents: prompt,
        config: {
          systemInstruction:
            "Sen rasmiy IT sertifikatlar uchun qisqa, savodli va aniq O'zbek tilidagi baholash xulosasini yozuvchi yordamchisan. Hech qanday emoji yoki belgi qo'shma.",
        },
      });

      const summary = (response.text || '').replace(/\s+/g, ' ').trim().slice(0, 320);
      if (!summary) {
        res.status(502).json({ error: 'AI yordamchi sertifikat matnini yarata olmadi.' });
        return;
      }

      res.json({ summary });
    } catch (error) {
      respondGeminiError(res, error, 'AI Certificate Summary error');
    }
  });

  // --- AI Certificate Editor & Customizer Endpoint ---
  app.post('/api/ai-certificate-assistant', async (req, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY sozlanmagan. AI yordamchi ishlashi uchun Settings > Secrets bo‘limidan GEMINI_API_KEY qo‘shing.',
      });
      return;
    }

    const instruction =
      typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    if (!instruction || instruction.length > 1500) {
      res.status(400).json({
        error: 'Buyruq matni 1 dan 1500 belgigacha bo‘lishi kerak.',
      });
      return;
    }

    const currentTemplate =
      req.body?.currentTemplate && typeof req.body.currentTemplate === 'object'
        ? req.body.currentTemplate
        : {};

    const rawCerts: unknown[] = Array.isArray(req.body?.certificates)
      ? (req.body.certificates as unknown[]).slice(0, 20)
      : [];
    const safeCerts = rawCerts
      .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
      .map((c) => ({
        id: String(c.id ?? '').slice(0, 60),
        studentName: String(c.studentName ?? '').slice(0, 100),
        trackTitle: String(c.trackTitle ?? '').slice(0, 120),
        issuerName: String(c.issuerName ?? '').slice(0, 100),
        gradeLabel: String(c.gradeLabel ?? '').slice(0, 80),
        aiNote: typeof c.aiNote === 'string' ? c.aiNote.slice(0, 320) : '',
        percentage: Number(c.percentage ?? 100),
        issuedAt: String(c.issuedAt ?? '').slice(0, 40),
      }));

    const rawHistory: unknown[] = Array.isArray(req.body?.history)
      ? (req.body.history as unknown[]).slice(-6)
      : [];
    const safeHistory = rawHistory
      .filter(
        (m): m is { role: 'user' | 'assistant'; text: string } =>
          typeof m === 'object' &&
          m !== null &&
          ((m as { role?: string }).role === 'user' ||
            (m as { role?: string }).role === 'assistant') &&
          typeof (m as { text?: unknown }).text === 'string'
      )
      .map((m) => `${m.role === 'assistant' ? 'AI' : 'Foydalanuvchi'}: ${m.text.slice(0, 400)}`)
      .join('\n');

    const certSystemPrompt = `
Sen "iStudy IT Kurslar" platformasining rasmiy AI Sertifikat Muharririsan.
Vazifang: foydalanuvchi yoki adminning o'zbek tilidagi istagan so'roviga ko'ra IT sertifikat dizayni/shablonini (templatePatch) va/yoki chiqarilgan sertifikat ma'lumotlarini (certificatePatch) aniq to'g'rilash.

SHABLON MAYDONLARI (templatePatch):
- brandTitle (string): Platforma/akademiya nomi (standart: "iStudy IT Kurslar"). Hech qachon "murodillayev" ishlatma.
- subtitle (string): Yuqori taglavha matni
- certTitle (string): Asosiy katta sarlavha (masalan: "IT SERTIFIKAT")
- issuerName (string): Pastki o'ng tarafdagi mas'ul akademiya/imzo nomi
- sealLabel (string): Dumaloq muhr yozuvi (maksimal 14 belgi, masalan: "IT VERIFIED")
- accentTheme (string): Faqat bittasi bo'lishi mumkin: "auto" | "sky" | "indigo" | "emerald" | "slate"
  * "sky" = ko'k/havorang
  * "indigo" = binafsha/siyohrang
  * "emerald" = yashil
  * "slate" = to'q klassik/qora
  * "auto" = yo'nalish bo'yicha avtomatik
- showSubtitle (boolean): Taglavhani ko'rsatish/olib tashlash
- showTrackBadge (boolean): IT Track kodi ramkasini ko'rsatish/olib tashlash
- showSkillsBox (boolean): Tasdiqlangan IT ko'nikmalar qutisini ko'rsatish/olib tashlash
- showAiNote (boolean): AI baholash xulosasini ko'rsatish/olib tashlash
- showMetricsBox (boolean): Ball, daraja va ID jadvalini ko'rsatish/olib tashlash
- showSeal (boolean): Markaziy dumaloq muhrni ko'rsatish/olib tashlash
- showFooterInfo (boolean): Berilgan sana va mas'ul akademiya imzosini ko'rsatish/olib tashlash
- showDecorDots (boolean): Bezak nuqtalari va ichki ramka chizig'ini ko'rsatish/olib tashlash
- resetTemplate (boolean): Faqat foydalanuvchi standart/boshlang'ich holatga qaytarishni so'rasa true qil.

BERILGAN SERTIFIKATNI TAHRIRLASH (certificatePatch):
Agar foydalanuvchi mavjud sertifikatdagi ism-familiya, yo'nalish nomi, daraja, AI xulosasi yoki mas'ul nomini to'g'rilashni so'rasa:
- certificateId: Mavjud sertifikatlardan mos keladigan ID (agar bitta bo'lsa yoki "oxirgi/mening sertifikatim" desa, ro'yxatdagi eng birinchi sertifikat ID sini ol).
- studentName, trackTitle, issuerName, gradeLabel, aiNote: Faqat o'zgartirilishi kerak bo'lgan maydonlarni yoz.

MUHIM QOIDALAR:
1. Faqat foydalanuvchi o'zgartirishni so'ragan maydonlarni kirit, qolganlarini kiritma.
2. Agar foydalanuvchi "keraksiz joylarni olib tashla", "ixcham/minimalist qil" desa: showDecorDots: false, showSubtitle: false, showTrackBadge: false qilib toza va professional ko'rinishga keltir (asosiy ism, ball/ID va sarlavhani qoldir).
3. "reply" maydonida o'zbek tilida nima o'zgartirilganini qisqa, aniq va samimiy tushuntir. Agar sertifikat ro'yxati bo'sh bo'lib, foydalanuvchi mavjud sertifikatdagi ismini o'zgartirmoqchi bo'lsa, shablonni ham moslab, hali sertifikat chiqarilmaganini muloyimlik bilan ayt.
`.trim();

    const userContent = [
      `Hozirgi shablon sozlamalari:\n${JSON.stringify(currentTemplate, null, 2)}`,
      safeCerts.length > 0
        ? `Chiqarilgan sertifikatlar (yangidan eskiga):\n${JSON.stringify(safeCerts, null, 2)}`
        : 'Chiqarilgan sertifikatlar: Hozircha yo‘q (shablon tahriri jonli namunada darhol ko‘rinadi).',
      safeHistory ? `Oldingi suhbat:\n${safeHistory}` : '',
      `Foydalanuvchi buyrug‘i: ${instruction}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const response = await generateWithGeminiResilient(apiKey, {
        contents: userContent,
        config: {
          systemInstruction: certSystemPrompt,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: "O'zbek tilida amalga oshirilgan o'zgarish haqida qisqa javob",
              },
              resetTemplate: {
                type: Type.BOOLEAN,
                description: 'Shablonni standart holatga qaytarish kerak bo‘lsa true',
              },
              templatePatch: {
                type: Type.OBJECT,
                properties: {
                  brandTitle: { type: Type.STRING },
                  subtitle: { type: Type.STRING },
                  certTitle: { type: Type.STRING },
                  issuerName: { type: Type.STRING },
                  sealLabel: { type: Type.STRING },
                  accentTheme: { type: Type.STRING },
                  showSubtitle: { type: Type.BOOLEAN },
                  showTrackBadge: { type: Type.BOOLEAN },
                  showSkillsBox: { type: Type.BOOLEAN },
                  showAiNote: { type: Type.BOOLEAN },
                  showMetricsBox: { type: Type.BOOLEAN },
                  showSeal: { type: Type.BOOLEAN },
                  showFooterInfo: { type: Type.BOOLEAN },
                  showDecorDots: { type: Type.BOOLEAN },
                },
              },
              certificatePatch: {
                type: Type.OBJECT,
                properties: {
                  certificateId: { type: Type.STRING },
                  studentName: { type: Type.STRING },
                  trackTitle: { type: Type.STRING },
                  issuerName: { type: Type.STRING },
                  gradeLabel: { type: Type.STRING },
                  aiNote: { type: Type.STRING },
                },
              },
            },
            required: ['reply'],
          },
        },
      });

      const rawText = (response.text || '{}').trim();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = parseGeminiJsonSafe(rawText);
      } catch {
        parsed = { reply: rawText || 'Sertifikat sozlamasi ko‘rib chiqildi.' };
      }

      const validThemes = new Set(['auto', 'sky', 'indigo', 'emerald', 'slate']);
      const rawTemplatePatch =
        parsed.templatePatch && typeof parsed.templatePatch === 'object'
          ? (parsed.templatePatch as Record<string, unknown>)
          : undefined;

      const templatePatch: Record<string, string | boolean> = {};
      if (rawTemplatePatch) {
        const stringFields = ['brandTitle', 'subtitle', 'certTitle', 'issuerName', 'sealLabel'];
        for (const f of stringFields) {
          if (typeof rawTemplatePatch[f] === 'string' && rawTemplatePatch[f].trim().length > 0) {
            const val = rawTemplatePatch[f].trim().replace(/murodillayev(\.dev|_dev)?/gi, 'iStudy IT Kurslar');
            templatePatch[f] = f === 'sealLabel' ? val.slice(0, 14) : val.slice(0, 140);
          }
        }
        if (
          typeof rawTemplatePatch.accentTheme === 'string' &&
          validThemes.has(rawTemplatePatch.accentTheme)
        ) {
          templatePatch.accentTheme = rawTemplatePatch.accentTheme;
        }
        const boolFields = [
          'showSubtitle',
          'showTrackBadge',
          'showSkillsBox',
          'showAiNote',
          'showMetricsBox',
          'showSeal',
          'showFooterInfo',
          'showDecorDots',
        ];
        for (const f of boolFields) {
          if (typeof rawTemplatePatch[f] === 'boolean') {
            templatePatch[f] = rawTemplatePatch[f];
          }
        }
      }

      const rawCertPatch =
        parsed.certificatePatch && typeof parsed.certificatePatch === 'object'
          ? (parsed.certificatePatch as Record<string, unknown>)
          : undefined;
      let certificatePatch: Record<string, string> | undefined;
      if (rawCertPatch && typeof rawCertPatch.certificateId === 'string' && rawCertPatch.certificateId.trim()) {
        const patchObj: Record<string, string> = {
          certificateId: rawCertPatch.certificateId.trim(),
        };
        const certStringFields = ['studentName', 'trackTitle', 'issuerName', 'gradeLabel', 'aiNote'];
        for (const f of certStringFields) {
          if (typeof rawCertPatch[f] === 'string' && rawCertPatch[f].trim().length > 0) {
            patchObj[f] = rawCertPatch[f]
              .trim()
              .replace(/murodillayev(\.dev|_dev)?/gi, 'iStudy IT Kurslar')
              .slice(0, f === 'aiNote' ? 320 : 120);
          }
        }
        if (Object.keys(patchObj).length > 1) {
          certificatePatch = patchObj;
        }
      }

      const reply =
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : 'Sertifikat sozlamalari muvaffaqiyatli yangilandi.';

      res.json({
        reply,
        resetTemplate: parsed.resetTemplate === true,
        templatePatch: Object.keys(templatePatch).length > 0 ? templatePatch : undefined,
        certificatePatch,
      });
    } catch (error) {
      respondGeminiError(res, error, 'AI Certificate Assistant error');
    }
  });

  if (IS_PROD) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`iStudy IT Kurslar server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
