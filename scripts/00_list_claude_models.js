require("dotenv").config();

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("❌ Missing ANTHROPIC_API_KEY in .env");
  process.exit(1);
}

(async () => {
  const resp = await fetch("https://api.anthropic.com/v1/models", {
    method: "GET",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
  });

  const text = await resp.text();
  if (!resp.ok) {
    console.error("❌ List models failed:", resp.status, text);
    process.exit(1);
  }

  const data = JSON.parse(text);
  const models = data.data || [];

  console.log("✅ Models count:", models.length);
  for (const m of models) {
    // 兼容不同字段：id / name
    console.log("-", m.id || m.name);
  }
})();