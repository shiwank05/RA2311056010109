const axios = require("axios");

const BASE_URL = "http://20.207.122.201/evaluation-service";
const AUTH_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJNYXBDbGFpbXMiOnsiYXVkIjoiaHR0cDovLzIwLjI0NC41Ni4xNDQvZXZhbHVhdGlvbi1zZXJ2aWNlIiwiZW1haWwiOiJzazA5OTlAc3JtaXN0LmVkdS5pbiIsImV4cCI6MTc3NzcwNTA2OSwiaWF0IjoxNzc3NzA0MTY5LCJpc3MiOiJBZmZvcmQgTWVkaWNhbCBUZWNobm9sb2dpZXMgUHJpdmF0ZSBMaW1pdGVkIiwianRpIjoiMGIxNTE2NzgtODg0NC00ZDgyLThlYWMtODliYzMyZjljYTY3IiwibG9jYWxlIjoiZW4tSU4iLCJuYW1lIjoic2hpd2FuayBrdW1hciIsInN1YiI6ImJjYzU2MTIzLTAyMTQtNGQzMS05ZmU0LWI2YjgxY2M4MjRkMiJ9LCJlbWFpbCI6InNrMDk5OUBzcm1pc3QuZWR1LmluIiwibmFtZSI6InNoaXdhbmsga3VtYXIiLCJyb2xsTm8iOiJyYTIzMTEwNTYwMTAxMDkiLCJhY2Nlc3NDb2RlIjoiUWticHhIIiwiY2xpZW50SUQiOiJiY2M1NjEyMy0wMjE0LTRkMzEtOWZlNC1iNmI4MWNjODI0ZDIiLCJjbGllbnRTZWNyZXQiOiJFdWRoZEJVUnFUQ3RFVnd0In0.xeg4ZtBTp0StAL0G8MN7h1hMLP_xsshtbA0w2jycv2o";

async function Log(stack, level, pkg, message) {
  try {
    await axios.post(
      `${BASE_URL}/logs`,
      { stack, level, package: pkg, message },
      {
        headers: {
          Authorization: `Bearer ${AUTH_TOKEN}`,
          "Content-Type": "application/json",
        },
        timeout: 5000,
      }
    );
  } catch {
    process.stderr.write(`[logger] failed: ${stack}|${level}|${pkg}|${message}\n`);
  }
}

const logger = {
  debug: (pkg, msg) => Log("backend", "debug", pkg, msg),
  info:  (pkg, msg) => Log("backend", "info",  pkg, msg),
  warn:  (pkg, msg) => Log("backend", "warn",  pkg, msg),
  error: (pkg, msg) => Log("backend", "error", pkg, msg),
  fatal: (pkg, msg) => Log("backend", "fatal", pkg, msg),
};

module.exports = { Log, logger };