const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

const BASE_URL = "http://20.207.122.201/evaluation-service";
const AUTH_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJNYXBDbGFpbXMiOnsiYXVkIjoiaHR0cDovLzIwLjI0NC41Ni4xNDQvZXZhbHVhdGlvbi1zZXJ2aWNlIiwiZW1haWwiOiJzazA5OTlAc3JtaXN0LmVkdS5pbiIsImV4cCI6MTc3NzcwNTk1NCwiaWF0IjoxNzc3NzA1MDU0LCJpc3MiOiJBZmZvcmQgTWVkaWNhbCBUZWNobm9sb2dpZXMgUHJpdmF0ZSBMaW1pdGVkIiwianRpIjoiZGNmZDI1OWUtY2QwZi00MGFhLWJlMDgtZTYzZDUzNWZlMTVjIiwibG9jYWxlIjoiZW4tSU4iLCJuYW1lIjoic2hpd2FuayBrdW1hciIsInN1YiI6ImJjYzU2MTIzLTAyMTQtNGQzMS05ZmU0LWI2YjgxY2M4MjRkMiJ9LCJlbWFpbCI6InNrMDk5OUBzcm1pc3QuZWR1LmluIiwibmFtZSI6InNoaXdhbmsga3VtYXIiLCJyb2xsTm8iOiJyYTIzMTEwNTYwMTAxMDkiLCJhY2Nlc3NDb2RlIjoiUWticHhIIiwiY2xpZW50SUQiOiJiY2M1NjEyMy0wMjE0LTRkMzEtOWZlNC1iNmI4MWNjODI0ZDIiLCJjbGllbnRTZWNyZXQiOiJFdWRoZEJVUnFUQ3RFVnd0In0.6-6HAz7oq-DPPgEaK8g_KhXLDqXvZhWoR937QndKx4o";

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

function knapsack(tasks, capacity) {
  const n = tasks.length;
  const dp = new Array(capacity + 1).fill(0);
  for (let i = 0; i < n; i++) {
    const w = tasks[i].Duration;
    const v = tasks[i].Impact;
    for (let c = capacity; c >= w; c--) {
      dp[c] = Math.max(dp[c], dp[c - w] + v);
    }
  }
  let rem = capacity;
  const selected = [];
  for (let i = n - 1; i >= 0; i--) {
    const w = tasks[i].Duration;
    const v = tasks[i].Impact;
    if (rem >= w && dp[rem] === dp[rem - w] + v) {
      selected.push(tasks[i]);
      rem -= w;
    }
  }
  return { maxImpact: dp[capacity], selectedTasks: selected };
}

app.get("/api/depots", async (req, res) => {
  await logger.info("handler", "GET /api/depots received");
  try {
    const depotsRes = await axios.get(`${BASE_URL}/depots`, { headers: HEADERS });
    const depots = depotsRes.data.depots;
    await logger.info("service", "Fetching vehicles for knapsack");
    const vehiclesRes = await axios.get(`${BASE_URL}/vehicles`, { headers: HEADERS });
    const vehicles = vehiclesRes.data.vehicles;
    await logger.info("service", `${depots.length} depots, ${vehicles.length} tasks fetched`);

    const result = depots.map((depot) => {
      const { maxImpact, selectedTasks } = knapsack(vehicles, depot.MechanicHours);
      return {
        depotID: depot.ID,
        mechanicHoursAvailable: depot.MechanicHours,
        maxImpactAchievable: maxImpact,
        selectedTaskCount: selectedTasks.length,
        selectedTasks,
      };
    });

    await logger.info("handler", "Depot schedule computed successfully");
    res.json({ success: true, depots: result });
  } catch (err) {
    await logger.error("handler", `Failed: ${err.message}`);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/vehicles", async (req, res) => {
  await logger.info("handler", "GET /api/vehicles received");
  try {
    const response = await axios.get(`${BASE_URL}/vehicles`, { headers: HEADERS });
    const vehicles = response.data.vehicles;
    await logger.info("service", `Fetched ${vehicles.length} vehicle tasks`);
    res.json({ success: true, vehicles });
  } catch (err) {
    await logger.error("handler", `Failed to fetch vehicles: ${err.message}`);
    res.status(500).json({ success: false, error: err.message });
  }
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`Vehicle Scheduler running at http://localhost:${PORT}`);
  console.log(`  GET http://localhost:${PORT}/api/depots`);
  console.log(`  GET http://localhost:${PORT}/api/vehicles`);
});