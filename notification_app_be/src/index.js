const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

const BASE_URL = "http://20.207.122.201/evaluation-service";
const AUTH_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJNYXBDbGFpbXMiOnsiYXVkIjoiaHR0cDovLzIwLjI0NC41Ni4xNDQvZXZhbHVhdGlvbi1zZXJ2aWNlIiwiZW1haWwiOiJzazA5OTlAc3JtaXN0LmVkdS5pbiIsImV4cCI6MTc3NzcwNTA2OSwiaWF0IjoxNzc3NzA0MTY5LCJpc3MiOiJBZmZvcmQgTWVkaWNhbCBUZWNobm9sb2dpZXMgUHJpdmF0ZSBMaW1pdGVkIiwianRpIjoiMGIxNTE2NzgtODg0NC00ZDgyLThlYWMtODliYzMyZjljYTY3IiwibG9jYWxlIjoiZW4tSU4iLCJuYW1lIjoic2hpd2FuayBrdW1hciIsInN1YiI6ImJjYzU2MTIzLTAyMTQtNGQzMS05ZmU0LWI2YjgxY2M4MjRkMiJ9LCJlbWFpbCI6InNrMDk5OUBzcm1pc3QuZWR1LmluIiwibmFtZSI6InNoaXdhbmsga3VtYXIiLCJyb2xsTm8iOiJyYTIzMTEwNTYwMTAxMDkiLCJhY2Nlc3NDb2RlIjoiUWticHhIIiwiY2xpZW50SUQiOiJiY2M1NjEyMy0wMjE0LTRkMzEtOWZlNC1iNmI4MWNjODI0ZDIiLCJjbGllbnRTZWNyZXQiOiJFdWRoZEJVUnFUQ3RFVnd0In0.xeg4ZtBTp0StAL0G8MN7h1hMLP_xsshtbA0w2jycv2o";

const HEADERS = {
  Authorization: `Bearer ${AUTH_TOKEN}`,
  "Content-Type": "application/json",
};

async function Log(stack, level, pkg, message) {
  try {
    await axios.post(
      `${BASE_URL}/logs`,
      { stack, level, package: pkg, message },
      { headers: { Authorization: `Bearer ${AUTH_TOKEN}`, "Content-Type": "application/json" }, timeout: 5000 }
    );
  } catch {
    process.stderr.write(`[logger] ${stack}|${level}|${pkg}|${message}\n`);
  }
}
const logger = {
  info:  (pkg, msg) => Log("backend", "info",  pkg, msg),
  error: (pkg, msg) => Log("backend", "error", pkg, msg),
  warn:  (pkg, msg) => Log("backend", "warn",  pkg, msg),
  debug: (pkg, msg) => Log("backend", "debug", pkg, msg),
};

const TYPE_WEIGHT = { Placement: 3, Result: 2, Event: 1 };

function priorityScore(notification, oldestTs) {
  const typeWeight = TYPE_WEIGHT[notification.Type] || 1;
  const recencySeconds = (new Date(notification.Timestamp) - oldestTs) / 1000;
  return typeWeight * 100000 + recencySeconds;
}

class MaxHeap {
  constructor(scoreFn) {
    this.heap = [];
    this.scoreFn = scoreFn;
  }
  _p(i)       { return Math.floor((i - 1) / 2); }
  _l(i)       { return 2 * i + 1; }
  _r(i)       { return 2 * i + 2; }
  _swap(a, b) { [this.heap[a], this.heap[b]] = [this.heap[b], this.heap[a]]; }
  _s(i)       { return this.scoreFn(this.heap[i]); }

  insert(item) {
    this.heap.push(item);
    let i = this.heap.length - 1;
    while (i > 0 && this._s(i) > this._s(this._p(i))) {
      this._swap(i, this._p(i)); i = this._p(i);
    }
  }

  extractMax() {
    if (!this.heap.length) return null;
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length) {
      this.heap[0] = last;
      let i = 0;
      while (true) {
        let best = i;
        if (this._l(i) < this.heap.length && this._s(this._l(i)) > this._s(best)) best = this._l(i);
        if (this._r(i) < this.heap.length && this._s(this._r(i)) > this._s(best)) best = this._r(i);
        if (best !== i) { this._swap(i, best); i = best; } else break;
      }
    }
    return top;
  }

  topN(n) {
    const clone = new MaxHeap(this.scoreFn);
    clone.heap = [...this.heap];
    const result = [];
    for (let i = 0; i < n && clone.heap.length; i++) result.push(clone.extractMax());
    return result;
  }
}

app.get("/api/notifications", async (req, res) => {
  await logger.info("handler", "GET /api/notifications received");
  try {
    const response = await axios.get(`${BASE_URL}/notifications`, { headers: HEADERS });
    const notifications = response.data.notifications;
    await logger.info("service", `Fetched ${notifications.length} notifications`);
    res.json({ success: true, count: notifications.length, notifications });
  } catch (err) {
    await logger.error("handler", `Failed: ${err.message}`);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/notifications/priority", async (req, res) => {
  const n = parseInt(req.query.n) || 10;
  await logger.info("handler", `GET /api/notifications/priority?n=${n} received`);
  try {
    const response = await axios.get(`${BASE_URL}/notifications`, { headers: HEADERS });
    const notifications = response.data.notifications;
    await logger.info("service", `Fetched ${notifications.length} notifications, building heap`);

    const oldestTs = new Date(Math.min(...notifications.map(n => new Date(n.Timestamp))));
    const heap = new MaxHeap((item) => priorityScore(item, oldestTs));
    for (const notif of notifications) heap.insert(notif);

    const topN = heap.topN(n);
    await logger.info("handler", `Returning top ${topN.length} priority notifications`);

    res.json({
      success: true,
      requested: n,
      returned: topN.length,
      totalAvailable: notifications.length,
      algorithm: "MaxHeap — priority = Type weight (Placement>Result>Event) + recency",
      priorityInbox: topN,
    });
  } catch (err) {
    await logger.error("handler", `Priority inbox failed: ${err.message}`);
    res.status(500).json({ success: false, error: err.message });
  }
});

const PORT = 3002;
app.listen(PORT, () => {
  console.log(`Notification Backend running at http://localhost:${PORT}`);
  console.log(`  GET http://localhost:${PORT}/api/notifications`);
  console.log(`  GET http://localhost:${PORT}/api/notifications/priority?n=10`);
});