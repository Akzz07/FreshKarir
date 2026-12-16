import { Injectable, Logger } from '@nestjs/common';
import {
  assertAllowedHttpsUrl,
  DEFAULT_BROWSER_USER_AGENT,
  extractSkillsFromText,
  fetchWithTimeout,
  formatNumericSalaryRange,
  RadarSourceJob,
  safeEncodeSegment,
  stripHtmlToText,
} from './radar-provider.utils';

interface GlintsSalaryNode {
  readonly minAmount?: number | null;
  readonly maxAmount?: number | null;
  readonly CurrencyCode?: string | null;
  readonly salaryType?: string | null;
}

interface GlintsJobItem {
  readonly id?: string | number;
  readonly title?: string;
  readonly type?: string;
  readonly workArrangementOption?: string;
  readonly company?: {
    readonly name?: string;
    readonly brandName?: string;
  };
  readonly city?: { readonly name?: string };
  readonly country?: { readonly name?: string };
  readonly salaries?: ReadonlyArray<GlintsSalaryNode> | GlintsSalaryNode | null;
  readonly category?: { readonly name?: string };
  readonly skills?: ReadonlyArray<{ readonly skill?: { readonly name?: string } }>;
  readonly updatedAt?: string;
  readonly createdAt?: string;
}

const GLINTS_ALLOWED_HOSTS: ReadonlySet<string> = new Set(['glints.com']);

const GLINTS_SEARCH_QUERY = `
query searchJobsV3($data: JobSearchConditionInput!) {
  searchJobsV3(data: $data) {
    jobsInPage {
      id
      title
      type
      workArrangementOption
      createdAt
      updatedAt
      company {
        name
        brandName
      }
      city {
        name
      }
      country {
        name
      }
      category {
        name
      }
      salaries {
        minAmount
        maxAmount
        CurrencyCode
        salaryType
      }
      skills {
        skill {
          name
        }
      }
    }
  }
}
`.trim();

@Injectable()
export class GlintsDirectProvider {
  private readonly logger = new Logger(GlintsDirectProvider.name);

  async fetchJobs(query: string, location?: string): Promise<RadarSourceJob[]> {
    try {
      const endpoint = assertAllowedHttpsUrl(
        'https://glints.com/api/v2-alc/graphql',
        GLINTS_ALLOWED_HOSTS,
      );

      const response = await fetchWithTimeout(endpoint, 6000, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'User-Agent': DEFAULT_BROWSER_USER_AGENT,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Origin: 'https://glints.com',
          Referer: 'https://glints.com/id/opportunities/jobs/explore',
        },
        body: JSON.stringify({
          operationName: 'searchJobsV3',
          query: GLINTS_SEARCH_QUERY,
          variables: {
            data: {
              SearchTerm: query.trim() || 'Data Analyst Software Engineer',
              CountryCode: 'ID',
              includeExternalJobs: true,
              pageSize: 15,
              page: 1,
            },
          },
        }),
      });

      if (!response.ok) {
        this.logger.warn(`Glints Direct returned HTTP ${response.status}`);
        return [];
      }

      const payload = (await response.json()) as {
        data?: { searchJobsV3?: { jobsInPage?: GlintsJobItem[] } };
      };
      const rows = Array.isArray(payload?.data?.searchJobsV3?.jobsInPage)
        ? payload.data.searchJobsV3.jobsInPage.slice(0, 15)
        : [];

      const fallbackLocation = location?.trim() || 'Indonesia';
      const normalized: RadarSourceJob[] = [];

      for (const item of rows) {
        const safeId = safeEncodeSegment(item.id);
        const title = item.title?.trim();
        if (!safeId || !title) continue;

        const company =
          item.company?.name?.trim() || item.company?.brandName?.trim() || 'Perusahaan di Glints';
        const locParts = [item.city?.name, item.country?.name]
          .map((part) => (typeof part === 'string' ? part.trim() : ''))
          .filter(Boolean);
        let finalLocation = locParts.length > 0 ? locParts.join(', ') : fallbackLocation;

        const arrangement = (item.workArrangementOption || '').toUpperCase();
        if (arrangement.includes('REMOTE') || arrangement.includes('WORK_FROM_HOME')) {
          finalLocation = `${finalLocation} · Remote`;
        } else if (arrangement.includes('HYBRID')) {
          finalLocation = `${finalLocation} · Hybrid`;
        }

        const salaryNode = Array.isArray(item.salaries)
          ? item.salaries[0]
          : item.salaries || undefined;
        const salaryRange = formatNumericSalaryRange(
          salaryNode?.minAmount,
          salaryNode?.maxAmount,
          salaryNode?.CurrencyCode,
          'Kompetitif (Glints)',
        );

        const explicitSkills = Array.isArray(item.skills)
          ? item.skills.map((s) => s.skill?.name?.trim() || '').filter(Boolean)
          : [];
        const categoryText = item.category?.name?.trim();
        const rawDescription = stripHtmlToText(
          [
            `Lowongan ${title} di ${company} (${finalLocation}).`,
            categoryText ? `Kategori: ${categoryText}.` : '',
            explicitSkills.length > 0 ? `Keahlian utama: ${explicitSkills.join(', ')}.` : '',
          ]
            .filter(Boolean)
            .join(' '),
        ).slice(0, 2000);

        const extractedSkills = extractSkillsFromText(`${title} ${rawDescription}`);
        const requiredSkills = Array.from(new Set([...explicitSkills, ...extractedSkills])).slice(
          0,
          12,
        );

        const rawDate = item.updatedAt || item.createdAt;
        normalized.push({
          id: `glints-${safeId}`,
          jobTitle: title,
          companyName: company,
          sourceProvider: 'Glints',
          sourceTag: 'LIVE_AGGREGATOR',
          livenessStatus: 'ACTIVE',
          sourceUrl: `https://glints.com/id/opportunities/jobs/${safeId}`,
          location: finalLocation,
          salaryRange,
          employmentType: item.type?.trim() || 'Full-time',
          requiredSkills,
          postedAt: rawDate ? String(rawDate).slice(0, 10) : 'Terbaru',
          rawDescription,
        });
      }

      return normalized;
    } catch (err) {
      this.logger.warn(`Failed to fetch Glints Direct jobs: ${(err as Error).message}`);
      return [];
    }
  }
}
