import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const browser = await chromium.launch({headless:true});
try {
  const page = await browser.newPage({acceptDownloads:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
  // Gate 6: Verify mandatory warnings and non-clearance marketing actually render.
  await page.getByText('Screen cross-border mobility risks before making HR decisions.').waitFor();
  await page.getByText('Screening only — not legal advice',{exact:false}).waitFor();
  await page.getByText('7 Modeled Destinations · Rules Require Verification').waitFor();
  assert.equal(await page.getByText('Verified 2026 Global Tax & Visa Rules',{exact:false}).count(),0);
  await page.getByRole('button',{name:/^Add Employee \(\d+\/50\)$/}).waitFor();
  await page.getByText('Screening assumptions matrix:',{exact:false}).click();
  await page.getByRole('button',{name:'Home: Canada',exact:true}).click();
  await page.getByText('Rolling travel history required',{exact:true}).waitFor();
  await page.getByRole('button',{name:/^Add Employee \(\d+\/50\)$/}).click();
  await page.getByText('Pre-launch evaluation: use fictional employee records only.',{exact:false}).waitFor();
  const form=page.locator('form').filter({has:page.getByPlaceholder('Employee full name')});
  await form.getByPlaceholder('Employee full name').fill('Regression Thailand');
  await form.locator('select').filter({has:page.locator('option[value="Thailand"]')}).selectOption('Thailand');
  await form.getByPlaceholder('Days abroad').fill('30');
  await form.getByLabel('Actual initial authorised stay',{exact:false}).fill('30');
  await form.getByLabel('Extension decision').selectOption('Pending');
  await form.getByRole('button',{name:'Save to Roster'}).click();
  const row=page.getByRole('row').filter({hasText:'Regression Thailand'});
  await row.waitFor();
  await row.getByTitle('Edit').click();
  await form.getByLabel('Extension decision').selectOption('Approved');
  await form.getByLabel('Approved total stay',{exact:false}).fill('60');
  await form.getByRole('button',{name:'Save Changes'}).click();
  await row.waitFor();
  const downloadPromise=page.waitForEvent('download');
  await page.getByRole('button',{name:'Export CSV'}).click();
  const download=await downloadPromise;
  const csv=await readFile(await download.path(),'utf8');
  assert.match(csv,/"Regression Thailand"/);
  assert.match(csv,/"30","60","Approved","60"/);
  assert.match(csv,/"Employer PE Status"/);
  assert.match(csv,/"Individual Tax Residency Status"/);
  // Guest access to AI must route to sign-in, never invoke an anonymous AI request.
  await page.getByRole('button',{name:'Company Login'}).click();
  await page.getByText('Sign In to Save Your Roster').waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Roster screening'}).click();
  await page.getByText('Sign In to Save Your Roster').waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  // UX regression: search, keyboard selection and responsive viewport containment.
  const search=page.getByRole('searchbox',{name:'Search roster'});
  await search.fill('Regression Thailand');
  assert.equal(await page.getByRole('region',{name:'Employee risk register'}).getByRole('row').count(),2);
  await row.getByRole('button',{name:'Regression Thailand',exact:true}).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:'Regression Thailand',exact:true}).waitFor();
  await search.fill('no-such-employee-ux-test');
  await page.getByText('No employees match this view.',{exact:false}).waitFor();
  await search.fill('');
  for(const width of [1440,768,390,320]){
    await page.setViewportSize({width,height:850});
    await page.getByRole('heading',{name:'Compliance overview',exact:true}).waitFor();
    const dimensions=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,body:document.documentElement.scrollWidth}));
    assert.ok(dimensions.body<=dimensions.viewport+1, 'Unexpected page overflow at '+width+': '+JSON.stringify(dimensions));
    await page.getByRole('button',{name:'Company Login'}).click();
    await page.getByRole('dialog',{name:'Sign in to save your roster'}).waitFor();
    await page.getByRole('button',{name:'Close',exact:true}).click();
  }
  console.log('UX smoke passed: search, keyboard selection, empty state and 1440/768/390/320px viewport containment');
  assert.deepEqual(errors,[]);
  console.log('Browser smoke passed: matrix, add/edit, extension, CSV, guest login gate, no uncaught errors');
} finally { await browser.close(); }
