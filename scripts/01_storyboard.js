const fs = require("fs");
const path = require("path");
require("dotenv").config();
const OpenAI = require("openai");

// ===== paths =====
const OUT_DIR = path.join(process.cwd(), "output");
const KEYWORDS_PATH = path.join(OUT_DIR, "keywords.json");
const STORYBOARD_PATH = path.join(process.cwd(), "storyboard.json");
const KEYWORDS_PROMPT_PATH = path.join(process.cwd(), "prompts", "01_keywords.txt");

// ===== utils =====
function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function mustEnv(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`❌ 缺少环境变量：${name}`);
    process.exit(1);
  }
  return v;
}

function readText(p) {
  return fs.readFileSync(p, "utf-8");
}

function safeJsonParse(text, hint) {
  // 去掉前后的多余字符（如换行符、空格等）
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  const trimmed = start >= 0 && end > start ? text.slice(start, end + 1) : text;

  try {
    // 清理所有控制字符（如换行符、回车符等）
    const cleanedText = trimmed.replace(/[\u0000-\u001F\u007F]/g, '');  // 去掉控制字符

    // 打印清理后的数据，以便调试
    console.log("📝 Cleaned JSON Data:\n", cleanedText);

    return JSON.parse(cleanedText);
  } catch (e) {
    // 打印未处理的数据，帮助调试
    console.error(`❌ JSON解析失败（${hint}）。原始模型返回数据如下：\n`, text);
    console.error(`❌ 清理后的数据如下：\n`, trimmed);
    process.exit(1);
  }
}

function usageAndExit() {
  console.error("❌ 没有输入内容。用法：");
  console.error('   node scripts\\01_storyboard.js --topic "你的选题"');
  console.error('   node scripts\\01_storyboard.js --file article.txt');
  console.error('   或在 data\\input.json 写 {"topic":"..."}');
  process.exit(1);
}

function getArgValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) return args[idx + 1];
  return "";
}

// ===== Claude: keywords =====
async function genKeywordsByClaude(inputText) {
  const apiKey = mustEnv("ANTHROPIC_API_KEY");
  const model = process.env.CLAUDE_MODEL || "claude-3-5-sonnet-latest";

  if (!fs.existsSync(KEYWORDS_PROMPT_PATH)) {
    console.error("❌ 找不到 prompts\\01_keywords.txt");
    console.error("请创建该文件并写入关键词模板。路径：", KEYWORDS_PROMPT_PATH);
    process.exit(1);
  }

  const promptTpl = readText(KEYWORDS_PROMPT_PATH);
  const prompt = promptTpl.replace("{{topic}}", inputText);

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1000,
      temperature: 0.4,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!resp.ok) {
    const t = await resp.text();
    console.error("❌ Claude API 调用失败：", resp.status, t);
    process.exit(1);
  }

  const data = await resp.json();
  const text = (data.content || [])
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");

  const obj = safeJsonParse(text, "Claude keywords");

  // 轻量字段校验（缺字段就报错，避免后续崩）
  const required = [
    "topic_rewrite",
    "time_anchors",
    "actors",
    "core_conflict",
    "causal_chain",
    "evidence_hooks",
    "risk_guardrails",
    "recommended_angle",
  ];
  for (const k of required) {
    if (!(k in obj)) {
      console.error("❌ Claude keywords 缺字段：", k);
      console.error("实际输出：", JSON.stringify(obj, null, 2));
      process.exit(1);
    }
  }

  return obj;
}

// ===== OpenAI: storyboard =====
async function genStoryboardByOpenAI(topic, keywords, targetSeconds = 55) {
  const openai = new OpenAI({ apiKey: mustEnv("OPENAI_API_KEY") });

  const system = `
你是短视频导演与剪辑策划。输出必须是严格 JSON（不要 Markdown，不要多余文字）。

题材：历史/时政。
风格：理性克制、资料感（地图、时间线、档案照片、报纸标题、数据图、会议画面等）。
约束：
- 画幅：16:9
- 镜头数：6~10
- 总时长：尽量接近 ${targetSeconds} 秒（所有 duration_sec 之和）
- 每个镜头必须包含：id、duration_sec、on_screen_text、voiceover、image_prompt
- image_prompt 只描述画面元素与氛围，不要要求图片生成文字（字幕后期加）

JSON结构：
{
  "title": "...",
  "style": "...",
  "scenes": [
    {"id":1,"duration_sec":5,"on_screen_text":"...","voiceover":"...","image_prompt":"..."}
  ]
}

写作规则：
- 事实与判断分开；有争议处用“有观点认为/外界普遍认为/尚无定论”等表述
- 让 time_anchors 驱动镜头顺序（时间线优先）
- 中段用 causal_chain 做拆解
- actors/core_conflict 做对冲
- 最后一镜给一句理性收束（风险/不确定性/信息可能更新）
`.trim();

  const user = {
    topic,
    keywords,
    mapping_rule:
      "时间线(time_anchors)做骨架；因果链(causal_chain)做中段拆解；角色与矛盾(actors/core_conflict)做冲突；risk_guardrails 做结尾收束。",
  };

  const resp = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    messages: [
      { role: "system", content: system },
      { role: "user", content: JSON.stringify(user) },
    ],
    temperature: 0.6,
  });

  const text = resp.choices?.[0]?.message?.content || "";
  const obj = safeJsonParse(text, "OpenAI storyboard");

  // 简单校验 scenes
  if (!obj || !Array.isArray(obj.scenes) || obj.scenes.length < 1) {
    console.error("❌ storyboard.json 不包含 scenes 数组，原文：\n", text);
    process.exit(1);
  }

  return obj;
}

// ===== main =====
(async () => {
  ensureDir(OUT_DIR);

  const args = process.argv.slice(2);
  const topicArg = getArgValue(args, "--topic");
  const fileArg = getArgValue(args, "--file");

  let topic = (topicArg || "").trim();
  let articleText = "";

  // 1) --file 模式
  if (fileArg) {
    const fp = fileArg.trim();
    if (!fs.existsSync(fp)) {
      console.error("❌ 文件不存在:", fp);
      process.exit(1);
    }
    articleText = fs.readFileSync(fp, "utf-8").trim();
  }

  // 2) 如果没有 --topic 且没有 --file，尝试 data/input.json
  if (!topic && !fileArg) {
    const inputPath = path.join(process.cwd(), "data", "input.json");
    if (fs.existsSync(inputPath)) {
      try {
        const inputObj = JSON.parse(fs.readFileSync(inputPath, "utf-8"));
        topic = (inputObj.topic || "").trim();
        if (inputObj.target_seconds && !process.env.TARGET_SECONDS) {
          process.env.TARGET_SECONDS = String(inputObj.target_seconds);
        }
      } catch (e) {
        console.error("❌ data/input.json 不是合法 JSON");
        process.exit(1);
      }
    }
  }

  // 3) 兼容旧用法：node scripts\01_storyboard.js "xxx"
  if (!topic && !fileArg && args.length > 0) {
    topic = args.join(" ").trim();
  }

  // 4) 没输入就退出（不允许默认内容）
  if (!topic && !articleText) usageAndExit();

  const targetSeconds = Number(process.env.TARGET_SECONDS || 55);

  console.log("▶ Mode:", articleText ? "ARTICLE" : "TOPIC");
  if (articleText) console.log("▶ Article chars:", articleText.length);
  console.log("▶ Topic:", topic || "(from article/keywords)");

  // Claude 输入：文章优先
  const inputForClaude = articleText
    ? `请基于以下文章生成结构化关键词与风险收束（只输出JSON）：\n\n${articleText}`
    : topic;

  console.log("▶ Generating keywords by Claude...");
  const keywords = await genKeywordsByClaude(inputForClaude);
  fs.writeFileSync(KEYWORDS_PATH, JSON.stringify(keywords, null, 2), "utf-8");
  console.log("✅ Saved:", KEYWORDS_PATH);

  // OpenAI 的 topic：优先使用用户传入 topic，其次用 keywords.topic_rewrite
  const topicForStoryboard = topic || keywords.topic_rewrite || "基于文章内容生成历史/时政短视频分镜";

  console.log("▶ Generating storyboard by OpenAI...");
  const storyboard = await genStoryboardByOpenAI(topicForStoryboard, keywords, targetSeconds);
  fs.writeFileSync(STORYBOARD_PATH, JSON.stringify(storyboard, null, 2), "utf-8");
  console.log("✅ Saved:", STORYBOARD_PATH);
  console.log("✅ Scenes:", storyboard.scenes.length);
})();