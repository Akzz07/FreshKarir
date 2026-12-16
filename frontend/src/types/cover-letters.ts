export type CoverLetterTone = 'PROFESSIONAL' | 'WARM' | 'DATA_DRIVEN';

export interface CoverLetterSection {
  id: string;
  coverLetterId: string;
  sectionType: string;
  heading?: string | null;
  bodyText: string;
  orderIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface CoverLetter {
  id: string;
  userId: string;
  jobAnalysisEvaluationId?: string | null;
  title: string;
  recipientName?: string | null;
  recipientTitle?: string | null;
  companyName: string;
  jobTitle?: string | null;
  angleWhyCompany?: string | null;
  angleProblemSolving?: string | null;
  angleUniqueApproach?: string | null;
  toneStyle?: string | null;
  contentBody: string;
  sections?: CoverLetterSection[];
  createdAt: string;
  updatedAt: string;
}

export interface GenerateCoverLetterDto {
  companyName: string;
  jobTitle: string;
  jobDescription?: string;
  jobAnalysisEvaluationId?: string;
  recipientName?: string;
  recipientTitle?: string;
  toneStyle?: string;
  idempotencyKey: string;
}

export interface UpdateCoverLetterDto {
  title?: string;
  contentBody?: string;
  angleWhyCompany?: string;
  angleProblemSolving?: string;
  angleUniqueApproach?: string;
}
