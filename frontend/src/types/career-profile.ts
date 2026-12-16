export type CareerProfileTab =
  | 'ringkasan'
  | 'pengalaman'
  | 'pendidikan'
  | 'skill'
  | 'stories';

export interface VerifiedMetric {
  metricName?: string;
  value?: string | number;
  unit?: string;
  metric?: string;
  achieved?: string;
  baseline?: string;
  [key: string]: unknown;
}

export interface StoryTag {
  id?: string;
  name: string;
}

export interface StarStory {
  id: string;
  profileId?: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  reflection?: string | null;
  verifiedMetrics: VerifiedMetric[];
  associatedExperienceId?: string | null;
  associatedExperience?: {
    id: string;
    companyName: string;
    jobTitle: string;
  } | null;
  tags?: StoryTag[];
  createdAt?: string;
  updatedAt?: string;
}

export type EmploymentType =
  | 'FULL_TIME'
  | 'PART_TIME'
  | 'CONTRACT'
  | 'INTERNSHIP'
  | 'FREELANCE';

export interface WorkExperience {
  id: string;
  companyName: string;
  jobTitle: string;
  employmentType?: EmploymentType | string;
  location?: string;
  isCurrent?: boolean;
  startDate: string;
  endDate?: string | null;
  description?: string;
  skillsUsed?: string[];
}

export interface Education {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  gpa?: string | number | null;
  maxGpa?: string | number | null;
  startDate: string;
  endDate?: string | null;
  activities?: string | null;
}

export type SkillCategory = 'TECHNICAL' | 'SOFT_SKILL' | 'LANGUAGE' | 'TOOL';

export type ProficiencyLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';

export interface Skill {
  id: string;
  name: string;
  category?: SkillCategory | string;
  proficiencyLevel?: ProficiencyLevel | string;
  yearsOfExperience?: string | number;
}

export interface FullProfile {
  id: string;
  userId: string;
  headline?: string;
  summary?: string;
  phone?: string;
  locationCity?: string;
  locationCountry?: string;
  desiredRoles?: string[];
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  user?: {
    id: string;
    email: string;
    fullName: string;
    role: string;
  };
  workExperiences: WorkExperience[];
  educations: Education[];
  skills: Skill[];
  starStories: StarStory[];
}

export interface UpdateProfileDto {
  headline?: string;
  summary?: string;
  phone?: string;
  locationCity?: string;
  locationCountry?: string;
  desiredRoles?: string[];
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
}

export interface CreateExperienceDto {
  companyName: string;
  jobTitle: string;
  employmentType?: string;
  location?: string;
  isCurrent?: boolean;
  startDate: string;
  endDate?: string;
  description?: string;
  skillsUsed?: string[];
}

export interface CreateEducationDto {
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startDate: string;
  endDate?: string;
  gpa?: number;
}

export interface CreateSkillDto {
  name: string;
  category?: string;
  proficiencyLevel?: string;
  yearsOfExperience?: number;
}

