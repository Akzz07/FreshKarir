// frontend/src/types/application.ts

export type ApplicationStage =
  | 'SAVED'
  | 'APPLIED'
  | 'SCREENING'
  | 'INTERVIEW'
  | 'OFFER'
  | 'REJECTED';

export type JobDecisionTag = 'Strong Apply' | 'Apply' | 'Consider' | 'Skip';

export interface ApplicationItem {
  id: string;
  jobAnalysisEvaluationId?: string | null;
  resumeId?: string | null;
  coverLetterId?: string | null;
  company: string;
  position: string;
  location: string;
  salaryRange?: string | null;
  matchScore: number; // Skala 1.0 - 5.0
  decision: JobDecisionTag | string;
  stage: ApplicationStage;
  appliedDate?: string | null;
  interviewDate?: string | null;
  deadlineDate?: string | null;
  linkedResumeVersion?: string | null;
  linkedCoverLetter?: boolean;
  notes?: string | null;
  portalUrl?: string | null;
  updatedAt: string;
}

export interface FunnelMetrics {
  totalSaved: number;
  totalApplied: number;
  totalScreening: number;
  totalInterview: number;
  totalOffer: number;
  totalRejected: number;
  interviewRate: number; // (Interview / Applied) * 100%
  offerRate: number;     // (Offer / Interview) * 100%
}
