import { describe, it, expect } from 'vitest';
import {
  remotiveResponseSchema,
  remoteokResponseSchema,
  hnResponseSchema,
  jobicyResponseSchema,
  himalayasResponseSchema,
  museResponseSchema,
  workingNomadsResponseSchema,
  srResponseSchema,
  workableAccountSchema,
} from './jobboards-schemas.js';

describe('jobboards-schemas', () => {
  describe('remotiveResponseSchema', () => {
    it('accepts a valid payload and stringifies numeric ids', () => {
      const result = remotiveResponseSchema.safeParse({
        jobs: [
          {
            id: 12345,
            url: 'https://remotive.com/jobs/12345',
            title: 'Fullstack Engineer',
            company_name: 'Acme',
            publication_date: '2026-01-14T00:00:00',
          },
        ],
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.jobs[0]!.id).toBe('12345');
      }
    });

    it('defaults missing jobs array to empty', () => {
      const result = remotiveResponseSchema.safeParse({});
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.jobs).toEqual([]);
    });

    it('rejects jobs with invalid url', () => {
      const result = remotiveResponseSchema.safeParse({
        jobs: [{ id: '1', url: 'not-a-url', title: 'x' }],
      });
      expect(result.success).toBe(false);
    });
  });

  describe('remoteokResponseSchema', () => {
    it('accepts the legal notice first element plus job entries', () => {
      const result = remoteokResponseSchema.safeParse([
        { legal: 'notice', slug: undefined },
        {
          slug: 'senior-react-developer',
          id: 101,
          position: 'Senior React Developer',
          company: 'Acme',
          date: '2026-01-14T12:00:00Z',
          tags: ['react'],
          url: 'https://remoteok.com/remote-jobs/senior-react-developer',
        },
      ]);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toHaveLength(2);
        expect(result.data[1]!.id).toBe('101');
      }
    });
  });

  describe('hnResponseSchema', () => {
    it('accepts Algolia hits with nullable fields', () => {
      const result = hnResponseSchema.safeParse({
        hits: [
          {
            objectID: '42888888',
            title: null,
            story_title: 'Ask HN: Who is hiring?',
            comment_text: 'We are looking for a TypeScript contractor',
            author: 'acme_dev',
            created_at: '2026-01-14T10:00:00Z',
          },
        ],
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.hits).toHaveLength(1);
    });

    it('rejects hits missing objectID', () => {
      const result = hnResponseSchema.safeParse({ hits: [{ title: 'no id' }] });
      expect(result.success).toBe(false);
    });
  });

  describe('jobicyResponseSchema', () => {
    it('accepts valid payload and stringifies numeric ids', () => {
      const result = jobicyResponseSchema.safeParse({
        jobs: [{ id: 151421, url: 'https://jobicy.com/jobs/x', jobTitle: 'Dev', companyName: 'Co' }],
      });
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.jobs[0]!.id).toBe('151421');
    });

    it('defaults missing jobs to empty array', () => {
      expect(jobicyResponseSchema.safeParse({}).success).toBe(true);
    });
  });

  describe('himalayasResponseSchema', () => {
    it('accepts the envelope with jobs array', () => {
      const result = himalayasResponseSchema.safeParse({
        jobs: [
          {
            guid: 'https://himalayas.app/jobs/x',
            title: 'VA',
            excerpt: '<p>body</p>',
            companyName: 'Co',
            applicationLink: 'https://himalayas.app/jobs/x',
            locationRestrictions: ['United States'],
            pubDate: 1787466376,
          },
        ],
      });
      expect(result.success).toBe(true);
    });

    it('rejects payloads without jobs array', () => {
      expect(himalayasResponseSchema.safeParse([{ title: 'bare' }]).success).toBe(false);
    });
  });

  describe('museResponseSchema', () => {
    it('transforms locations/categories/levels into string arrays', () => {
      const result = museResponseSchema.safeParse({
        results: [
          {
            id: 99,
            name: 'Backend Dev',
            publication_date: '2026-01-14T00:00:00Z',
            locations: [{ name: 'Remote' }],
            categories: [{ name: 'Engineering' }],
            levels: [{ name: 'Senior' }],
            refs: { landing_page: 'https://www.themuse.com/jobs/x' },
          },
        ],
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.results[0]!.locations).toEqual(['Remote']);
        expect(result.data.results[0]!.categories).toEqual(['Engineering']);
      }
    });
  });

  describe('workingNomadsResponseSchema', () => {
    it('accepts a bare array and stringifies ids', () => {
      const result = workingNomadsResponseSchema.safeParse([
        { id: 1804593, title: 'QA Rater', url: 'https://www.workingnomads.com/job/go/1/' },
      ]);
      expect(result.success).toBe(true);
      if (result.success) expect(result.data[0]!.id).toBe('1804593');
    });
  });

  describe('srResponseSchema', () => {
    it('accepts SmartRecruiters envelope with location object', () => {
      const result = srResponseSchema.safeParse({
        totalFound: 1007,
        content: [
          {
            id: '7430198',
            name: 'Backend Engineer',
            releasedDate: '2026-01-13',
            location: { city: 'Berlin', country: 'DE', remote: true },
            ref: 'https://api.smartrecruiters.com/v1/companies/deliveryhero/postings/7430198',
          },
        ],
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.content[0]!.location?.remote).toBe(true);
      }
    });
  });

  describe('workableAccountSchema', () => {
    it('accepts Workable widget payload with defaults for missing jobs', () => {
      const ok = workableAccountSchema.safeParse({ name: 'PandaDoc', jobs: [{ title: 'Dev', shortlink: 'https://apply.workable.com/x/j/1/' }] });
      expect(ok.success).toBe(true);
      const empty = workableAccountSchema.safeParse({});
      expect(empty.success).toBe(true);
      if (empty.success) expect(empty.data.jobs).toEqual([]);
    });
  });
});
