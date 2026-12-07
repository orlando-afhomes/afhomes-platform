# Browser timing snippet (performance runs)

This is a pilot reference. Use it only on a signed-in test tab in an approved environment. It reports route templates, stage durations and a database call count only: no ids, bodies, cookies or personal data.

```js
performance.setResourceTimingBufferSize(2000);
window.__perf = { collect(since) { return performance.getEntriesByType('resource')
  .filter((e) => e.startTime >= since - 5 && !e.name.includes('/_next/static'))
  .map((e) => { const path = new URL(e.name).pathname.replace('/api/v1', '').replace(/[0-9a-f]{32}|[0-9a-f-]{36}|AA[IO][\w-]*/gi, 'ID');
    const st = {}; for (const s of e.serverTiming) st[s.name] = Math.round(s.duration);
    return [path, Math.round(e.startTime - since), Math.round(e.duration), Math.round(e.responseEnd - since), st]; }); } };
const t0 = performance.now();   // call at the click, then: JSON.stringify(window.__perf.collect(t0))
```

`Server-Timing` stages on every protected API answer: `session` (Firebase cookie check), `auth` (account and role reads), `idem` (duplicate-request guard), `app` (the work), `fbuser` (Firebase login creation), `db` (time with a database call running, `calls=N`), `total`.

Record per run: workflow, first-after-idle yes/no, click-to-usable ms, API ms, request count, bytes, status, error. Report median and p95 with the sample count, and keep errors out of the timings.
