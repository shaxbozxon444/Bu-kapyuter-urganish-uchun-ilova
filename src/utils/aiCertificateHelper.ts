import type { CertificateRecord } from '../data/curriculum';
import {
  DEFAULT_CERTIFICATE_TEMPLATE,
  getCertificateTemplateConfig,
  renderCertificateImage,
  resetCertificateTemplateConfig,
  saveCertificateTemplateConfig,
  type CertificateTemplateConfig,
} from './certificateCanvas';

export interface AiCertificatePatch {
  certificateId: string;
  studentName?: string;
  trackTitle?: string;
  issuerName?: string;
  gradeLabel?: string;
  aiNote?: string;
}

export interface AiCertificateAssistantResult {
  reply: string;
  nextTemplate: CertificateTemplateConfig;
  templateChanged: boolean;
  updatedCertificate?: CertificateRecord;
  previewImageUrl?: string;
}

export function isCertificateEditRequest(text: string): boolean {
  const normalized = text.toLowerCase();
  if (normalized.includes('https') && normalized.includes('ssl')) return false;
  return (
    /sertifikat|sertifkat|sertifikatni|sertifikatda|sertifikatim|sertifikatga|sertifikati/i.test(
      normalized
    ) ||
    /(muhr|taglavha|sarlavha|ko‘nikma|bezak|shablon).*(olib tashla|o‘chir|o'chir|qo‘sh|qo'sh|o‘zgartir|o'zgartir|to‘g‘rila|to'g'rila|to‘g‘irla|to'g'irla|tug'rla|tug'irla|tahrirla|qil)/i.test(
      normalized
    )
  );
}

export async function requestAiCertificateAssistant(params: {
  instruction: string;
  currentTemplate?: CertificateTemplateConfig;
  certificates: CertificateRecord[];
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  onUpdateCertificate?: (certId: string, patch: Partial<CertificateRecord>) => Promise<void> | void;
}): Promise<AiCertificateAssistantResult> {
  const baseTemplate = params.currentTemplate ?? getCertificateTemplateConfig();

  const res = await fetch('/api/ai-certificate-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      instruction: params.instruction,
      currentTemplate: baseTemplate,
      certificates: params.certificates.slice(0, 20),
      history: params.history ?? [],
    }),
  });

  const rawBody = await res.text();
  let data: {
    reply?: string;
    error?: string;
    resetTemplate?: boolean;
    templatePatch?: Partial<CertificateTemplateConfig>;
    certificatePatch?: AiCertificatePatch;
  } = {};
  try {
    data = rawBody ? (JSON.parse(rawBody) as typeof data) : {};
  } catch {
    throw new Error('Serverdan noto‘g‘ri javob keldi. Iltimos, qayta urinib ko‘ring.');
  }

  if (!res.ok || !data.reply) {
    throw new Error(data.error || 'AI sertifikat muharriri javob bera olmadi.');
  }

  let nextTemplate: CertificateTemplateConfig = baseTemplate;
  let templateChanged = false;

  if (data.resetTemplate) {
    nextTemplate = resetCertificateTemplateConfig();
    templateChanged = true;
  } else if (data.templatePatch && Object.keys(data.templatePatch).length > 0) {
    nextTemplate = {
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      ...baseTemplate,
      ...data.templatePatch,
    };
    saveCertificateTemplateConfig(nextTemplate);
    templateChanged = true;
  }

  if (templateChanged && typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('istudy-cert-template-updated', { detail: nextTemplate })
    );
  }

  let updatedCertificate: CertificateRecord | undefined;
  if (data.certificatePatch?.certificateId) {
    const target =
      params.certificates.find((c) => c.id === data.certificatePatch?.certificateId) ??
      params.certificates[0];
    if (target) {
      const { certificateId: _ignore, ...fields } = data.certificatePatch;
      const cleanPatch: Partial<CertificateRecord> = {};
      if (fields.studentName) cleanPatch.studentName = fields.studentName;
      if (fields.trackTitle) cleanPatch.trackTitle = fields.trackTitle;
      if (fields.issuerName) cleanPatch.issuerName = fields.issuerName;
      if (fields.gradeLabel) cleanPatch.gradeLabel = fields.gradeLabel;
      if (fields.aiNote) cleanPatch.aiNote = fields.aiNote;

      if (Object.keys(cleanPatch).length > 0) {
        await params.onUpdateCertificate?.(target.id, cleanPatch);
        updatedCertificate = {
          ...target,
          ...cleanPatch,
        };
      }
    }
  }

  let previewImageUrl: string | undefined;
  if (templateChanged || updatedCertificate) {
    const sampleCert: CertificateRecord = updatedCertificate ??
      params.certificates[0] ?? {
        id: 'IT-2026-2020',
        attemptId: 'preview',
        studentName: 'Jasur Aliyev',
        scope: 'programming',
        trackTitle: 'IT Dasturlash asoslari',
        score: 20,
        total: 20,
        percentage: 100,
        gradeLabel: '100% — A’lo IT natija',
        issuedAt: new Date().toISOString(),
        issuerName: nextTemplate.issuerName || 'iStudy IT Kurslar',
        aiNote:
          'Barcha algoritm, shart va sikl topshiriqlarini 100% mukammal bajarib, yuqori darajadagi IT tafakkurini namoyish etdi.',
        hasPhoto: false,
      };
    try {
      previewImageUrl = await renderCertificateImage(sampleCert, nextTemplate);
    } catch {
      previewImageUrl = undefined;
    }
  }

  return {
    reply: data.reply,
    nextTemplate,
    templateChanged,
    updatedCertificate,
    previewImageUrl,
  };
}
