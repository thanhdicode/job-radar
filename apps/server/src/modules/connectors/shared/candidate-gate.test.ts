import { describe, it, expect } from 'vitest';
import { evaluateCandidate, likelyOpportunityCandidate } from './candidate-gate.js';

describe('CandidateGate', () => {
  it('admits Vietnamese buyer-intent + service', () => {
    const text = 'Cần người làm landing page bán hàng, budget 5tr, ib mình.';
    const result = evaluateCandidate(text);
    expect(result.candidate).toBe(true);
    expect(result.hardNegative).toBe(false);
    expect(result.reason).toBe('positive');
  });

  it('admits English opportunity', () => {
    const text = 'Looking for a freelancer to build a small internal dashboard. DM with quote.';
    const result = evaluateCandidate(text);
    expect(result.candidate).toBe(true);
    expect(result.hardNegative).toBe(false);
  });

  it('rejects job-seeker self-promotion', () => {
    const text = 'Em nhận làm website giá sinh viên, đang tìm thêm job freelance, ai cần ib em.';
    const result = evaluateCandidate(text);
    expect(result.candidate).toBe(false);
    expect(result.hardNegative).toBe(true);
  });

  it('rejects education content', () => {
    const text = 'Khóa học build landing page từ A-Z. Học lập trình web miễn phí.';
    const result = evaluateCandidate(text);
    expect(result.candidate).toBe(false);
    expect(result.hardNegative).toBe(true);
  });

  it('rejects irrelevant chatter', () => {
    const text = 'Website này đẹp, mọi người tham khảo.';
    const result = evaluateCandidate(text);
    expect(result.candidate).toBe(false);
    expect(result.reason).toBe('no_signal');
  });

  it('handles mixed case and accented Vietnamese', () => {
    const text = 'CẦN NGƯỜI LÀM WEBSITE BÁN HÀNG GẤP, INBOX.';
    expect(likelyOpportunityCandidate(text)).toBe(true);
  });

  it('boolean wrapper returns candidate status', () => {
    expect(likelyOpportunityCandidate('cần dev')).toBe(true);
    expect(likelyOpportunityCandidate('random weather today')).toBe(false);
  });
});
