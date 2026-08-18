import type { Clock } from '@job-radar/contracts';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
  hrtimeMs(): number {
    const [s, ns] = process.hrtime();
    return s * 1000 + ns / 1e6;
  }
}

export class FakeClock implements Clock {
  private _now: Date;
  private _hrBase: number;

  constructor(now: Date = new Date('2026-08-11T09:00:00Z')) {
    this._now = now;
    this._hrBase = 0;
  }

  now(): Date {
    return this._now;
  }

  hrtimeMs(): number {
    return this._hrBase;
  }

  advance(ms: number): void {
    this._now = new Date(this._now.getTime() + ms);
    this._hrBase += ms;
  }

  setNow(date: Date): void {
    this._now = date;
  }
}
