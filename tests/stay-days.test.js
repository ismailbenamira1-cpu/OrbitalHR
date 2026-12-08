import test from 'node:test';
import assert from 'node:assert/strict';
import { countStayDays, utcStayDate } from '../src/data/stayDays.js';

test('ongoing stays count elapsed UTC dates and retain manual or legacy totals', () => {
  assert.equal(utcStayDate(Date.parse('2026-12-08T23:30:00-05:00')), '2026-12-09');
  assert.equal(countStayDays(45, '2026-12-08', '2026-12-08'), 45);
  assert.equal(countStayDays(45, '2026-12-08', '2026-12-09'), 46);
  assert.equal(countStayDays(45, '2026-12-31', '2027-01-02'), 47);
  assert.equal(countStayDays(45, null, '2027-01-02'), 45);
  assert.equal(countStayDays(45, undefined, '2027-01-02'), 45);
  assert.equal(countStayDays(45, '2027-01-03', '2027-01-02'), 45);
  assert.equal(countStayDays(45, 'invalid', '2027-01-02'), 45);
  assert.equal(countStayDays(364, '2026-12-08', '2027-01-02'), 365);
  assert.equal(countStayDays(366, '2026-12-08', '2027-01-02'), 366);
});
