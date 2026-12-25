/* Days as the owner's clock shows them. In India, from midnight to half past five the day of `toISOString()` is
   still the day before, so the whole file runs on that clock. */
process.env.TZ = 'Asia/Kolkata';

import { describe, expect, it } from 'vitest';
import { day } from '../src/main/old/types';
import { dayIn } from '../src/shared/text/dayIn';
import { dayLabel, dayOf, groupOf, isDay, nextWeekday, plusDays } from '../src/shared/text/days';

/** A moment on the clock of India. */
const ist = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+05:30`);
const EARLY = ['00:05', '00:30', '05:29'];
const found = (typed: string, now = ist('2026-12-25')) => dayIn(typed, now);

describe('the day in India, early in the morning', () => {
  it('is the day of this clock, not the day before', () => {
    for (const day of ['2026-12-31', '2028-02-29', '2027-01-01'])
      for (const time of EARLY) expect(dayOf(ist(day, time))).toBe(day);
    // What the wrong way would give, so that this test would see it.
    expect(new Date(ist('2026-12-31', '00:05')).toISOString().slice(0, 10)).toBe('2026-12-30');
  });
  it('puts a task in the right group at five past midnight', () => {
    const today = dayOf(ist('2027-01-01', '00:05'));
    expect(groupOf('2026-12-31', today)).toBe('late');
    expect(groupOf('2027-01-01', today)).toBe('today');
    expect(groupOf('2027-01-02', today)).toBe('coming');
    expect(groupOf(null, today)).toBe('none');
  });
  it('reads a typed day from that day, on 31 December and on 29 February too', () => {
    for (const time of EARLY) {
      const eve = ist('2026-12-31', time);
      expect(found('Revise polity today', eve)).toEqual({ text: 'Revise polity', dueOn: '2026-12-31' });
      expect(found('Revise polity tomorrow', eve)?.dueOn).toBe('2027-01-01');
      expect(found('Revise polity day after tomorrow', eve)?.dueOn).toBe('2027-01-02');
      expect(found('Revise polity 31 dec', eve)?.dueOn).toBe('2026-12-31');
      expect(found('Revise polity by 30/12', eve)?.dueOn).toBe('2027-12-30');
      const leap = ist('2028-02-29', time);
      expect(found('Practice set today', leap)?.dueOn).toBe('2028-02-29');
      expect(found('Practice set tomorrow', leap)?.dueOn).toBe('2028-03-01');
      expect(found('Practice set 29 feb', leap)?.dueOn).toBe('2028-02-29');
    }
  });
});

describe('a day typed with the task', () => {
  // 25 December 2026 is a Friday.
  it.each([
    ['Essay today', 'Essay', '2026-12-25'],
    ['Essay Tomorrow', 'Essay', '2026-12-26'],
    ['Essay day  after tomorrow', 'Essay', '2026-12-27'],
    ['Essay mon', 'Essay', '2026-12-28'],
    ['Essay Monday', 'Essay', '2026-12-28'],
    ['Essay tue', 'Essay', '2026-12-29'],
    ['Essay thursday', 'Essay', '2026-12-31'],
    ['Essay fri', 'Essay', '2027-01-01'],
    ['Essay saturday', 'Essay', '2026-12-26'],
    ['Essay on sun', 'Essay', '2026-12-27'],
    ['Essay by sat', 'Essay', '2026-12-26'],
    ['Essay on wed', 'Essay', '2026-12-30'],
    ['Essay 25 dec', 'Essay', '2026-12-25'],
    ['Essay 24 December', 'Essay', '2027-12-24'],
    ['Essay 3 jan', 'Essay', '2027-01-03'],
    ['Essay on 25/12', 'Essay', '2026-12-25'],
    ['Essay by 1/1', 'Essay', '2027-01-01'],
    ['Revise GS 2/3 by 3/4', 'Revise GS 2/3', '2027-04-03'],
    ['Revise chapter 3/4 tomorrow', 'Revise chapter 3/4', '2026-12-26'],
    ['Essay 25.12.2027', 'Essay', '2027-12-25'],
    ['Essay 25/12/2027', 'Essay', '2027-12-25'],
    ['Essay on 26 dec', 'Essay', '2026-12-26'],
    ['Essay by tomorrow', 'Essay', '2026-12-26'],
    ['Essay by 29 feb  ', 'Essay', '2028-02-29'],
    ['अध्याय 12 दोहराएँ tomorrow', 'अध्याय 12 दोहराएँ', '2026-12-26'],
    ['राज्य सभा on monday', 'राज्य सभा', '2026-12-28'],
  ])('%s', (typed, text, dueOn) => expect(found(typed)).toEqual({ text, dueOn }));

  it('on a Sunday, "sunday" is the one that comes, never today', () => {
    const sunday = ist('2026-12-27', '00:30');
    expect(found('Essay sunday', sunday)?.dueOn).toBe('2027-01-03');
    expect(found('Essay monday', sunday)?.dueOn).toBe('2026-12-28');
  });
  it.each([
    'Read chapter 12',
    'Money bill 110',
    'अध्याय 12',
    'अनुच्छेद 370',
    'कल पढ़ें',
    'Study the sun',
    'Where the court sat',
    'Notes on the salt march',
    'Article 21.1',
    'Solve question 24/25',
    'Revise chapter 3/4',
    'GS 2/3',
    'Unit 5/6',
    'Paper 1/2',
    'अध्याय 3/4',
    'Essay 25/12',
    'Mock test by unit 5/6',
    'Read 29.2.2027',
    'Read 31 apr',
    'The monsoon',
    'Yesterday',
    'tomorrow',
    'on Monday',
    'Read today’s paper',
    'Holiday',
    '',
  ])('stays as typed: %s', (typed) => expect(found(typed)).toBeNull());
});

describe('days', () => {
  it('adds days over months and years, and knows which days there are', () => {
    expect(plusDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(plusDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(nextWeekday('2026-12-28', 1)).toBe('2027-01-04');
    expect([isDay('2028-02-29'), isDay('2027-02-29'), isDay('2027-13-01'), isDay('today'), isDay(5)]).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });
  it('names them shortly', () => {
    const today = '2026-12-31';
    expect([today, '2027-01-01', '2026-12-30', '2026-12-24', '2027-02-05'].map((d) => dayLabel(d, today))).toEqual([
      'Today',
      'Tomorrow',
      'Yesterday',
      '24 Dec',
      '5 Feb 2027',
    ]);
  });
});

describe('the day of a task from the old Aven', () => {
  it('is kept as written, and a moment is read on this clock', () => {
    expect(day('2026-12-31')).toBe('2026-12-31');
    // Half past midnight here: the old app's own kind of moment, which in London is the day before.
    expect(day('2026-12-30T19:00:00.000Z')).toBe('2026-12-31');
    expect(day(ist('2028-02-29', '00:05'))).toBe('2028-02-29');
    expect([day(''), day(null), day(0)]).toEqual([null, null, null]);
  });
});
