'use client';

import React, { useState } from 'react';
import { X, Download, Printer, ShieldCheck, Copy, Check, FileText, Sparkles, Crown } from 'lucide-react';
import { ResumeTemplateId, ResumeTemplateInfo, RESUME_TEMPLATES } from '@/types/resume-template';

interface ExportResumeModalProps {
  isOpen: boolean;
  onClose: () => void;
  resumeId?: string;
  resumeTitle: string;
  atsPlainText?: string;
  templateId?: ResumeTemplateId;
}

type ExportFormat = 'PDF' | 'DOCX' | 'TXT';

/**
 * Parser Cerdas: Mengubah teks resume dinamis (Aulia Rahma / akun aktif)
 * menjadi struktur HTML berstandar ATS sesuai template yang dipilih.
 */
function parseResumeToStylizedHtml(rawText: string, templateId: ResumeTemplateId = 'harvard_classic'): string {
  const lines = rawText.split('\n');
  const line0 = lines[0]?.trim() || 'AULIA RAHMA';
  const contactLine = lines[1]?.trim() || '';

  let htmlBody = '';

  // 1. Header Khusus Tech Specialist (Split 2-Kolom: Nama/Role di Kiri, Kontak di Kanan)
  if (templateId === 'tech_specialist') {
    let candidateName = line0;
    let targetRole = 'Junior Data Analyst · Analytics Engineer · Business Intelligence';

    // Jika line 0 memuat pemisah role
    if (line0.includes('·') || line0.includes('|') || line0.includes('  ')) {
      const parts = line0.split(/\s{2,}|\s+[·|]\s+/);
      candidateName = parts[0]?.trim() || 'AULIA RAHMA';
      targetRole = parts.slice(1).join(' · ').trim() || targetRole;
    }

    const contacts = contactLine
      .split('|')
      .map((c) => c.trim())
      .filter(Boolean);

    htmlBody += `
      <div class="tech-split-header">
        <div class="tech-header-left">
          <div class="tech-name">${candidateName}</div>
          <div class="tech-sub-role">${targetRole}</div>
        </div>
        <div class="tech-header-right">
          ${contacts.map((c) => `<div>${c}</div>`).join('')}
        </div>
      </div>
    `;
  } else {
    // Header Standar Centered untuk Harvard, Modern Tech, dsb.
    htmlBody += `
      <div class="header">
        <div class="name">${line0}</div>
        <div class="contact-bar">${contactLine}</div>
      </div>
    `;
  }

  let i = 2;
  let currentBullets: string[] = [];

  const flushBullets = () => {
    if (currentBullets.length > 0) {
      htmlBody += `<ul>\n` + currentBullets.map((b) => {
        let formattedBullet = b;
        // Pada template executive_serif, tonjolkan angka kuantitatif / metrik
        if (templateId === 'executive_serif') {
          formattedBullet = formattedBullet.replace(
            /(\d+(?:\.\d+)?%|\b\d+\b(?:\s*(?:karyawan|user|pengguna|orang|proyek|dashboard|hari|bulan|tahun))?|\bRp\s?[\d\.]+|\bIPK:\s?[\d\.]+)/gi,
            '<strong>$1</strong>'
          );
        }
        return `  <li>${formattedBullet}</li>\n`;
      }).join('') + `</ul>\n`;
      currentBullets = [];
    }
  };

  while (i < lines.length) {
    const rawLine = lines[i];
    if (rawLine === undefined) {
      i++;
      continue;
    }

    const trimmed = rawLine.trim();

    // Baris kosong
    if (!trimmed) {
      flushBullets();
      i++;
      continue;
    }

    // Abaikan garis pembatas ascii lama jika ada
    if (trimmed.startsWith('===') || trimmed.startsWith('---')) {
      i++;
      continue;
    }

    // 1. Deteksi Judul Bagian (PENGALAMAN KERJA, PENDIDIKAN, KEAHLIAN TEKNIS, RINGKASAN PROFESIONAL, PROJECTS)
    const isSectionHeader =
      trimmed === trimmed.toUpperCase() &&
      trimmed.length > 3 &&
      !trimmed.includes('|') &&
      !trimmed.startsWith('•') &&
      !trimmed.startsWith('-');

    if (isSectionHeader) {
      flushBullets();
      htmlBody += `<div class="section-header">${trimmed}</div>\n`;
      i++;
      continue;
    }

    // 2. Deteksi Baris Khusus Tech: Tools & Stack (Contoh: Tools: AEM · Sprinklr atau Stack: PHP · MySQL)
    if (/^(?:Tools|Stack|Tech Stack|Alat):\s*/i.test(trimmed)) {
      flushBullets();
      const match = trimmed.match(/^(Tools|Stack|Tech Stack|Alat):\s*(.*)/i);
      const label = match ? match[1] : 'Stack';
      const content = match ? match[2] : '';
      htmlBody += `<div class="tech-tools-bar"><strong>${label}:</strong> ${content}</div>\n`;
      i++;
      continue;
    }

    // 3. Deteksi Baris Tabel 2-Kolom Technical Skills (Contoh: | QA & Testing | Test Plan, Regression... |)
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushBullets();
      const cells = trimmed.split('|').map((c) => c.trim()).filter(Boolean);
      if (cells.length >= 2) {
        htmlBody += `
          <div class="tech-skills-table">
            <div class="tech-skill-row">
              <div class="tech-skill-category">${cells[0]}</div>
              <div class="tech-skill-items">${cells[1]}</div>
            </div>
          </div>\n`;
        i++;
        continue;
      }
    }

    // Pada template Tech Specialist: Otomatis ubah bullet ber-titik dua di KEAHLIAN TEKNIS menjadi grid 2-kolom
    if (templateId === 'tech_specialist' && trimmed.startsWith('•') && trimmed.includes(':')) {
      flushBullets();
      const clean = trimmed.replace(/^•\s*/, '');
      const colonIdx = clean.indexOf(':');
      const cat = clean.substring(0, colonIdx).trim();
      const items = clean.substring(colonIdx + 1).trim();
      htmlBody += `
        <div class="tech-skills-table">
          <div class="tech-skill-row">
            <div class="tech-skill-category">${cat}</div>
            <div class="tech-skill-items">${items}</div>
          </div>
        </div>\n`;
      i++;
      continue;
    }

    // 4. Deteksi Baris Pekerjaan/Pendidikan/Proyek dengan Tanggal (Mengandung '|')
    if (trimmed.includes('|') && !trimmed.startsWith('•') && !trimmed.startsWith('-')) {
      flushBullets();
      const parts = trimmed.split('|').map((p) => p.trim());

      // Jika formatnya: Posisi | Perusahaan | Tanggal
      if (parts.length >= 3) {
        const leftText = parts.slice(0, parts.length - 1).join(' | ');
        const dateText = parts[parts.length - 1];
        htmlBody += `
          <div class="row-flex">
            <span>${leftText}</span>
            <span>${dateText}</span>
          </div>\n`;
      } else if (parts.length === 2) {
        // Cek jika bagian kanan mengandung tahun/tanggal (contoh: 2020 - 2024 atau Jan 2024 - Agu 2024)
        if (/\d{4}/.test(parts[1] || '')) {
          htmlBody += `
            <div class="row-flex">
              <span>${parts[0]}</span>
              <span>${parts[1]}</span>
            </div>\n`;
        } else {
          htmlBody += `<div class="row-sub">${trimmed}</div>\n`;
        }
      } else {
        htmlBody += `<div class="row-sub">${trimmed}</div>\n`;
      }
      i++;
      continue;
    }

    // 5. Deteksi Butir Peluru (Bullet Points)
    if (trimmed.startsWith('•') || trimmed.startsWith('-') || trimmed.startsWith('*')) {
      const cleanBullet = trimmed.replace(/^[•\-\*]\s*/, '');
      currentBullets.push(cleanBullet);
      i++;
      continue;
    }

    // 6. Paragraf Ringkasan / Deskripsi Normal
    flushBullets();
    htmlBody += `<div class="regular-text">${trimmed}</div>\n`;
    i++;
  }

  flushBullets();
  return htmlBody;
}

export function ExportResumeModal({
  isOpen,
  onClose,
  resumeTitle,
  atsPlainText = '',
  templateId = 'harvard_classic',
}: ExportResumeModalProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('PDF');
  const [previewMode, setPreviewMode] = useState<'stylized' | 'raw'>('stylized');
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  const currentTemplate: ResumeTemplateInfo =
    RESUME_TEMPLATES.find((t) => t.id === templateId) || RESUME_TEMPLATES[0]!;

  // Dapatkan nama kandidat dari baris pertama teks aktif
  const candidateName = atsPlainText.split('\n')[0]?.trim() || 'AULIA RAHMA';

  /**
   * Menghasilkan styling CSS spesifik untuk masing-masing template
   */
  const getTemplateCss = (tplId: ResumeTemplateId): string => {
    switch (tplId) {
      case 'tech_specialist':
        return `
          @page { size: A4; margin: 14mm 14mm 14mm 14mm; }
          body {
            font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 8.8pt;
            line-height: 1.28;
            color: #0f172a;
            background: #fff;
            margin: 0;
            padding: 0;
            -webkit-print-color-adjust: exact;
          }
          .tech-split-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            background-color: #1e3a5f;
            color: #ffffff;
            padding: 10px 14px;
            margin-bottom: 8px;
            border-radius: 2px;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .tech-header-left {
            text-align: left;
          }
          .tech-name {
            font-size: 15.5pt;
            font-weight: 800;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            color: #ffffff;
            line-height: 1.15;
          }
          .tech-sub-role {
            font-size: 8.5pt;
            font-weight: 500;
            color: #cbd5e1;
            margin-top: 3px;
          }
          .tech-header-right {
            text-align: right;
            font-size: 8pt;
            color: #ffffff;
            line-height: 1.35;
          }
          .tech-header-right div {
            color: #ffffff;
          }
          .section-header {
            font-size: 10.5pt;
            font-weight: 800;
            color: #1e3a5f;
            border-bottom: 1.5px solid #1e3a5f;
            padding-bottom: 1px;
            margin-top: 9px;
            margin-bottom: 3px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .row-flex {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            font-weight: 700;
            font-size: 9pt;
            color: #0f172a;
            margin-top: 3.5px;
          }
          .row-sub {
            font-size: 8.5pt;
            color: #475569;
            margin-bottom: 1px;
          }
          .tech-tools-bar {
            font-size: 8.5pt;
            color: #475569;
            margin-top: 1px;
            margin-bottom: 2px;
            font-style: italic;
          }
          .tech-tools-bar strong {
            color: #1e293b;
            font-weight: 700;
            font-style: normal;
          }
          .tech-skills-table {
            margin-top: 2px;
            margin-bottom: 3px;
            display: table;
            width: 100%;
          }
          .tech-skill-row {
            display: table-row;
          }
          .tech-skill-category {
            display: table-cell;
            font-weight: 700;
            font-size: 8.5pt;
            color: #0f172a;
            width: 22%;
            padding-right: 8px;
            padding-top: 1px;
            padding-bottom: 1px;
            vertical-align: top;
            white-space: nowrap;
          }
          .tech-skill-items {
            display: table-cell;
            font-size: 8.5pt;
            color: #334155;
            padding-top: 1px;
            padding-bottom: 1px;
            vertical-align: top;
            line-height: 1.25;
          }
          .regular-text {
            font-size: 8.5pt;
            text-align: justify;
            line-height: 1.28;
            margin-bottom: 3px;
            color: #334155;
          }
          ul {
            margin: 1px 0 4px 14px;
            padding: 0;
          }
          li {
            font-size: 8.5pt;
            line-height: 1.28;
            margin-bottom: 1.5px;
            text-align: justify;
            color: #334155;
          }
        `;

      case 'modern_tech':
        return `
          @page { size: A4; margin: 16mm; }
          body {
            font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 9.5pt;
            line-height: 1.35;
            color: #0f172a;
            background: #fff;
            margin: 0;
            padding: 0;
          }
          .header { margin-bottom: 8px; text-align: center; }
          .name { font-size: 18pt; font-weight: 800; letter-spacing: 0.5px; margin-bottom: 3px; text-transform: uppercase; color: #0f172a; }
          .contact-bar { font-size: 9pt; color: #475569; margin-bottom: 6px; line-height: 1.4; }
          .section-header {
            font-size: 11pt;
            font-weight: 700;
            color: #0F8B76;
            border-bottom: 2px solid #0F8B76;
            padding-bottom: 2px;
            margin-top: 11px;
            margin-bottom: 4px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .row-flex { display: flex; justify-content: space-between; font-weight: 600; font-size: 9.5pt; color: #0f172a; margin-top: 4px; }
          .row-sub { font-size: 9pt; color: #64748b; margin-bottom: 2px; }
          .regular-text { font-size: 9.5pt; text-align: justify; line-height: 1.35; margin-bottom: 4px; color: #334155; }
          ul { margin: 2px 0 5px 18px; padding: 0; }
          li { font-size: 9pt; line-height: 1.35; margin-bottom: 2px; text-align: justify; color: #334155; }
        `;

      case 'executive_serif':
        return `
          @page { size: A4; margin: 18mm; }
          body {
            font-family: Georgia, Garamond, serif;
            font-size: 10pt;
            line-height: 1.35;
            color: #0f172a;
            background: #fff;
            margin: 0;
            padding: 0;
          }
          .header { margin-bottom: 8px; text-align: center; }
          .name { font-size: 19pt; font-weight: bold; letter-spacing: 0.75px; margin-bottom: 3px; text-transform: uppercase; color: #0f172a; }
          .contact-bar { font-size: 9pt; color: #334155; margin-bottom: 6px; line-height: 1.4; }
          .section-header {
            font-size: 11.5pt;
            font-weight: bold;
            color: #0f172a;
            border-bottom: 3px double #0f172a;
            padding-bottom: 2px;
            margin-top: 12px;
            margin-bottom: 5px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .row-flex { display: flex; justify-content: space-between; font-weight: bold; font-size: 9.5pt; color: #0f172a; margin-top: 4px; }
          .row-sub { font-size: 9pt; color: #475569; margin-bottom: 2px; font-style: italic; }
          .regular-text { font-size: 9.5pt; text-align: justify; line-height: 1.35; margin-bottom: 4px; color: #1e293b; }
          ul { margin: 2px 0 5px 18px; padding: 0; }
          li { font-size: 9pt; line-height: 1.35; margin-bottom: 2px; text-align: justify; color: #1e293b; }
        `;

      case 'compact_one_page':
        return `
          @page { size: A4; margin: 12mm; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            font-size: 9pt;
            line-height: 1.22;
            color: #111;
            background: #fff;
            margin: 0;
            padding: 0;
          }
          .header { margin-bottom: 4px; text-align: center; }
          .name { font-size: 16pt; font-weight: bold; letter-spacing: 0.25px; margin-bottom: 2px; text-transform: uppercase; }
          .contact-bar { font-size: 8.5pt; color: #333; margin-bottom: 4px; line-height: 1.3; }
          .section-header {
            font-size: 10pt;
            font-weight: bold;
            border-bottom: 1.2px solid #222;
            padding-bottom: 1px;
            margin-top: 6px;
            margin-bottom: 3px;
            text-transform: uppercase;
          }
          .row-flex { display: flex; justify-content: space-between; font-weight: bold; font-size: 8.5pt; margin-top: 2px; }
          .row-sub { font-size: 8.5pt; color: #444; margin-bottom: 1px; }
          .regular-text { font-size: 8.5pt; text-align: justify; line-height: 1.22; margin-bottom: 3px; }
          ul { margin: 1px 0 3px 14px; padding: 0; }
          li { font-size: 8.5pt; line-height: 1.22; margin-bottom: 1px; text-align: justify; }
        `;

      case 'harvard_classic':
      default:
        return `
          @page { size: A4; margin: 18mm; }
          body {
            font-family: 'Times New Roman', Times, serif;
            font-size: 10pt;
            line-height: 1.3;
            color: #000;
            background: #fff;
            margin: 0;
            padding: 0;
          }
          .header { margin-bottom: 8px; text-align: center; }
          .name { font-size: 18pt; font-weight: bold; letter-spacing: 0.5px; margin-bottom: 3px; text-transform: uppercase; }
          .contact-bar { font-size: 9pt; color: #222; margin-bottom: 6px; line-height: 1.4; }
          .section-header {
            font-size: 11pt;
            font-weight: bold;
            border-bottom: 1.5px solid #000;
            padding-bottom: 1px;
            margin-top: 10px;
            margin-bottom: 4px;
            text-transform: uppercase;
          }
          .row-flex { display: flex; justify-content: space-between; align-items: baseline; font-weight: bold; font-size: 9.5pt; margin-top: 4px; }
          .row-sub { font-size: 9pt; color: #333; margin-bottom: 2px; }
          .regular-text { font-size: 9.5pt; text-align: justify; line-height: 1.35; margin-bottom: 4px; }
          ul { margin: 2px 0 5px 18px; padding: 0; }
          li { font-size: 9pt; line-height: 1.3; margin-bottom: 2px; text-align: justify; }
        `;
    }
  };

  /**
   * Menghasilkan dokumen lengkap siap cetak berstandar ATS sesuai template
   */
  const getDocumentHtml = (): string => {
    const parsedBody = parseResumeToStylizedHtml(atsPlainText, templateId);
    const customCss = getTemplateCss(templateId);

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Resume - ${candidateName} (${currentTemplate.name})</title>
        <style>
          * { box-sizing: border-box; }
          ${customCss}
        </style>
      </head>
      <body>
        ${parsedBody}
      </body>
      </html>
    `;
  };

  const handleCopyText = () => {
    navigator.clipboard.writeText(atsPlainText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExecuteDownload = () => {
    setIsExporting(true);

    try {
      const sanitizedName = candidateName.replace(/\s+/g, '_');

      if (selectedFormat === 'PDF') {
        // Cetak / Simpan PDF Vektor Asli via Print Dialog
        const printWindow = window.open('', '_blank');
        if (printWindow) {
          printWindow.document.write(getDocumentHtml());
          printWindow.document.close();
          printWindow.focus();
          setTimeout(() => {
            printWindow.print();
          }, 300);
        }
      } else if (selectedFormat === 'DOCX') {
        // Dokumen Word Resmi (.doc) dengan styling template yang cocok
        const customCss = getTemplateCss(templateId);
        const wordHtml = `
          <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
          <head>
            <meta charset="utf-8">
            <title>${candidateName} - Resume</title>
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
            ${getDocumentHtml().replace(/<!DOCTYPE html>[\s\S]*?<body>/, '').replace(/<\/body>[\s\S]*?<\/html>/, '')}
          </body>
          </html>
        `;

        const blob = new Blob(['\ufeff' + wordHtml], {
          type: 'application/msword;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Resume_${sanitizedName}_${templateId}.doc`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else {
        // Teks Bersih (.txt)
        const blob = new Blob([atsPlainText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Resume_${sanitizedName}_ATS.txt`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }

      onClose();
    } catch (err) {
      console.error('Export error:', err);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-floating border border-app-border w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-app-border bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-softest text-teal-primary flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-base">Ekspor Resume Standar Profesional</h3>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    currentTemplate.isPremium
                      ? 'bg-amber-100 text-amber-800 border border-amber-300'
                      : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  }`}
                >
                  {currentTemplate.badgeLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Template: <strong className="text-slate-700">{currentTemplate.name}</strong> · {candidateName}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 overflow-y-auto space-y-4">
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-xs text-emerald-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Format tata letak <strong>{currentTemplate.name}</strong> ({currentTemplate.recommendedFor}) siap diekspor tanpa grafik/tabel yang merusak parser ATS.
            </span>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Pilih Format Unduhan</label>
            <div className="grid grid-cols-3 gap-3">
              {[
                { id: 'PDF', label: 'PDF Vektor Cetak', desc: `Standar ${currentTemplate.name}` },
                { id: 'DOCX', label: 'Word (.doc)', desc: 'Bisa diedit di MS Word' },
                { id: 'TXT', label: 'Plain Text (.txt)', desc: 'Teks murni ATS' },
              ].map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setSelectedFormat(fmt.id as ExportFormat)}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    selectedFormat === fmt.id
                      ? 'border-teal-primary bg-teal-softest/40 text-teal-dark shadow-xs'
                      : 'border-app-border hover:border-slate-300 bg-white text-slate-700'
                  }`}
                >
                  <span className="font-bold text-xs block">{fmt.label}</span>
                  <span className="text-[10px] text-slate-400 mt-0.5 block">{fmt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Toggle Mode Pratinjau */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-700">Pratinjau Resume</span>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('stylized')}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                      previewMode === 'stylized'
                        ? 'bg-white text-teal-dark font-bold shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Format Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('raw')}
                    className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                      previewMode === 'raw'
                        ? 'bg-white text-teal-dark font-bold shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Teks Mentah
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyText}
                className="text-xs font-medium text-teal-primary hover:text-teal-dark flex items-center gap-1 transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Tersalin' : 'Salin Teks'}</span>
              </button>
            </div>

            {previewMode === 'stylized' ? (
              <div
                className="border border-slate-200 rounded-xl p-4 bg-white max-h-60 overflow-y-auto text-slate-800 shadow-inner text-xs leading-relaxed modal-resume-preview"
                style={{ fontFamily: currentTemplate.fontFamily }}
              >
                <style>{`
                  .modal-resume-preview .tech-split-header { display: flex; justify-content: space-between; align-items: center; background-color: #1e3a5f; color: #ffffff; padding: 10px 12px; margin-bottom: 8px; border-radius: 4px; }
                  .modal-resume-preview .tech-header-left { text-align: left; }
                  .modal-resume-preview .tech-name { font-size: 15px; font-weight: 800; text-transform: uppercase; color: #ffffff; line-height: 1.15; }
                  .modal-resume-preview .tech-sub-role { font-size: 10px; font-weight: 500; color: #cbd5e1; margin-top: 2px; }
                  .modal-resume-preview .tech-header-right { text-align: right; font-size: 9px; color: #ffffff; line-height: 1.35; }
                  .modal-resume-preview .tech-header-right div { color: #ffffff; }
                  .modal-resume-preview .header { text-align: center; margin-bottom: 6px; }
                  .modal-resume-preview .name { font-size: 15px; font-weight: bold; text-transform: uppercase; margin-bottom: 2px; }
                  .modal-resume-preview .contact-bar { font-size: 10.5px; color: #475569; margin-bottom: 6px; }
                  .modal-resume-preview .section-header { font-size: 11px; font-weight: 800; text-transform: uppercase; border-bottom: 1.5px solid #1e3a5f; color: #1e3a5f; padding-bottom: 1px; margin-top: 7px; margin-bottom: 3px; letter-spacing: 0.5px; }
                  .modal-resume-preview .row-flex { display: flex; justify-content: space-between; font-size: 10.5px; font-weight: bold; margin-top: 3px; }
                  .modal-resume-preview .row-sub { font-size: 10px; color: #64748b; margin-bottom: 2px; }
                  .modal-resume-preview .tech-tools-bar { font-size: 10px; color: #475569; margin-top: 1px; margin-bottom: 2px; font-style: italic; }
                  .modal-resume-preview .tech-tools-bar strong { color: #1e293b; font-weight: 700; font-style: normal; }
                  .modal-resume-preview .tech-skills-table { margin-top: 2px; margin-bottom: 3px; display: table; width: 100%; }
                  .modal-resume-preview .tech-skill-row { display: table-row; }
                  .modal-resume-preview .tech-skill-category { display: table-cell; font-weight: 700; font-size: 10px; color: #0f172a; width: 22%; padding-right: 6px; vertical-align: top; white-space: nowrap; }
                  .modal-resume-preview .tech-skill-items { display: table-cell; font-size: 10px; color: #334155; vertical-align: top; line-height: 1.25; }
                  .modal-resume-preview .regular-text { font-size: 10.5px; text-align: justify; line-height: 1.3; margin-bottom: 3px; }
                  .modal-resume-preview ul { margin: 1px 0 3px 14px; padding: 0; list-style-type: disc; }
                  .modal-resume-preview li { font-size: 10px; line-height: 1.25; margin-bottom: 1.5px; text-align: justify; }
                `}</style>
                <div dangerouslySetInnerHTML={{ __html: parseResumeToStylizedHtml(atsPlainText, templateId) }} />
              </div>
            ) : (
              <pre className="p-3 bg-slate-50 border border-app-border rounded-xl font-mono text-[11px] text-slate-700 max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {atsPlainText}
              </pre>
            )}
          </div>
        </div>

        {/* Footer Modal */}
        <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-app-border bg-slate-50/50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={handleExecuteDownload}
            disabled={isExporting}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-teal-primary hover:bg-teal-dark rounded-xl transition-all shadow-card flex items-center gap-1.5"
          >
            {selectedFormat === 'PDF' ? (
              <>
                <Printer className="w-3.5 h-3.5" />
                <span>Simpan / Cetak PDF Vektor ({candidateName})</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Unduh {selectedFormat === 'DOCX' ? 'Word (.doc)' : 'Plain Text'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export const ExportModal = ExportResumeModal;
