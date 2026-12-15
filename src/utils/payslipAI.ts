import { GoogleGenAI } from '@google/genai';
import type { PayslipConcept, PayslipConceptCategory } from '../types/shifts';
import { toISODate, uid } from './format';

export interface ParsedPayslipDraft {
  employer: string;
  month: string; // YYYY-MM
  date: string; // YYYY-MM-DD
  grossSalary: number;
  netSalary: number;
  irpfAmount: number;
  irpfPercent: number;
  socialSecurityAmount: number;
  totalHours: number;
  nightHours: number;
  holidayHours: number;
  extraHours: number;
  concepts: PayslipConcept[];
  aiSummary: string;
  sourceEngine: 'ai' | 'offline-pdf';
  usedModel?: string;
}

const PAYSLIP_AI_PROMPT = `Eres un experto laboralista y analista de nóminas en España.
Analiza esta nómina mensual (PDF, texto o imagen) y extrae TODOS los datos salariales, impuestos, horas trabajadas y conceptos desglosados.

Devuelve EXCLUSIVAMENTE un objeto JSON válido con esta estructura exacta (sin markdown ni texto adicional):
{
  "employer": "Nombre de la empresa",
  "month": "YYYY-MM",
  "date": "YYYY-MM-DD",
  "grossSalary": 0.00,
  "netSalary": 0.00,
  "irpfAmount": 0.00,
  "irpfPercent": 0.0,
  "socialSecurityAmount": 0.00,
  "totalHours": 0.0,
  "nightHours": 0.0,
  "holidayHours": 0.0,
  "extraHours": 0.0,
  "aiSummary": "Resumen claro en 1-2 frases explicando cuánto has cobrado neto, tu €/hora efectivo y qué pluses han pesado más este mes.",
  "concepts": [
    {
      "label": "Nombre legible del concepto (ej. Salario Base, Plus Nocturnidad, Plus Festivos, Horas Extra, Plus Transporte, Retención IRPF)",
      "category": "base | nocturnidad | festivos | extras | complemento | paga_extra | deduccion",
      "hours": 0.0,
      "rate": 0.0,
      "amount": 0.00
    }
  ]
}

REGLAS:
- grossSalary = Total devengado (Salario Bruto).
- netSalary = Líquido total a percibir (Neto ingresado).
- irpfAmount = Euros retenidos de I.R.P.F., irpfPercent = % de IRPF.
- socialSecurityAmount = Suma total de aportaciones del trabajador a la Seguridad Social (Contingencias comunes + Desempleo + FP + MEI).
- En "concepts", incluye TODOS los devengos y deducciones relevantes que aparezcan en la nómina (si un concepto tiene unidades/horas y precio unitario, rellena "hours" y "rate"; si no aplica, pon null).
- Si no aparece explícitamente el total de horas mensuales pero aparece jornada completa estándar (30 días / 100%), puedes estimar 160-162h o sumar las horas reales si constan en conceptos.`;

function parseSpanishNumber(raw: string): number {
  const cleaned = raw.replace(/[€\s]/g, '').trim();
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
  }
  return Number(cleaned.replace(',', '.')) || 0;
}

function detectDateISO(text: string, fallbackISO: string): string {
  const m1 = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  if (m1) return `${m1[3]}-${m1[2].padStart(2, '0')}-${m1[1].padStart(2, '0')}`;
  const m2 = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (m2) return m2[0];
  return fallbackISO;
}

async function prepareFile(
  file: File
): Promise<{ mimeType: string; base64Data: string; isPdf: boolean }> {
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return { mimeType: 'application/pdf', base64Data: btoa(binary), isPdf: true };
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => {
        const comma = dataUrl.indexOf(',');
        resolve({
          mimeType: file.type || 'image/jpeg',
          base64Data: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
          isPdf: false,
        });
      };
      img.onload = () => {
        const maxDim = 2000;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const r = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * r);
          height = Math.round(height * r);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const comma = dataUrl.indexOf(',');
          resolve({
            mimeType: file.type || 'image/jpeg',
            base64Data: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl,
            isPdf: false,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/jpeg', 0.92);
        const comma = out.indexOf(',');
        resolve({
          mimeType: 'image/jpeg',
          base64Data: comma >= 0 ? out.slice(comma + 1) : out,
          isPdf: false,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const lines: string[] = [];

  for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    let lastY: number | null = null;
    let cur = '';
    for (const item of content.items) {
      if ('str' in item) {
        const y = Math.round(item.transform[5] ?? 0);
        if (lastY !== null && Math.abs(y - lastY) > 4) {
          if (cur.trim()) lines.push(cur.trim());
          cur = item.str;
        } else {
          cur += (cur ? ' ' : '') + item.str;
        }
        lastY = y;
      }
    }
    if (cur.trim()) lines.push(cur.trim());
  }
  return lines.join('\n');
}

function extractJSONFromText(rawText: string): Record<string, unknown> {
  const noThink = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const clean = noThink.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(clean) as Record<string, unknown>;
  } catch {
    const s = clean.indexOf('{');
    const e = clean.lastIndexOf('}');
    if (s >= 0 && e > s) return JSON.parse(clean.slice(s, e + 1)) as Record<string, unknown>;
    throw new Error('La IA no devolvió un JSON válido.');
  }
}

async function discoverGroqModels(apiKey: string, needVision: boolean): Promise<string[]> {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (json.data ?? []).map((m) => m.id ?? '').filter(Boolean);
    return needVision
      ? ids.filter((id) => /qwen.*(27b|vl|3\.)|vision|llama-4/i.test(id))
      : ids.filter((id) => /llama-3\.3|qwen|llama-4/i.test(id));
  } catch {
    return [];
  }
}

async function runOpenAICompatible(params: {
  endpoint: string;
  apiKey: string;
  models: string[];
  prompt: string;
  imageMime?: string;
  imageBase64?: string;
  extractedText?: string;
}): Promise<{ data: Record<string, unknown>; usedModel: string }> {
  const userContent: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [{ type: 'text', text: params.prompt }];

  if (params.imageBase64 && params.imageMime?.startsWith('image/')) {
    userContent.push({
      type: 'image_url',
      image_url: { url: `data:${params.imageMime};base64,${params.imageBase64}` },
    });
  }
  if (params.extractedText) {
    userContent.push({ type: 'text', text: `\nTexto de la nómina:\n${params.extractedText}` });
  }

  let lastErr: unknown = null;
  for (const model of params.models) {
    for (const useJsonMode of [true, false]) {
      try {
        const body: Record<string, unknown> = {
          model,
          temperature: 0.1,
          max_completion_tokens: 4096,
          messages: [
            {
              role: 'user',
              content:
                userContent.length === 1 && !params.imageBase64
                  ? userContent[0].type === 'text'
                    ? userContent[0].text
                    : ''
                  : userContent,
            },
          ],
        };
        if (useJsonMode) body.response_format = { type: 'json_object' };

        const res = await fetch(params.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${params.apiKey}`,
          },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const txt = await res.text().catch(() => '');
          if (res.status === 404 || /model_not_found|does not exist/i.test(txt)) {
            lastErr = new Error(txt || `HTTP ${res.status}`);
            break;
          }
          throw new Error(txt || `HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content?.trim() ?? '';
        return { data: extractJSONFromText(raw), usedModel: model };
      } catch (err) {
        lastErr = err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No se pudo analizar la nómina con IA.');
}

async function runPayslipAI(params: {
  rawApiKey: string;
  prompt: string;
  mimeType?: string;
  base64Data?: string;
  extractedText?: string;
}): Promise<{ data: Record<string, unknown>; usedModel: string }> {
  const apiKey = params.rawApiKey.trim();
  const isImage = Boolean(params.mimeType?.startsWith('image/'));

  if (apiKey.startsWith('gsk_')) {
    const models = isImage
      ? ['qwen/qwen3.8-27b', 'meta-llama/llama-4-scout-17b-16e-instruct']
      : ['llama-3.3-70b-versatile', 'qwen/qwen3.8-27b'];
    try {
      return await runOpenAICompatible({
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey,
        models,
        prompt: params.prompt,
        imageMime: isImage ? params.mimeType : undefined,
        imageBase64: isImage ? params.base64Data : undefined,
        extractedText: params.extractedText,
      });
    } catch {
      const discovered = (await discoverGroqModels(apiKey, isImage)).filter(
        (m) => !models.includes(m)
      );
      if (discovered.length > 0) {
        return runOpenAICompatible({
          endpoint: 'https://api.groq.com/openai/v1/chat/completions',
          apiKey,
          models: discovered,
          prompt: params.prompt,
          imageMime: isImage ? params.mimeType : undefined,
          imageBase64: isImage ? params.base64Data : undefined,
          extractedText: params.extractedText,
        });
      }
      throw new Error('No se encontró un modelo compatible en Groq.');
    }
  }

  if (apiKey.startsWith('sk-or-')) {
    return runOpenAICompatible({
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey,
      models: ['google/gemini-2.5-flash', 'meta-llama/llama-4-scout'],
      prompt: params.prompt,
      imageMime: isImage ? params.mimeType : undefined,
      imageBase64: isImage ? params.base64Data : undefined,
      extractedText: params.extractedText,
    });
  }

  if (apiKey.startsWith('sk-')) {
    return runOpenAICompatible({
      endpoint: 'https://api.openai.com/v1/chat/completions',
      apiKey,
      models: ['gpt-4o-mini', 'gpt-4o'],
      prompt: params.prompt,
      imageMime: isImage ? params.mimeType : undefined,
      imageBase64: isImage ? params.base64Data : undefined,
      extractedText: params.extractedText,
    });
  }

  // Google Gemini (AI Studio AIza* or Vertex Express AQ.*)
  const genAI = new GoogleGenAI(apiKey.startsWith('AQ.') ? { vertexai: true, apiKey } : { apiKey });
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: params.prompt },
  ];
  if (params.base64Data && params.mimeType) {
    parts.push({ inlineData: { mimeType: params.mimeType, data: params.base64Data } });
  }
  if (params.extractedText) {
    parts.push({ text: `\nTexto de la nómina:\n${params.extractedText}` });
  }

  let lastErr: unknown = null;
  for (const model of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
    try {
      const res = await genAI.models.generateContent({
        model,
        contents: [{ role: 'user', parts }],
        config: { responseMimeType: 'application/json', temperature: 0.1 },
      });
      return { data: extractJSONFromText(res.text ?? ''), usedModel: model };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('No se pudo conectar con Gemini.');
}

function hydratePayslipAI(
  raw: Record<string, unknown>,
  todayISO: string,
  usedModel?: string
): ParsedPayslipDraft {
  const date =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : todayISO;
  const month =
    typeof raw.month === 'string' && /^\d{4}-\d{2}$/.test(raw.month) ? raw.month : date.slice(0, 7);

  const validCats: PayslipConceptCategory[] = [
    'base',
    'nocturnidad',
    'festivos',
    'extras',
    'complemento',
    'paga_extra',
    'deduccion',
  ];

  const rawConcepts = Array.isArray(raw.concepts) ? raw.concepts : [];
  const concepts: PayslipConcept[] = rawConcepts.map((entry) => {
    const c = (entry ?? {}) as Record<string, unknown>;
    return {
      id: uid('con'),
      label: typeof c.label === 'string' && c.label.trim() ? c.label.trim() : 'Concepto',
      category: validCats.includes(c.category as PayslipConceptCategory)
        ? (c.category as PayslipConceptCategory)
        : 'complemento',
      hours: c.hours !== null && c.hours !== undefined && Number(c.hours) > 0 ? Number(c.hours) : null,
      rate: c.rate !== null && c.rate !== undefined && Number(c.rate) > 0 ? Number(c.rate) : null,
      amount: Number(c.amount) || 0,
    };
  });

  return {
    employer:
      typeof raw.employer === 'string' && raw.employer.trim() ? raw.employer.trim() : 'Mi Empresa',
    month,
    date,
    grossSalary: Math.max(0, Number(raw.grossSalary) || 0),
    netSalary: Math.max(0, Number(raw.netSalary) || 0),
    irpfAmount: Math.max(0, Number(raw.irpfAmount) || 0),
    irpfPercent: Math.max(0, Number(raw.irpfPercent) || 0),
    socialSecurityAmount: Math.max(0, Number(raw.socialSecurityAmount) || 0),
    totalHours: Math.max(0, Number(raw.totalHours) || 0),
    nightHours: Math.max(0, Number(raw.nightHours) || 0),
    holidayHours: Math.max(0, Number(raw.holidayHours) || 0),
    extraHours: Math.max(0, Number(raw.extraHours) || 0),
    concepts,
    aiSummary: typeof raw.aiSummary === 'string' ? raw.aiSummary : '',
    sourceEngine: 'ai',
    usedModel,
  };
}

export function parsePayslipOffline(rawText: string, todayISO = toISODate()): ParsedPayslipDraft {
  const date = detectDateISO(rawText, todayISO);
  const month = date.slice(0, 7);

  const grossM =
    rawText.match(/total\s+devengado[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/bruto[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i);
  const netM =
    rawText.match(/l[ií]quido\s+(?:total\s+)?a\s+percibir[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i) ??
    rawText.match(/neto[^\d]*(\d{1,3}(?:[.,]\d{3})*[.,]\d{2})/i);
  const irpfPctM = rawText.match(/i\.?r\.?p\.?f\.?[^\d%]{0,25}(\d{1,2}(?:[.,]\d{1,2})?)\s*%/i);
  const irpfAmtM = rawText.match(
    /i\.?r\.?p\.?f\.?(?:[^\d\n]{0,30}\d{1,2}(?:[.,]\d{1,2})?\s*%)?[^\d\n]{0,25}(\d{2,4}[.,]\d{2})/i
  );
  const ssM = rawText.match(
    /(?:aportaci[oó]n\s+trabajador|seguridad\s+social|contingencias\s+comunes)[^\d\n]{0,35}(\d{2,4}[.,]\d{2})/i
  );

  const grossSalary = grossM ? parseSpanishNumber(grossM[1]) : 0;
  const netSalary = netM ? parseSpanishNumber(netM[1]) : 0;
  const irpfPercent = irpfPctM ? parseSpanishNumber(irpfPctM[1]) : 0;
  const irpfAmount = irpfAmtM
    ? parseSpanishNumber(irpfAmtM[1])
    : grossSalary > 0 && irpfPercent > 0
    ? Number(((grossSalary * irpfPercent) / 100).toFixed(2))
    : 0;
  const socialSecurityAmount = ssM
    ? parseSpanishNumber(ssM[1])
    : grossSalary > 0 && netSalary > 0 && grossSalary > netSalary + irpfAmount
    ? Number((grossSalary - netSalary - irpfAmount).toFixed(2))
    : 0;

  return {
    employer: 'Mi Empresa',
    month,
    date,
    grossSalary,
    netSalary,
    irpfAmount,
    irpfPercent,
    socialSecurityAmount,
    totalHours: 160,
    nightHours: 0,
    holidayHours: 0,
    extraHours: 0,
    concepts: [],
    aiSummary:
      'Extraído con lector PDF local. Añade tu clave IA en Ajustes para desglosar automáticamente todos los pluses, horas nocturnas, festivos y precio por hora.',
    sourceEngine: 'offline-pdf',
  };
}

export async function analyzePayslipDocument(params: {
  file?: File | null;
  rawText?: string;
  aiApiKey?: string;
  onProgress?: (msg: string) => void;
}): Promise<{ draft: ParsedPayslipDraft; warning?: string }> {
  const todayISO = toISODate();
  let mimeType: string | undefined;
  let base64Data: string | undefined;
  let extractedText = params.rawText?.trim() ?? '';

  if (params.file) {
    params.onProgress?.('Leyendo archivo de nómina...');
    const prep = await prepareFile(params.file);
    mimeType = prep.mimeType;
    base64Data = prep.base64Data;

    if (prep.isPdf && !extractedText) {
      params.onProgress?.('Extrayendo texto del PDF...');
      try {
        extractedText = await extractPdfText(params.file);
      } catch {
        // Vision/PDF AI fallback
      }
    }
  }

  if (params.aiApiKey?.trim()) {
    params.onProgress?.('Analizando nómina y desglosando conceptos con IA...');
    const { data, usedModel } = await runPayslipAI({
      rawApiKey: params.aiApiKey,
      prompt: `${PAYSLIP_AI_PROMPT}\nFecha actual: ${todayISO}`,
      mimeType,
      base64Data,
      extractedText: extractedText || undefined,
    });
    return { draft: hydratePayslipAI(data, todayISO, usedModel) };
  }

  if (extractedText) {
    return { draft: parsePayslipOffline(extractedText, todayISO) };
  }

  return {
    draft: {
      employer: '',
      month: todayISO.slice(0, 7),
      date: todayISO,
      grossSalary: 0,
      netSalary: 0,
      irpfAmount: 0,
      irpfPercent: 0,
      socialSecurityAmount: 0,
      totalHours: 0,
      nightHours: 0,
      holidayHours: 0,
      extraHours: 0,
      concepts: [],
      aiSummary: '',
      sourceEngine: 'offline-pdf',
    },
    warning:
      'Para analizar fotos o desglosar todos los conceptos automáticamente, pega tu clave de IA (Groq, Gemini, OpenRouter u OpenAI) en Ajustes.',
  };
}
