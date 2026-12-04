import test from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, buildComplianceCsv } from '../src/data/reporting.js';

test('CSV neutralizes spreadsheet formulas in user-entered text', () => {
  for (const value of ['=1+1','+1','-1','@SUM(A1)','  =1','\tplain','\rplain','\nplain','\uFEFF=1']) {
    assert.equal(csvCell(value), '"' + "'" + value + '"');
  }
  assert.equal(csvCell(-1), '"-1"');
  assert.equal(csvCell('A "quoted", name'), '"A ""quoted"", name"');
  assert.equal(csvCell(null), '""');
});

test('Empty roster export contains only column headers', () => {
  const csv = buildComplianceCsv([]);
  assert.equal(csv.split('\r\n').length, 1);
  assert.match(csv, /"Employee Name"/);
  assert.match(csv, /"Individual Tax Residency Status"/);
});
