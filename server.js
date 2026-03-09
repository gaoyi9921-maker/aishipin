require("dotenv").config();
const express = require("express");
const OpenAI = require("openai");
const Anthropic = require("@anthropic-ai/sdk");

const app = express();
app.use(express.json());

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

app.get("/", (req, res) => {
  res.send("OK");
});

app.post("/workflow", async (req, res) => {
  const userInput = req.body?.input;

  try {
    if (!userInput) {
      return res.status(400).json({ error: "Missing input" });
    }

    // 1) Claude
    const claudeResponse = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 500,
      messages: [{ role: "user", content: userInput }],
    });

    const claudeText = claudeResponse?.content?.[0]?.text || "";

    // 2) GPT
    const gptResponse = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "优化并结构化下面内容" },
        { role: "user", content: claudeText },
      ],
    });

    const gptText = gptResponse?.choices?.[0]?.message?.content || "";

    return res.json({
      claude: claudeText,
      gpt: gptText,
    });
  } catch (error) {
    console.error("===== ERROR START =====");
    console.error(error);
    console.error("===== ERROR END =====");

    const status =
      error?.status ||
      error?.response?.status ||
      error?.response?.statusCode;

    const detail =
      error?.response?.data ||
      error?.response?.body ||
      error?.error ||
      error?.message ||
      String(error);

    return res.status(status || 500).json({
      error: detail,
      status: status || 500,
    });
  }
});

app.listen(3000, () => {
  console.log("AI Workflow running: http://localhost:3000");
});