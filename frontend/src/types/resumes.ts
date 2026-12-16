export type ResumeStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

export interface ResumeBulletPoint {
  id: string;
  sectionId: string;
  primaryText: string;
  secondaryText?: string | null;
  tertiaryText?: string | null;
  dateRangeText?: string | null;
  bulletPoints?: unknown[];
  provenanceStoryId?: string | null;
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResumeSection {
  id: string;
  resumeId: string;
  sectionType: string;
  displayTitle: string;
  orderIndex: number;
  isVisible: boolean;
  bulletPoints: ResumeBulletPoint[];
  createdAt: string;
  updatedAt: string;
}

export interface Resume {
  id: string;
  userId: string;
  title: string;
  targetRole?: string | null;
  templateIdentifier: string;
  status: ResumeStatus;
  primaryLanguage: string;
  customCss?: string | null;
  metadata?: Record<string, unknown>;
  sections?: ResumeSection[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateBulletPointDto {
  primaryText: string;
  secondaryText?: string;
  provenanceStoryId?: string;
  orderIndex?: number;
}

export interface CreateSectionDto {
  sectionType: string;
  displayTitle: string;
  orderIndex: number;
  isVisible?: boolean;
  bulletPoints?: CreateBulletPointDto[];
}

export interface CreateResumeDto {
  title: string;
  targetRole?: string;
  templateIdentifier?: string;
  primaryLanguage?: string;
  sections?: CreateSectionDto[];
}

export interface ReorderSectionsDto {
  sectionIdsOrder: string[];
}

export interface ExportResumeDto {
  exportFormat?: 'PDF' | 'DOCX' | 'TXT';
}

export interface ResumeExportRecord {
  id: string;
  resumeId: string;
  userId: string;
  exportFormat: string;
  storagePath: string;
  fileSizeBytes: number;
  createdAt: string;
}

export interface ResumeExportResult {
  exportRecord: ResumeExportRecord;
  atsPlainText: string;
}
