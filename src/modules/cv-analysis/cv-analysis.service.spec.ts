import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CvAnalysisService } from './cv-analysis.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { AiOrchestratorService } from '../ai/services/ai-orchestrator.service';
import { CareerProfileService } from '../career-profile/career-profile.service';
import { CvUploadStatus } from '@prisma/client';

describe('CvAnalysisService', () => {
  let service: CvAnalysisService;

  const mockPrismaService = {
    rawCvDocument: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
    },
    parsedCvData: {
      create: jest.fn(),
      upsert: jest.fn(),
    },
    cvAtsAuditReport: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  const mockAiOrchestrator = {
    executeTask: jest.fn(),
  };

  const mockCareerProfileService = {
    syncFromParsedCv: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CvAnalysisService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: AiOrchestratorService, useValue: mockAiOrchestrator },
        { provide: CareerProfileService, useValue: mockCareerProfileService },
      ],
    }).compile();

    service = module.get<CvAnalysisService>(CvAnalysisService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('uploadCv', () => {
    it('should reject file with unsupported mime type', async () => {
      const file = {
        mimetype: 'image/png',
        size: 1024,
        originalname: 'cv.png',
        buffer: Buffer.from('dummy'),
      } as Express.Multer.File;

      await expect(service.uploadCv('user-1', file)).rejects.toThrow(BadRequestException);
    });

    it('should reject file exceeding 5MB', async () => {
      const file = {
        mimetype: 'application/pdf',
        size: 6 * 1024 * 1024,
        originalname: 'big_cv.pdf',
        buffer: Buffer.alloc(6 * 1024 * 1024),
      } as Express.Multer.File;

      await expect(service.uploadCv('user-1', file)).rejects.toThrow(BadRequestException);
    });

    it('should successfully upload valid PDF document', async () => {
      const file = {
        mimetype: 'application/pdf',
        size: 1024 * 100,
        originalname: 'my_resume.pdf',
        buffer: Buffer.from('PDF content mock'),
      } as Express.Multer.File;

      mockPrismaService.rawCvDocument.create.mockResolvedValue({
        id: 'doc-1',
        userId: 'user-1',
        originalFilename: 'my_resume.pdf',
        status: CvUploadStatus.UPLOADED,
      });

      const result = await service.uploadCv('user-1', file);
      expect(result.id).toBe('doc-1');
      expect(mockPrismaService.rawCvDocument.create).toHaveBeenCalled();
      expect(mockPrismaService.parsedCvData.upsert).toHaveBeenCalled();
    });

    it('should extract PDF Tj stream text blocks during upload', async () => {
      const pdfBlocks = Array.from(
        { length: 12 },
        (_, i) => `(BulletPoint${i} SQL Python Tableau)\\nTj`,
      ).join(' ');
      const file = {
        mimetype: 'application/pdf',
        size: Buffer.byteLength(pdfBlocks),
        originalname: 'aulia_cv.pdf',
        buffer: Buffer.from(pdfBlocks, 'binary'),
      } as Express.Multer.File;

      mockPrismaService.rawCvDocument.create.mockResolvedValue({
        id: 'doc-pdf-1',
        userId: 'user-1',
        originalFilename: 'aulia_cv.pdf',
        status: CvUploadStatus.UPLOADED,
      });

      await service.uploadCv('user-1', file);
      expect(mockPrismaService.parsedCvData.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            rawText: expect.stringContaining('BulletPoint0 SQL Python Tableau'),
          }),
        }),
      );
    });

    it('should extract text from real DOCX ZIP archive via mammoth and mark status PARSED', async () => {
      const docxBuffer = buildMinimalDocxBuffer(
        'Aulia Rahma - Junior Data Analyst. Pengalaman SQL Python PostgreSQL dan Tableau.',
      );
      const file = {
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: docxBuffer.length,
        originalname: 'real_cv.docx',
        buffer: docxBuffer,
      } as Express.Multer.File;

      mockPrismaService.rawCvDocument.create.mockResolvedValue({
        id: 'doc-docx-1',
        userId: 'user-1',
        originalFilename: 'real_cv.docx',
        status: CvUploadStatus.PARSED,
      });

      const doc = await service.uploadCv('user-1', file);
      expect(doc.status).toBe(CvUploadStatus.PARSED);
      expect(mockPrismaService.parsedCvData.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            rawText: expect.stringContaining('Junior Data Analyst'),
            parserModelVersion: 'mammoth-docx',
          }),
        }),
      );
    });

    it('should reject corrupt PK/ZIP DOCX file with BadRequestException', async () => {
      const corruptDocx = Buffer.from('PK\x03\x04corrupt-binary-not-a-valid-zip-archive');
      const file = {
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: corruptDocx.length,
        originalname: 'corrupt_cv.docx',
        buffer: corruptDocx,
      } as Express.Multer.File;

      await expect(service.uploadCv('user-1', file)).rejects.toThrow(BadRequestException);
    });

    it('should reject empty or scanned image-only %PDF- document with BadRequestException', async () => {
      const emptyPdfBuffer = buildMinimalPdfBuffer('');
      const file = {
        mimetype: 'application/pdf',
        size: emptyPdfBuffer.length,
        originalname: 'scanned_only.pdf',
        buffer: emptyPdfBuffer,
      } as Express.Multer.File;

      await expect(service.uploadCv('user-1', file)).rejects.toThrow(BadRequestException);
    });

    it('should extract real text layer from %PDF- document via pdf-parse and mark status PARSED', async () => {
      const realPdfBuffer = buildMinimalPdfBuffer(
        'Aulia Rahma Senior Data Analyst Python SQL PostgreSQL Tableau Dashboarding',
      );
      const file = {
        mimetype: 'application/pdf',
        size: realPdfBuffer.length,
        originalname: 'text_layer_cv.pdf',
        buffer: realPdfBuffer,
      } as Express.Multer.File;

      mockPrismaService.rawCvDocument.create.mockResolvedValue({
        id: 'doc-real-pdf-1',
        userId: 'user-1',
        originalFilename: 'text_layer_cv.pdf',
        status: CvUploadStatus.PARSED,
      });

      const doc = await service.uploadCv('user-1', file);
      expect(doc.status).toBe(CvUploadStatus.PARSED);
      expect(mockPrismaService.parsedCvData.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            rawText: expect.stringContaining('Senior Data Analyst Python SQL PostgreSQL'),
            parserModelVersion: 'pdf-parse',
          }),
        }),
      );
    });
  });

  describe('auditCv (ATS Readiness & 2 Credits Consumption)', () => {
    it('should throw NotFoundException if CV doc does not exist', async () => {
      mockPrismaService.rawCvDocument.findFirst.mockResolvedValue(null);

      await expect(service.auditCv('user-1', 'nonexistent', 'idemp-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should execute ATS audit through AI gateway and persist report', async () => {
      mockPrismaService.rawCvDocument.findFirst.mockResolvedValue({
        id: 'doc-1',
        userId: 'user-1',
        originalFilename: 'my_cv.pdf',
        parsedData: null,
      });

      mockPrismaService.rawCvDocument.update.mockResolvedValue({ id: 'doc-1' });

      mockAiOrchestrator.executeTask.mockResolvedValue({
        data: {
          atsReadabilityScore: 92.5,
          impactScore: 88.0,
          brevityScore: 95.0,
          overallScore: 91.8,
          atsFormattingIssues: [],
          bulletPointImprovements: [
            { original: 'Worked on api', improved: 'Engineered high-throughput API' },
          ],
        },
        latencyMs: 120,
        provider: 'mock',
        tokensUsed: 450,
      });

      mockPrismaService.parsedCvData.upsert.mockResolvedValue({ id: 'parsed-1' });
      mockPrismaService.cvAtsAuditReport.create.mockResolvedValue({
        id: 'report-1',
        overallScore: 91.8,
        atsReadabilityScore: 92.5,
      });

      const report = await service.auditCv('user-1', 'doc-1', 'idemp-audit-1');
      expect(report.id).toBe('report-1');
      expect(mockAiOrchestrator.executeTask).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          taskType: 'CV_ANALYSIS',
          idempotencyKey: 'idemp-audit-1',
        }),
      );
      expect(mockPrismaService.rawCvDocument.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: CvUploadStatus.ANALYZED },
        }),
      );
    });

    it('should revert CV document status back to UPLOADED when AI/credit execution fails', async () => {
      mockPrismaService.rawCvDocument.findFirst.mockResolvedValue({
        id: 'doc-fail-1',
        userId: 'user-1',
        originalFilename: 'failed_cv.pdf',
        parsedData: { rawText: 'CV text content' },
      });
      mockPrismaService.rawCvDocument.update.mockResolvedValue({ id: 'doc-fail-1' });
      mockAiOrchestrator.executeTask.mockRejectedValue(
        new BadRequestException('Insufficient credits for CV audit'),
      );

      await expect(service.auditCv('user-1', 'doc-fail-1', 'idemp-fail-1')).rejects.toThrow(
        BadRequestException,
      );

      expect(mockPrismaService.rawCvDocument.update).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: { id: 'doc-fail-1' },
          data: { status: CvUploadStatus.PROCESSING },
        }),
      );
      expect(mockPrismaService.rawCvDocument.update).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { id: 'doc-fail-1' },
          data: { status: CvUploadStatus.UPLOADED },
        }),
      );
    });
  });

  describe('getAuditReport & listUserCvs', () => {
    it('should throw NotFoundException when report does not exist', async () => {
      mockPrismaService.cvAtsAuditReport.findFirst.mockResolvedValue(null);

      await expect(service.getAuditReport('user-1', 'missing-cv')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return user CVs ordered by createdAt desc', async () => {
      mockPrismaService.rawCvDocument.findMany.mockResolvedValue([
        { id: 'doc-1', originalFilename: 'CV_Aulia.pdf' },
      ]);

      const docs = await service.listUserCvs('user-1');
      expect(docs).toHaveLength(1);
      expect(mockPrismaService.rawCvDocument.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
        }),
      );
    });
  });

  describe('extractProfileFromCv (CV_PARSING 1 Credit -> CareerProfile)', () => {
    it('should throw NotFoundException when CV document does not belong to user', async () => {
      mockPrismaService.rawCvDocument.findFirst.mockResolvedValue(null);

      await expect(
        service.extractProfileFromCv('user-1', 'cv-missing', { idempotencyKey: 'k-404' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when CV rawText is empty or too short', async () => {
      mockPrismaService.rawCvDocument.findFirst.mockResolvedValue({
        id: 'doc-empty',
        userId: 'user-1',
        status: CvUploadStatus.UPLOADED,
        parsedData: { rawText: 'Too short' },
      });

      await expect(
        service.extractProfileFromCv('user-1', 'doc-empty', { idempotencyKey: 'k-400' }),
      ).rejects.toThrow(BadRequestException);
      expect(mockAiOrchestrator.executeTask).not.toHaveBeenCalled();
    });

    it('should invoke CV_PARSING AI task (1 credit), persist structuredJson, and call syncFromParsedCv', async () => {
      mockPrismaService.rawCvDocument.findFirst.mockResolvedValue({
        id: 'doc-real',
        userId: 'user-1',
        status: CvUploadStatus.UPLOADED,
        parsedData: {
          rawText:
            'Aulia Rahma - Junior Data Analyst. Pengalaman SQL Python Tableau di PT Lintas Data Nusantara.',
          parserModelVersion: 'pdf-parse',
        },
      });
      mockAiOrchestrator.executeTask.mockResolvedValue({
        data: {
          headline: 'Junior Data Analyst',
          skills: [{ name: 'SQL' }],
          experiences: [],
          educations: [],
        },
        latencyMs: 85,
      });
      mockPrismaService.parsedCvData.upsert.mockResolvedValue({ id: 'parsed-1' });
      mockPrismaService.rawCvDocument.update.mockResolvedValue({ status: CvUploadStatus.PARSED });
      mockCareerProfileService.syncFromParsedCv.mockResolvedValue({
        summary: {
          updatedProfileFields: ['headline'],
          addedExperiences: 0,
          skippedExperiences: 0,
          addedEducations: 0,
          skippedEducations: 0,
          upsertedSkills: 1,
        },
        profile: { id: 'prof-1', headline: 'Junior Data Analyst' },
      });

      const res = await service.extractProfileFromCv('user-1', 'doc-real', {
        idempotencyKey: 'k-extract-1',
        overwriteProfileFields: true,
      });

      expect(res.cvDocumentId).toBe('doc-real');
      expect(res.creditsCharged).toBe(1);
      expect(res.summary.upsertedSkills).toBe(1);
      expect(mockAiOrchestrator.executeTask).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          taskType: 'CV_PARSING',
          idempotencyKey: 'k-extract-1',
        }),
      );
      expect(mockPrismaService.rawCvDocument.update).toHaveBeenCalledWith({
        where: { id: 'doc-real' },
        data: { status: CvUploadStatus.PARSED },
      });
      expect(mockCareerProfileService.syncFromParsedCv).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ headline: 'Junior Data Analyst' }),
        { overwriteProfileFields: true },
      );
    });
  });
});

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i] ?? 0;
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildMinimalDocxBuffer(text: string): Buffer {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const files = [
    {
      name: '[Content_Types].xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '</Relationships>',
    },
    {
      name: 'word/document.xml',
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        `<w:body><w:p><w:r><w:t>${escaped}</w:t></w:r></w:p></w:body>` +
        '</w:document>',
    },
  ];

  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const dataBuf = Buffer.from(file.content, 'utf8');
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    localChunks.push(localHeader, dataBuf);
    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBuf.length;
  }

  const centralSize = centralChunks.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}

function buildMinimalPdfBuffer(text: string): Buffer {
  const escaped = text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const streamContent = text ? `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET` : '';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'latin1')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'latin1'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'latin1');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'latin1');
}
