// Ported from Go #41; Rust supplies its own rendered assets and navigation facade.
// Playwright CLI: open the loopback fixture, then run-code --filename THIS_FILE.
// Native WebSocket is never replaced. Only external requests are blocked.
async (page) => {
  const base = new URL(page.url());
  const charts = base.searchParams.get('charts') === '1';
  const chartCycles = [];
  const external = [], failures = [], sockets = [], offlineResponses = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('websocket', socket => {
    sockets.push(socket.url());
    const address = new URL(socket.url());
    if (address.hostname !== base.hostname || address.port !== base.port) external.push(socket.url());
  });
  page.on('response', response => {
    if (response.status() < 400) return;
    if (new URL(response.url()).pathname === '/ws') offlineResponses.push(response.status());
    else failures.push(`${response.status()} ${response.url()}`);
  });
  await page.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== base.origin) {
      external.push(route.request().url());
      await route.abort();
    } else await route.continue();
  });
  await page.addInitScript(() => {
    window.__wsTrace = [];
    let batch = 0;
    for (const name of ['wsConnecting','wsOpen','wsError','wsClose','wsBeforeMessage','wsAfterMessage','wsBeforeSend','wsAfterSend','oobBeforeSwap','oobAfterSwap','oobErrorNoTarget']) {
      document.addEventListener('htmx:' + name, event => {
        if (name === 'wsBeforeMessage') batch++;
        window.__wsTrace.push({name, batch, target: event.detail?.target?.id || event.target.id});
      });
    }
  });
  const resetToken = await page.locator('meta[name="ui-fixture-control"]').getAttribute('content');
  const reset = await page.request.post(new URL('/control?mode=reset', base).href, {headers: {'X-UI-Fixture': resetToken}});
  if (!reset.ok()) throw new Error('Fixture could not reset while offline');
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__wsTrace.some(event => event.name === 'wsError'));
  const state = async () => (await page.request.get(new URL('/state', base).href)).json();
  const offline = await state();
  if (offline.online || offline.opens !== 0 || offline.attempts < 1) throw new Error('Socket did not start genuinely offline');
  const controlToken = await page.locator('meta[name="ui-fixture-control"]').getAttribute('content');
  const control = async mode => {
    const response = await page.request.post(new URL('/control?mode=' + mode, base).href, {headers: {'X-UI-Fixture': controlToken}});
    if (!response.ok()) throw new Error(`Fixture control failed: ${response.status()}`);
  };
  const targets = ['events-head','events-body','panel-1','panel-2','panel-3','panel-4','panel-5'];
  const waitForCycle = async minimum => {
    await page.waitForFunction(({targets, minimum}) => {
      const values = targets.map(id => Number(document.getElementById(id)?.dataset.sequence));
      return values[0] >= minimum && values.every(value => value === values[0]);
    }, {targets, minimum});
    const table = await page.locator('#events').evaluate(table => ({
      heads: table.tHead ? 1 : 0, bodies: table.tBodies.length,
      rows: table.tBodies[0]?.rows.length, columns: table.tHead?.rows[0]?.cells.length,
      sequence: Number(table.tHead?.dataset.sequence),
      headParent: table.tHead?.parentElement.id, bodyParent: table.tBodies[0]?.parentElement.id,
      zero: table.tBodies[0]?.rows[1]?.cells[1]?.textContent
    }));
    if (table.heads !== 1 || table.bodies !== 1 || table.rows !== 2 || table.columns !== 2 || table.headParent !== 'events' || table.bodyParent !== 'events' || table.zero !== '0') throw new Error('Native table context lost: ' + JSON.stringify(table));
    if (charts) {
      if (await page.locator('#socket-root #socket-chart').count()) throw new Error('Chart target must exercise document-wide OOB discovery');
      await page.waitForFunction(sequence => window.echarts?.getInstanceByDom(document.getElementById('socket-chart'))?.getOption().series[0].data[0] === sequence, table.sequence);
      chartCycles.push(table.sequence);
    }
    return table;
  };
  await control('online');
  const first = await waitForCycle(1);
  await page.locator('#socket-send button').click();
  const sent = await waitForCycle(first.sequence + 1);
  const beforeDisconnect = await state();
  const errorCount = await page.evaluate(() => window.__wsTrace.filter(event => event.name === 'wsError').length);
  await control('offline');
  await page.waitForFunction(count => window.__wsTrace.filter(event => event.name === 'wsError').length > count, errorCount);
  await control('online');
  const reconnected = await waitForCycle(sent.sequence + 1);
  const connected = await state();
  if (connected.opens !== 2 || connected.received !== 1 || connected.sent !== 3 || connected.attempts <= beforeDisconnect.attempts) throw new Error('Real reconnect/send proof failed: ' + JSON.stringify(connected));
  const assets = await page.locator('head script[src]').evaluateAll(nodes => nodes.map(node => new URL(node.src).pathname));
  const expectedAssets = ['/assets/ui/ui-core-ws.js','/assets/ui/ui-runtime.js','/assets/ui/ui-feedback.js'];
  if (charts) expectedAssets.push('/assets/ui/echarts.min.js','/assets/ui/echarts-format.js','/assets/ui/ui-htmx-charts.js');
  expectedAssets.push('/lexical.js');
  if (JSON.stringify(assets) !== JSON.stringify(expectedAssets)) throw new Error('Wrong optional asset selection: ' + JSON.stringify(assets));
  if (charts) await page.evaluate(() => { window.__savedSocketChart = window.echarts.getInstanceByDom(document.getElementById('socket-chart')); });
  // Use an HTMX navigation swap so extension and chart cleanup run.
  await page.evaluate(() => window.RustHTMXUI.navigate('/empty', {target: '#socket-view'}));
  let cleaned;
  for (let attempt = 0; attempt < 100; attempt++) {
    cleaned = await state();
    if (cleaned.active === 0 && cleaned.closes === 2) break;
    await page.waitForTimeout(50);
  }
  if (cleaned.active !== 0 || cleaned.closes !== 2) throw new Error('Socket cleanup did not close the real connection: ' + JSON.stringify(cleaned));
  await page.waitForTimeout(1500);
  const afterCleanup = await state();
  if (afterCleanup.attempts !== cleaned.attempts || afterCleanup.opens !== 2 || afterCleanup.closes !== 2) throw new Error('Socket cleanup reconnected or leaked');
  const chartDisposed = charts ? await page.evaluate(() => window.__savedSocketChart.isDisposed()) : null;
  if (charts && !chartDisposed) throw new Error('Removed socket chart was not disposed');
  const trace = await page.evaluate(() => window.__wsTrace);
  if (trace.some(event => event.name === 'oobErrorNoTarget')) throw new Error('Missing OOB target');
  for (const batch of [1,2,3]) {
    const events = trace.filter(event => event.batch === batch);
    const before = events.findIndex(event => event.name === 'wsBeforeMessage');
    const after = events.findIndex(event => event.name === 'wsAfterMessage');
    if (before < 0 || after <= before) throw new Error('Missing socket message lifecycle');
    for (const target of targets) {
      const swapBefore = events.findIndex(event => event.name === 'oobBeforeSwap' && event.target === target);
      const swapAfter = events.findIndex(event => event.name === 'oobAfterSwap' && event.target === target);
      if (swapBefore <= before || swapAfter <= swapBefore || swapAfter >= after) throw new Error(`Incorrect OOB lifecycle: ${batch}/${target}`);
    }
  }
  if (!trace.some(event => event.name === 'wsBeforeSend') || !trace.some(event => event.name === 'wsAfterSend') || trace.filter(event => event.name === 'wsOpen').length !== 2) throw new Error('Missing send/open events');
  const globals = await page.evaluate(() => ({htmx: typeof window.htmx, alpine: typeof window.Alpine, facade: Object.isFrozen(window.RustHTMXUI), lexical: window.__lexicalProof, lexicalBindings: window.__lexicalBindingCount}));
  if (globals.htmx !== 'undefined' || globals.alpine !== 'undefined' || !globals.facade || !globals.lexical || globals.lexicalBindings !== 58) throw new Error('Private framework boundary regressed');
  await page.goto(new URL('/default', base).href, {waitUntil: 'networkidle'});
  const defaultAssets = await page.locator('head script[src]').evaluateAll(nodes => nodes.map(node => new URL(node.src).pathname));
  if (JSON.stringify(defaultAssets) !== JSON.stringify(['/assets/ui/ui-core.js','/assets/ui/ui-runtime.js','/assets/ui/ui-feedback.js','/lexical.js'])) throw new Error('Default asset loading regressed');
  const appearance = page.getByRole('button', {name: /Switch to .* mode/});
  await appearance.waitFor({state: 'visible'});
  await page.waitForFunction(() => !document.querySelector('[data-ui-mode-toggle]').disabled);
  await appearance.click();
  if (!['light','dark'].includes(await page.locator('[data-ui-app]').getAttribute('data-ui-mode'))) throw new Error('Default Alpine/theme startup regressed');
  await page.evaluate(() => window.RustHTMXUI.navigate('/empty', {target:'#default-view'}));
  await page.getByText('Socket subtree removed', {exact:true}).waitFor();
  if (external.length || failures.length) throw new Error(JSON.stringify({external, failures}));
  return {offline, first, sent, reconnected, afterCleanup, assets, defaultAssets, globals, sockets, trace, chartCycles, chartDisposed, offlineResponses, external, failures};
}
