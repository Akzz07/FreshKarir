export * from './resumes';

export interface ResumeSection {
  id: string;
  name: string;
  isVisible: boolean;
  order: number;
  resumeId?: string;
  sectionType?: string;
  displayTitle?: string;
  orderIndex?: number;
  bulletPoints?: unknown[];
}
