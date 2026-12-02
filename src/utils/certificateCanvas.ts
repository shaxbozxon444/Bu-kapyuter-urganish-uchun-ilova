import type { CertificateRecord } from '../data/curriculum';

const CERT_MEDIA_CACHE_KEY = 'codecraft_cert_media_v1';
const CERT_TEMPLATE_STORAGE_KEY = 'istudy_cert_template_v1';

interface CachedCertMedia {
  aiNote?: string;
}

export type CertificateAccentTheme = 'auto' | 'sky' | 'indigo' | 'emerald' | 'slate';

export interface CertificateTemplateConfig {
  brandTitle: string;
  subtitle: string;
  certTitle: string;
  issuerName: string;
  sealLabel: string;
  accentTheme: CertificateAccentTheme;
  showSubtitle: boolean;
  showTrackBadge: boolean;
  showSkillsBox: boolean;
  showAiNote: boolean;
  showMetricsBox: boolean;
  showSeal: boolean;
  showFooterInfo: boolean;
  showDecorDots: boolean;
}

export const DEFAULT_CERTIFICATE_TEMPLATE: CertificateTemplateConfig = {
  brandTitle: 'iStudy IT Kurslar',
  subtitle: 'AXBOROT TEXNOLOGIYALARI VA DASTURLASH TA’LIM PLATFORMASI',
  certTitle: 'IT SERTIFIKAT',
  issuerName: 'iStudy IT Kurslar',
  sealLabel: 'IT VERIFIED',
  accentTheme: 'auto',
  showSubtitle: true,
  showTrackBadge: true,
  showSkillsBox: true,
  showAiNote: true,
  showMetricsBox: true,
  showSeal: true,
  showFooterInfo: true,
  showDecorDots: true,
};

export function getCertificateTemplateConfig(): CertificateTemplateConfig {
  try {
    const raw = localStorage.getItem(CERT_TEMPLATE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CERTIFICATE_TEMPLATE };
    const parsed = JSON.parse(raw) as Partial<CertificateTemplateConfig>;
    const cleanBrand = (val?: string) =>
      val && !/murodillayev/i.test(val) ? val : DEFAULT_CERTIFICATE_TEMPLATE.brandTitle;
    return {
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      ...parsed,
      brandTitle: cleanBrand(parsed.brandTitle),
      issuerName: cleanBrand(parsed.issuerName),
    };
  } catch {
    return { ...DEFAULT_CERTIFICATE_TEMPLATE };
  }
}

export function saveCertificateTemplateConfig(config: CertificateTemplateConfig): void {
  try {
    localStorage.setItem(CERT_TEMPLATE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetCertificateTemplateConfig(): CertificateTemplateConfig {
  try {
    localStorage.removeItem(CERT_TEMPLATE_STORAGE_KEY);
  } catch {
    // Ignore
  }
  return { ...DEFAULT_CERTIFICATE_TEMPLATE };
}

export function saveCertMediaCache(certId: string, media: CachedCertMedia): void {
  try {
    const raw = localStorage.getItem(CERT_MEDIA_CACHE_KEY);
    const map: Record<string, CachedCertMedia> = raw ? JSON.parse(raw) : {};
    map[certId] = {
      ...(map[certId] || {}),
      ...media,
    };
    const keys = Object.keys(map);
    // Cap local cache to 12 most recent certificates so low-RAM/low-storage phones stay fast
    if (keys.length > 12) {
      for (const oldKey of keys.slice(0, keys.length - 12)) {
        delete map[oldKey];
      }
    }
    localStorage.setItem(CERT_MEDIA_CACHE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCertMediaCache(certId: string): CachedCertMedia | null {
  try {
    const raw = localStorage.getItem(CERT_MEDIA_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, CachedCertMedia>;
    return map[certId] || null;
  } catch {
    return null;
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function getItSkillsSummary(scope: CertificateRecord['scope']): {
  trackCode: string;
  skillsLine: string;
} {
  if (scope === 'programming') {
    return {
      trackCode: 'IT TRACK · DASTURLASH ASOSLARI (IT-CODE)',
      skillsLine:
        'Algoritmik fikrlash · Shart operatorlari · Sikllar va funksiyalar · Massivlar va kod tahlili',
    };
  }
  if (scope === 'all') {
    return {
      trackCode: 'IT TRACK · TO‘LIQ IT DASTURI (FULL IT)',
      skillsLine:
        'Kompyuter arxitekturasi · Office & Excel · Tarmoq & Kiberxavfsizlik · Algoritmlar · Funksiyalar',
    };
  }
  return {
    trackCode: 'IT TRACK · KOMPYUTER SAVODXONLIGI (IT-CORE)',
    skillsLine:
      'Kompyuter arxitekturasi (CPU · RAM · SSD) · Ofis va Excel · Internet & IP/DNS · Kiberxavfsizlik',
  };
}

function resolvePalette(scope: CertificateRecord['scope'], theme: CertificateAccentTheme) {
  const effective =
    theme === 'auto'
      ? scope === 'programming'
        ? 'indigo'
        : scope === 'all'
          ? 'emerald'
          : 'sky'
      : theme;

  if (effective === 'indigo') return { accentHex: '#4f46e5', softAccentBg: '#eef2ff' };
  if (effective === 'emerald') return { accentHex: '#059669', softAccentBg: '#ecfdf5' };
  if (effective === 'slate') return { accentHex: '#0f172a', softAccentBg: '#f1f5f9' };
  return { accentHex: '#0284c7', softAccentBg: '#f0f9ff' };
}

/**
 * Generates a high-resolution (1600x1130) IT-tailored PNG certificate image
 * respecting admin-configured template visibility and text overrides.
 */
export async function renderCertificateImage(
  certificate: CertificateRecord,
  templateOverride?: CertificateTemplateConfig
): Promise<string> {
  const tpl = templateOverride ?? getCertificateTemplateConfig();
  const cached = getCertMediaCache(certificate.id);
  const aiNote = (certificate.aiNote || cached?.aiNote || '').trim();

  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 1130;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Sertifikat rasmini chizib bo‘lmadi.');
  }

  const { accentHex, softAccentBg } = resolvePalette(certificate.scope, tpl.accentTheme);
  const { trackCode, skillsLine } = getItSkillsSummary(certificate.scope);

  const formattedDate = new Date(certificate.issuedAt).toLocaleDateString('uz-UZ', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Outer clean paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1600, 1130);

  // Inner architectural surface
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(46, 46, 1508, 1038);

  // Optional decorative dot matrix
  if (tpl.showDecorDots) {
    ctx.fillStyle = '#cbd5e1';
    for (let gx = 0; gx < 6; gx += 1) {
      for (let gy = 0; gy < 4; gy += 1) {
        ctx.fillRect(1370 + gx * 22, 112 + gy * 20, 4, 4);
        ctx.fillRect(102 + gx * 22, 965 + gy * 20, 4, 4);
      }
    }
  }

  // Outer dark frame & inner accent frame
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 10;
  ctx.strokeRect(46, 46, 1508, 1038);

  if (tpl.showDecorDots) {
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3;
    ctx.strokeRect(72, 72, 1456, 986);
  }

  // Top IT ribbon
  ctx.fillStyle = accentHex;
  ctx.fillRect(72, 72, 1456, 20);

  // Brand header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px Outfit, sans-serif';
  ctx.fillText(tpl.brandTitle.trim() || 'iStudy IT Kurslar', 800, 146, 1300);

  let cursorY = 172;
  if (tpl.showSubtitle && tpl.subtitle.trim()) {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(tpl.subtitle.trim(), 800, 180, 1320);
    cursorY = 198;
  }

  if (tpl.showTrackBadge) {
    const badgeW = 540;
    const badgeH = 38;
    const badgeX = 800 - badgeW / 2;
    ctx.fillStyle = softAccentBg;
    ctx.fillRect(badgeX, cursorY, badgeW, badgeH);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(badgeX, cursorY, badgeW, badgeH);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 17px "JetBrains Mono", monospace';
    ctx.fillText(trackCode, 800, cursorY + 25);
    cursorY += 62;
  } else {
    cursorY += 24;
  }

  // Main IT Title
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 66px Outfit, sans-serif';
  ctx.fillText(tpl.certTitle.trim() || 'IT SERTIFIKAT', 800, cursorY + 46, 1280);
  cursorY += 96;

  // Recipient block (centered, clean)
  ctx.fillStyle = '#475569';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Ushbu rasmiy IT sertifikat quyidagi bitiruvchiga taqdim etiladi:', 800, cursorY);
  cursorY += 78;

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 60px Outfit, sans-serif';
  ctx.fillText(certificate.studentName, 800, cursorY, 1220);
  cursorY += 28;

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(320, cursorY);
  ctx.lineTo(1280, cursorY);
  ctx.stroke();
  cursorY += 48;

  ctx.fillStyle = '#1e293b';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `«${certificate.trackTitle}» yo‘nalishi bo‘yicha amaliy IT o‘quv dasturi`,
    800,
    cursorY,
    1240
  );
  cursorY += 38;

  ctx.fillStyle = '#334155';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    'hamda yakuniy nazorat imtihonini muvaffaqiyatli tamomlaganligi uchun berildi.',
    800,
    cursorY,
    1240
  );
  cursorY += 32;

  // Optional Mastered IT Competencies Strip
  if (tpl.showSkillsBox) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(185, cursorY, 1230, 74);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(185, cursorY, 1230, 74);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText('TASDIQLANGAN IT KO‘NIKMALAR', 800, cursorY + 26);

    ctx.fillStyle = '#0f172a';
    ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(skillsLine, 800, cursorY + 56, 1180);
    cursorY += 92;
  }

  // Optional AI Note strip
  if (tpl.showAiNote && aiNote) {
    ctx.fillStyle = softAccentBg;
    ctx.fillRect(185, cursorY, 1230, 82);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(185, cursorY, 1230, 82);

    ctx.textAlign = 'center';
    ctx.fillStyle = accentHex;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText('AI BAHOLASH XULOSASI', 800, cursorY + 26);

    ctx.fillStyle = '#1e293b';
    ctx.font = '500 20px "Plus Jakarta Sans", sans-serif';
    const noteLines = wrapCanvasText(ctx, aiNote, 1150);
    ctx.fillText(noteLines.slice(0, 2).join(' '), 800, cursorY + 58, 1160);
    cursorY += 100;
  }

  // Optional Score Summary Box
  if (tpl.showMetricsBox) {
    const metricsY = Math.min(cursorY + 8, 770);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(185, metricsY, 1230, 124);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.strokeRect(185, metricsY, 1230, 124);

    const colCenters = [390, 800, 1210];
    const labels = ['TO‘PLANGAN BALL', 'IT DARAJASI', 'SERTIFIKAT ID'];
    const values = [
      `${certificate.score} / ${certificate.total} (${certificate.percentage}%)`,
      certificate.gradeLabel,
      certificate.id,
    ];

    ctx.textAlign = 'center';
    colCenters.forEach((cx, i) => {
      ctx.fillStyle = '#64748b';
      ctx.font = '600 17px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(labels[i], cx, metricsY + 42);

      ctx.fillStyle = i === 1 ? accentHex : '#0f172a';
      ctx.font = 'bold 26px "JetBrains Mono", monospace';
      ctx.fillText(values[i], cx, metricsY + 88, 370);
    });
  }

  // Optional Footer signatures
  if (tpl.showFooterInfo) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('BERILGAN SANA', 185, 956);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(formattedDate, 185, 994);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('MAS’UL AKADEMIYA', 1415, 956);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      certificate.issuerName.trim() || tpl.issuerName.trim() || 'iStudy IT Kurslar',
      1415,
      994,
      460
    );
  }

  // Optional Center Verified IT Seal
  if (tpl.showSeal) {
    ctx.textAlign = 'center';
    ctx.beginPath();
    ctx.arc(800, 968, 56, 0, Math.PI * 2);
    ctx.fillStyle = accentHex;
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px "JetBrains Mono", monospace';
    ctx.fillText((tpl.sealLabel || 'IT VERIFIED').slice(0, 14), 800, 963);
    ctx.font = 'bold 20px "JetBrains Mono", monospace';
    ctx.fillText(`${certificate.percentage}%`, 800, 990);
  }

  return canvas.toDataURL('image/png');
}
