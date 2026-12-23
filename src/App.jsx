import { useEffect, useMemo, useRef, useState } from 'react';
import { getMarkets, getTicks } from './deriv.js';
import { countDigits, findRuns, findPeriods } from './analysis.js';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const FALLBACK = [10, 25, 50, 75, 100].flatMap(v =>
  [['R_' + v, 'Volatility ' + v], ['1HZ' + v + 'V', `Volatility ${v} (1s)`]]);
const when = t => new Date(t * 1000).toLocaleString();
const dur = s => `${Math.floor(s / 86400)}d ${Math.floor(s % 86400 / 3600)}h ${Math.floor(s % 3600 / 60)}m ${s % 60}s`;

export default function App() {
  const [markets, setMarkets] = useState(FALLBACK);
  const [symbol, setSymbol] = useState('R_100');
  const [period, setPeriod] = useState(86400);
  const [data, setData] = useState({ times: [], digits: [] });
  const [status, setStatus] = useState('Pick a market and period, then press Get history.');
  const [loading, setLoading] = useState(false);
  const [num, setNum] = useState(5);
  const [want, setWant] = useState(DIGITS);
  const [rule, setRule] = useState({ lo: 7, hi: 13, size: 1000 });
  const [periods, setPeriods] = useState(null);
  const [message, setMessage] = useState('');
  const stop = useRef(false);

  useEffect(() => {
    getMarkets().then(list => list.length && setMarkets(list)).catch(() => {});
  }, []);

  const counts = useMemo(() => countDigits(data.digits), [data]);
  const groups = useMemo(() => [
    [`${num} or higher`, findRuns(data.digits, d => d >= num)],
    [`Under ${num}`, findRuns(data.digits, d => d < num)],
  ], [data, num]);
  const total = data.digits.length;
  const max = Math.max(...counts, 1);

  async function load() {
    stop.current = false;
    setLoading(true);
    setPeriods(null);
    const result = await getTicks(symbol, period, () => stop.current,
      n => setStatus(`Loading: ${n.toLocaleString()} ticks so far`));
    setData(result);
    const t = result.times;
    setStatus((t.length
      ? `${t.length.toLocaleString()} ticks from ${when(t[0])} to ${when(t[t.length - 1])}. `
      : 'No ticks loaded. ') + (stop.current ? 'Stopped early. ' : '') + result.note);
    setLoading(false);
  }

  function check() {
    const lo = Number(rule.lo), hi = Number(rule.hi), size = Math.floor(rule.size);
    setPeriods(null);
    if (!want.length || lo > hi || size < 10) return setMessage('Tick a digit, keep From below To, and use 10 or more ticks.');
    if (total < size) return setMessage(`Load at least ${size} ticks first.`);
    setMessage('');
    setPeriods(findPeriods(data, want, lo, hi, size));
  }

  const field = (key, label) => (
    <label>{label} <input type="number" value={rule[key]}
      onChange={e => { setRule({ ...rule, [key]: e.target.value }); setPeriods(null); }} /></label>
  );

  return (
    <main>
      <h1>Deriv digit analyser</h1>
      <section>
        <label>Market <select value={symbol} disabled={loading} onChange={e => setSymbol(e.target.value)}>
          {markets.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></label>
        <label>Period <select value={period} disabled={loading} onChange={e => setPeriod(Number(e.target.value))}>
          <option value={3600}>Past hour</option>
          <option value={86400}>Past 24 hours</option>
          <option value={604800}>Past 7 days</option>
          <option value={2592000}>Past 30 days</option>
        </select></label>
        <button onClick={load} disabled={loading}>Get history</button>{' '}
        <button onClick={() => (stop.current = true)} disabled={!loading}>Stop</button>
        <div role="status">{status}</div>
      </section>

      <section>
        <h2>How often each last digit was hit</h2>
        <div className="strip">
          {counts.map((n, d) => (
            <div key={d}>
              <div className="bar"><i style={{ height: `${n / max * 100}%` }} /></div>
              <b>{d}</b>
              <small>{n.toLocaleString()}</small>
              <small>{total ? (n / total * 100).toFixed(2) : 0}%</small>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2>Over and under a number</h2>
        <label>Number <select value={num} onChange={e => setNum(Number(e.target.value))}>
          {DIGITS.map(d => <option key={d}>{d}</option>)}
        </select></label>
        {total > 0 && groups.map(([title, g]) => (
          <div key={title}>
            <h3>{title}</h3>
            <p>Hit {g.hits.toLocaleString()} times. Longest run in a row: <span className="hot">{g.runs[0]?.length ?? 0} ticks</span>.</p>
            <div className="scroll"><table><tbody>
              <tr><th>Ticks in a row</th><th>Started</th><th>Ended</th></tr>
              {g.runs.slice(0, 10).map(r => (
                <tr key={r.start}><td>{r.length}</td><td>{when(data.times[r.start])}</td><td>{when(data.times[r.start + r.length - 1])}</td></tr>
              ))}
            </tbody></table></div>
          </div>
        ))}
      </section>

      <section>
        <h2>Strategy condition</h2>
        <p>True when every ticked digit’s share of the last N ticks is inside your range.</p>
        <div>{DIGITS.map(d => (
          <label key={d}><input type="checkbox" checked={want.includes(d)}
            onChange={() => { setWant(want.includes(d) ? want.filter(x => x !== d) : [...want, d]); setPeriods(null); }} /> {d}</label>
        ))}</div>
        {field('lo', 'From %')}{field('hi', 'To %')}{field('size', 'Last N ticks')}
        <button onClick={check} disabled={loading}>Check condition</button>
        <p>{message}</p>
        {periods && <>
          <p>Reached {periods.length} times. Showing up to the latest 500.</p>
          <div className="scroll"><table><tbody>
            <tr><th>Reached at</th><th>Ended at</th><th>Stayed</th><th>Ticks</th></tr>
            {periods.slice(-500).reverse().map(r => (
              <tr key={r.a}><td>{when(data.times[r.a])}</td><td>{r.open ? 'Still true at last tick' : when(data.times[r.b])}</td><td>{dur(r.secs)}</td><td>{r.ticks}</td></tr>
            ))}
          </tbody></table></div>
        </>}
      </section>
    </main>
  );
}
