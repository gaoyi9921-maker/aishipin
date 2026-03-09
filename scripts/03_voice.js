require("dotenv").config();
const fs = require("fs");
const path = require("path");
const https = require("https");
const { GoogleAuth } = require("google-auth-library");

// ====== 配置区 ======
const PROJECT_ROOT = path.resolve(__dirname, "..");
const CREDS =
  process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? path.resolve(PROJECT_ROOT, process.env.GOOGLE_APPLICATION_CREDENTIALS)
    : path.resolve(PROJECT_ROOT, "aiflow-489007-297300a116ec.json"); // 服务账号文件路径

const STORYBOARD_JSON = path.resolve(PROJECT_ROOT, "storyboard.json"); // storyboard.json 路径
const OUT_DIR = path.resolve(PROJECT_ROOT, "audio"); // 输出目录：audio/

// 使用 Wavenet-A（女声）最通用
const DEFAULT_VOICE_NAME = "cmn-CN-Wavenet-A";  // 中文女声
const DEFAULT_LANGUAGE_CODE = "cmn-CN";  // 普通话

// ====================

function httpRequest({ hostname, path, method, headers }, body) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname, path, method, headers }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        let json;
        try {
          json = JSON.parse(data);
        } catch (e) {
          return reject(new Error(`响应不是 JSON：${data.slice(0, 200)}`));
        }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(json);
        reject(new Error(`HTTP ${res.statusCode}: ${JSON.stringify(json)}`));
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function getAccessToken() {
  if (!fs.existsSync(CREDS)) {
    throw new Error(`找不到服务账号文件：${CREDS}\n请把 .env 的 GOOGLE_APPLICATION_CREDENTIALS 指向正确的 json`);
  }

  const auth = new GoogleAuth({
    keyFile: CREDS,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });

  const client = await auth.getClient();
  const tokenResp = await client.getAccessToken();
  const token = tokenResp?.token || tokenResp;
  if (!token) throw new Error("拿不到 access token（OAuth2）");
  return token;
}

async function synthOne(text, voiceName, outFile) {
  const token = await getAccessToken();
  const postData = JSON.stringify({
    input: { text },
    voice: { languageCode: DEFAULT_LANGUAGE_CODE, name: voiceName },
    audioConfig: { audioEncoding: "MP3" },
  });

  const json = await httpRequest(
    {
      hostname: "texttospeech.googleapis.com",
      path: "/v1/text:synthesize",
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": Buffer.byteLength(postData),
      },
    },
    postData
  );

  if (!json.audioContent) throw new Error(`没有 audioContent：${JSON.stringify(json)}`);

  const audio = Buffer.from(json.audioContent, "base64");
  fs.writeFileSync(outFile, audio);
}

async function ttsFromStoryboard() {
  if (!fs.existsSync(STORYBOARD_JSON)) {
    throw new Error(`找不到：${STORYBOARD_JSON}`);
  }

  // 读取 storyboard.json 文件
  const raw = fs.readFileSync(STORYBOARD_JSON, "utf-8");
  const data = JSON.parse(raw);

  if (!data.scenes || !Array.isArray(data.scenes)) {
    throw new Error("storyboard.json 格式不对：需要 { scenes: [ ... ] }");
  }

  if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR);

  // 遍历每个 scene，提取旁白并生成音频
  for (const scene of data.scenes) {
    const id = scene.id || "scene";
    const voiceover = scene.voiceover || "";
    if (!voiceover.trim()) {
      console.log(`跳过 ${id}（voiceover 为空）`);
      continue;
    }

    const outFile = path.resolve(OUT_DIR, `${id}.mp3`);
    console.log(`🎙️ 生成语音：${id} -> ${outFile}`);
    await synthOne(voiceover, DEFAULT_VOICE_NAME, outFile);
    console.log(`✅ 完成：${id}`);
  }

  console.log(`\n✅ 全部完成，输出目录：${OUT_DIR}`);
}

(async () => {
  try {
    await ttsFromStoryboard();
  } catch (e) {
    console.error("❌ 错误：", e.message);
    process.exit(1);
  }
})();