const URL_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
const sleep = ms => new Promise(r => setTimeout(r, ms));

function connect() {
  return new Promise((ok, no) => {
    const ws = new WebSocket(URL_WS);
    ws.onopen = () => ok(ws);
    ws.onerror = () => no(new Error('Could not connect to Deriv'));
  });
}
function ask(ws, msg) {
  return new Promise((ok, no) => {
    if (ws.readyState !== 1) return no(new Error('Connection closed'));
    const timer = setTimeout(() => no(new Error('Deriv did not reply')), 20000);
    ws.onmessage = e => { clearTimeout(timer); ok(JSON.parse(e.data)); };
    ws.onclose = () => { clearTimeout(timer); no(new Error('Connection closed')); };
    ws.send(JSON.stringify(msg));
  });
}

export async function getMarkets() {
  const ws = await connect();
  const r = await ask(ws, { active_symbols: 'brief' });
  ws.close();
  return r.active_symbols
    .filter(s => s.market === 'synthetic_index')
    .map(s => [s.underlying_symbol || s.symbol, s.underlying_symbol_name || s.display_name]);
}

// Pages backwards from now, 5000 ticks at a time
export async function getTicks(symbol, seconds, isStopped, onProgress) {
  const now = Math.floor(Date.now() / 1000), from = now - seconds;
  const pages = [];
  let end = now, total = 0, dec = 2, fails = 0, note = '', ws;
  while (!isStopped() && end >= from) {
    try {
      if (!ws || ws.readyState !== 1) ws = await connect();
      const r = await ask(ws, { ticks_history: symbol, end: String(end), count: 5000, style: 'ticks' });
      if (r.error) throw new Error(r.error.message);
      const { times, prices } = r.history;
      if (r.pip_size !== undefined) dec = r.pip_size < 1 ? Math.round(-Math.log10(r.pip_size)) : r.pip_size;
      if (!times.length || Number(times[0]) > end) { note = 'Deriv has no older data.'; break; }
      const page = [];
      times.forEach((t, i) => {
        if (+t >= from && +t <= end) page.push([+t, +Number(prices[i]).toFixed(dec).slice(-1)]);
      });
      pages.push(page);
      total += page.length;
      end = +times[0] - 1;
      fails = 0;
      onProgress(total);
      await sleep(250);
    } catch (e) {
      if (++fails > 5) { note = 'Stopped early: ' + e.message; break; }
      await sleep(3000 * fails);
    }
  }
  ws?.close();
  const all = pages.reverse().flat();
  return { times: all.map(x => x[0]), digits: all.map(x => x[1]), note };
}
