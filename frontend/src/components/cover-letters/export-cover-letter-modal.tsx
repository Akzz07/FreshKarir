'use client';

import React, { useState } from 'react';
import {
  X,
  Download,
  Printer,
  ShieldCheck,
  Copy,
  Check,
  FileText,
  Sparkles,
  Building2,
  CheckCircle2,
} from 'lucide-react';

import { useAuthStore } from '@/store/use-auth-store';

export interface ExportCoverLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyName: string;
  jobTitle?: string;
  recipientName?: string;
  contentBody: string;
  candidateName?: string;
  candidateEmail?: string;
  candidateLocation?: string;
}

type ExportFormat = 'PDF' | 'DOCX' | 'TXT';
type LetterStyle = 'modern' | 'classic';

export function ExportCoverLetterModal({
  isOpen,
  onClose,
  companyName,
  jobTitle = 'Posisi Target',
  recipientName,
  contentBody,
  candidateName,
  candidateEmail,
  candidateLocation = 'Indonesia',
}: ExportCoverLetterModalProps) {
  const user = useAuthStore((state) => state.user);
  const resolvedCandidateName = candidateName || user?.fullName || 'Kandidat FreshCareer';
  const resolvedCandidateEmail = candidateEmail || user?.email || '';
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('PDF');
  const [letterStyle, setLetterStyle] = useState<LetterStyle>('modern');
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  const effectiveRecipient = recipientName || `Tim Rekrutmen ${companyName}`;
  const currentDateFormatted = new Date().toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const getLetterCss = (style: LetterStyle): string => {
    if (style === 'modern') {
      return `
        @page {
          size: A4;
          margin: 20mm 20mm 20mm 20mm;
        }
        @media print {
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          font-size: 10.5pt;
          line-height: 1.55;
          color: #1e293b;
          background: #ffffff;
          margin: 0;
          padding: 0;
        }
        .cover-letter-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          padding-bottom: 12px;
          border-bottom: 2px solid #0F8B76;
          margin-bottom: 22px;
        }
        .sender-name {
          font-size: 17pt;
          font-weight: 800;
          letter-spacing: 0.5px;
          color: #0f172a;
          text-transform: uppercase;
        }
        .sender-title {
          font-size: 9.5pt;
          font-weight: 600;
          color: #0F8B76;
          margin-top: 2px;
        }
        .sender-contact {
          text-align: right;
          font-size: 8.5pt;
          color: #64748b;
          line-height: 1.4;
        }
        .meta-info {
          margin-bottom: 20px;
          font-size: 10pt;
        }
        .date-line {
          color: #64748b;
          margin-bottom: 12px;
        }
        .recipient-info {
          color: #0f172a;
          line-height: 1.4;
        }
        .recipient-name {
          font-weight: 700;
        }
        .subject-line {
          margin: 16px 0;
          padding: 6px 10px;
          background-color: #f0fdf9;
          border-left: 3px solid #0F8B76;
          font-weight: 700;
          color: #0F8B76;
          font-size: 10pt;
        }
        .letter-content {
          text-align: justify;
          text-justify: inter-word;
          color: #334155;
          font-size: 10pt;
        }
        .letter-content p {
          margin: 0 0 12px 0;
          line-height: 1.6;
        }
        .closing-block {
          margin-top: 28px;
          page-break-inside: avoid;
        }
        .signoff {
          margin-bottom: 40px;
          color: #334155;
        }
        .signature-name {
          font-weight: 700;
          color: #0f172a;
          font-size: 11pt;
        }
        .signature-sub {
          font-size: 9pt;
          color: #64748b;
        }
      `;
    }

    // Classic Executive Style
    return `
      @page {
        size: A4;
        margin: 22mm 22mm 22mm 22mm;
      }
      @media print {
        body {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      }
      body {
        font-family: Georgia, 'Times New Roman', Times, serif;
        font-size: 11pt;
        line-height: 1.6;
        color: #111827;
        background: #ffffff;
        margin: 0;
        padding: 0;
      }
      .cover-letter-header {
        text-align: center;
        padding-bottom: 12px;
        border-bottom: 3px double #1e293b;
        margin-bottom: 24px;
      }
      .sender-name {
        font-size: 18pt;
        font-weight: bold;
        letter-spacing: 1px;
        color: #111827;
        text-transform: uppercase;
      }
      .sender-contact {
        margin-top: 6px;
        font-size: 9pt;
        color: #4b5563;
        font-style: italic;
      }
      .meta-info {
        margin-bottom: 22px;
        font-size: 10.5pt;
      }
      .date-line {
        color: #374151;
        margin-bottom: 14px;
      }
      .recipient-info {
        color: #111827;
        line-height: 1.45;
      }
      .recipient-name {
        font-weight: bold;
      }
      .subject-line {
        margin: 16px 0;
        font-weight: bold;
        text-decoration: underline;
        color: #111827;
      }
      .letter-content {
        text-align: justify;
        text-justify: inter-word;
        color: #1f2937;
      }
      .letter-content p {
        margin: 0 0 14px 0;
        line-height: 1.65;
        text-indent: 24px;
      }
      .closing-block {
        margin-top: 32px;
        page-break-inside: avoid;
      }
      .signoff {
        margin-bottom: 45px;
      }
      .signature-name {
        font-weight: bold;
        color: #111827;
        font-size: 11pt;
      }
      .signature-sub {
        font-size: 9pt;
        color: #4b5563;
      }
    `;
  };

  /**
   * Mengubah contentBody mentah menjadi paragraf-paragraf HTML yang bersih
   */
  const formatBodyToHtml = (): string => {
    // Bersihkan salam pembuka dan salam penutup jika ada di raw text agar tidak terduplikasi
    let cleanText = contentBody.trim();

    // Hapus salam jika diawali "Yth." atau "Kepada Yth."
    cleanText = cleanText.replace(/^(?:Kepada\s+)?Yth\.[^\n]+,\s*/i, '');
    cleanText = cleanText.replace(/^Dengan\s+hormat,\s*/i, '');

    // Hapus penutup "Hormat saya," dan nama di akhir jika ada
    cleanText = cleanText.replace(/\n+Hormat\s+saya,[\s\S]*$/i, '');

    const paragraphs = cleanText
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    return paragraphs.map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`).join('\n');
  };

  const getFullDocumentHtml = (): string => {
    const css = getLetterCss(letterStyle);
    const bodyHtml = formatBodyToHtml();

    return `
      <!DOCTYPE html>
      <html lang="id">
      <head>
        <meta charset="utf-8">
        <title>Surat Lamaran - ${companyName} - ${resolvedCandidateName}</title>
        <style>
          * { box-sizing: border-box; }
          ${css}
        </style>
      </head>
      <body>
        <div class="cover-letter-header">
          <div>
            <div class="sender-name">${resolvedCandidateName}</div>
            <div class="sender-title">${jobTitle}</div>
          </div>
          <div class="sender-contact">
            ${resolvedCandidateEmail ? `<div>${resolvedCandidateEmail}</div>` : ''}
            <div>${candidateLocation}</div>
          </div>
        </div>

        <div class="meta-info">
          <div class="date-line">Jakarta, ${currentDateFormatted}</div>
          <div class="recipient-info">
            <div>Kepada Yth.</div>
            <div class="recipient-name">${effectiveRecipient}</div>
            <div>${companyName}</div>
            <div>Di tempat</div>
          </div>
        </div>

        <div class="subject-line">
          Hal: Lamaran Pekerjaan – ${jobTitle}
        </div>

        <div class="letter-content">
          <p style="text-indent: 0; margin-bottom: 12px;"><strong>Dengan hormat,</strong></p>
          ${bodyHtml}
        </div>

        <div class="closing-block">
          <div class="signoff">Hormat saya,</div>
          <div class="signature-name">${resolvedCandidateName}</div>
          <div class="signature-sub">Kandidat Profesional</div>
        </div>
      </body>
      </html>
    `;
  };

  const handleCopyText = () => {
    navigator.clipboard.writeText(contentBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExecuteDownload = () => {
    setIsExporting(true);

    try {
      const sanitizedCompany = companyName.replace(/\s+/g, '_');
      const sanitizedName = resolvedCandidateName.replace(/\s+/g, '_');

      if (selectedFormat === 'PDF') {
        // Cetak / Simpan PDF Vektor Asli via Print Dialog Browser
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(getFullDocumentHtml());
          printWindow.document.close();
          printWindow.focus();
          setTimeout(() => {
            printWindow.print();
          }, 350);
        }
      } else if (selectedFormat === 'DOCX') {
        // Ekspor Dokumen Word (.doc) terformat lengkap
        const customCss = getLetterCss(letterStyle);
        const docHtml = `
          <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
          <head>
            <meta charset="utf-8">
            <title>Surat Lamaran - ${companyName} - ${resolvedCandidateName}</title>
            <!--[if gte mso 9]>
            <xml>
              <w:WordDocument>
                <w:View>Print</w:View>
                <w:Zoom>100</w:Zoom>
                <w:DoNotOptimizeForBrowser/>
              </w:WordDocument>
            </xml>
            <![endif]-->
            <style>
              ${customCss}
            </style>
          </head>
          <body>
            ${getFullDocumentHtml().replace(/<!DOCTYPE html>[\s\S]*?<body>/, '').replace(/<\/body>[\s\S]*?<\/html>/, '')}
          </body>
          </html>
        `;

        const blob = new Blob(['\ufeff' + docHtml], {
          type: 'application/msword;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Surat_Lamaran_${sanitizedCompany}_${sanitizedName}.doc`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else {
        // Plain Text (.txt)
        const txtContent = `SURAT LAMARAN PEKERJAAN
${resolvedCandidateName}
${[resolvedCandidateEmail, candidateLocation].filter(Boolean).join(' | ')}

Jakarta, ${currentDateFormatted}

Kepada Yth.
${effectiveRecipient}
${companyName}
Di tempat

Perihal: Lamaran Pekerjaan - ${jobTitle}

${contentBody}
`;
        const blob = new Blob([txtContent], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Surat_Lamaran_${sanitizedCompany}_${sanitizedName}.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-base">Ekspor Surat Lamaran Resmi</h3>
              <p className="text-xs text-slate-500">
                Pilih format dokumen untuk melamar ke {companyName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Format Selection Cards */}
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-2">
              PILIH FORMAT DOKUMEN:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* PDF Option */}
              <button
                type="button"
                onClick={() => setSelectedFormat('PDF')}
                className={`p-3.5 rounded-xl border text-left transition-all relative ${
                  selectedFormat === 'PDF'
                    ? 'border-teal-primary bg-teal-softest/40 ring-2 ring-teal-primary/20 shadow-xs'
                    : 'border-app-border hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-800">
                    <Printer className="w-4 h-4 text-teal-primary" />
                    <span>PDF Vektor (A4)</span>
                  </div>
                  <span className="px-1.5 py-0.5 text-[9px] font-bold bg-teal-primary text-white rounded">
                    Rekomendasi
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">
                  Format resmi siap kirim, tata letak rapi & lolos ATS.
                </p>
              </button>

              {/* Word Option */}
              <button
                type="button"
                onClick={() => setSelectedFormat('DOCX')}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  selectedFormat === 'DOCX'
                    ? 'border-teal-primary bg-teal-softest/40 ring-2 ring-teal-primary/20 shadow-xs'
                    : 'border-app-border hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-800">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>Word (.doc)</span>
                  </div>
                  <span className="text-[10px] text-slate-400">Microsoft</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">
                  Dapat diedit bebas di Word, Google Docs, atau LibreOffice.
                </p>
              </button>

              {/* TXT Option */}
              <button
                type="button"
                onClick={() => setSelectedFormat('TXT')}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  selectedFormat === 'TXT'
                    ? 'border-teal-primary bg-teal-softest/40 ring-2 ring-teal-primary/20 shadow-xs'
                    : 'border-app-border hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-800">
                    <FileText className="w-4 h-4 text-slate-500" />
                    <span>Plain Text (.txt)</span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-tight">
                  Teks murni tanpa format, ideal untuk copy-paste ke formulir lamaran.
                </p>
              </button>
            </div>
          </div>

          {/* Style Selector (Modern vs Classic) for PDF & Word */}
          {selectedFormat !== 'TXT' && (
            <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-app-border">
              <span className="text-xs font-semibold text-slate-700">Gaya Tata Letak:</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLetterStyle('modern')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    letterStyle === 'modern'
                      ? 'bg-teal-primary text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Modern (Teal Accent)
                </button>
                <button
                  type="button"
                  onClick={() => setLetterStyle('classic')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    letterStyle === 'classic'
                      ? 'bg-teal-primary text-white shadow-xs'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Klasik Eksekutif (Serif)
                </button>
              </div>
            </div>
          )}

          {/* Live Preview Box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">
                PRATINJAU DOKUMEN CETAK:
              </label>
              <button
                type="button"
                onClick={handleCopyText}
                className="text-xs font-semibold text-teal-dark hover:text-teal-primary flex items-center gap-1 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700 font-bold">Tersalin ke Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Seluruh Teks</span>
                  </>
                )}
              </button>
            </div>

            {selectedFormat !== 'TXT' ? (
              <div
                className="border border-slate-200 rounded-xl p-6 bg-white max-h-64 overflow-y-auto text-slate-800 shadow-inner text-xs leading-relaxed"
                style={{
                  fontFamily:
                    letterStyle === 'modern'
                      ? '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
                      : 'Georgia, "Times New Roman", serif',
                }}
              >
                {/* Header Letterhead Preview */}
                <div
                  className={`pb-3 mb-4 ${
                    letterStyle === 'modern'
                      ? 'flex justify-between items-end border-b-2 border-teal-600'
                      : 'text-center border-b-2 border-slate-800'
                  }`}
                >
                  <div>
                    <div className="text-sm font-extrabold uppercase text-slate-900 tracking-wide">
                      {resolvedCandidateName}
                    </div>
                    <div className="text-[11px] font-semibold text-teal-700">
                      {jobTitle}
                    </div>
                  </div>
                  <div
                    className={`text-[10px] text-slate-500 ${
                      letterStyle === 'modern' ? 'text-right' : 'mt-1'
                    }`}
                  >
                    {resolvedCandidateEmail && <div>{resolvedCandidateEmail}</div>}
                    <div>{candidateLocation}</div>
                  </div>
                </div>

                {/* Recipient & Meta */}
                <div className="mb-4 text-[11px] space-y-1">
                  <div className="text-slate-500">Jakarta, {currentDateFormatted}</div>
                  <div className="text-slate-800 pt-1 font-medium">
                    <div>Kepada Yth.</div>
                    <div className="font-bold text-slate-900">{effectiveRecipient}</div>
                    <div>{companyName}</div>
                    <div>Di tempat</div>
                  </div>
                  <div
                    className={`mt-2 font-bold ${
                      letterStyle === 'modern'
                        ? 'text-teal-700 bg-teal-50/80 p-1.5 rounded border-l-2 border-teal-600'
                        : 'text-slate-900 underline'
                    }`}
                  >
                    Hal: Lamaran Pekerjaan – {jobTitle}
                  </div>
                </div>

                {/* Body Paragraphs */}
                <div
                  className="space-y-2 text-[11px] text-slate-700 leading-relaxed text-justify"
                  dangerouslySetInnerHTML={{ __html: formatBodyToHtml() }}
                />

                {/* Sign-off */}
                <div className="mt-6 pt-2 text-[11px]">
                  <div className="text-slate-600">Hormat saya,</div>
                  <div className="h-8"></div>
                  <div className="font-bold text-slate-900">{resolvedCandidateName}</div>
                  <div className="text-[10px] text-slate-500">Kandidat Profesional</div>
                </div>
              </div>
            ) : (
              <pre className="p-4 bg-slate-50 border border-app-border rounded-xl font-mono text-[11px] text-slate-700 max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {`SURAT LAMARAN PEKERJAAN\n${resolvedCandidateName}\n${[resolvedCandidateEmail, candidateLocation].filter(Boolean).join(' | ')}\n\nJakarta, ${currentDateFormatted}\n\nKepada Yth.\n${effectiveRecipient}\n${companyName}\nDi tempat\n\nPerihal: Lamaran Pekerjaan - ${jobTitle}\n\n${contentBody}`}
              </pre>
            )}
          </div>
        </div>

        {/* Footer Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-app-border bg-slate-50/50">
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Format berstandar ATS · Bebas dari pemotongan kredit</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleExecuteDownload}
              disabled={isExporting}
              className="px-5 py-2.5 text-xs font-bold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-2"
            >
              {selectedFormat === 'PDF' ? (
                <>
                  <Printer className="w-4 h-4" />
                  <span>Simpan / Cetak PDF Vektor (A4)</span>
                </>
              ) : selectedFormat === 'DOCX' ? (
                <>
                  <Download className="w-4 h-4" />
                  <span>Unduh Dokumen Word (.doc)</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Unduh Plain Text (.txt)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
