const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// =====================
// helpers
// =====================
function die(msg) {
  console.error(msg);
  process.exit(1);
}

function okOrDie(result, stepName) {
  // result.error: 进程没启动起来（ENOENT/权限等）
  if (result.error) {
    console.error(`❌ ${stepName} 启动失败:`, result.error);
    process.exit(1);
  }
  // result.status: 进程启动了，但返回非0（脚本内部报错）
  if (typeof result.status === "number" && result.status !== 0) {
    console.error(`❌ ${stepName} 执行失败，退出码: ${result.status}`);
    process.exit(1);
  }
}

function findFFmpegPath() {
  const r = spawnSync("where", ["ffmpeg"], { encoding: "utf-8" });
  const out = (r.stdout || "").trim();
  if (!out) {
    die("❌ 未能找到 FFmpeg，请确保 FFmpeg 已正确安装并添加到系统 PATH 中。");
  }
  return out.split(/\r?\n/)[0].trim();
}

function runNodeStep(stepName, argsArray) {
  const nodeExe = process.execPath;
  console.log("\n▶", stepName);
  console.log("▶ Running:", nodeExe, argsArray.join(" "));
  const r = spawnSync(nodeExe, argsArray, { stdio: "inherit" });
  okOrDie(r, stepName);
}

function runFFmpegStep(ffmpegPath, argsArray) {
  console.log("\n▶ Running FFmpeg with command:", ffmpegPath, argsArray);
  const r = spawnSync(ffmpegPath, argsArray, { stdio: "inherit" });
  okOrDie(r, "FFmpeg 合成");
}

// =====================
// main
// =====================
async function main() {
  const args = process.argv.slice(2);

  // 解析参数
  const topicIndex = args.indexOf("--topic");
  const secondsIndex = args.indexOf("--seconds");

  const topic =
    topicIndex !== -1 && args[topicIndex + 1] ? args[topicIndex + 1] : "";
  const seconds =
    secondsIndex !== -1 && args[secondsIndex + 1]
      ? Number(args[secondsIndex + 1])
      : 60;

  if (!topic) die('❌ 请提供话题：node automated_video_generation.js --topic "xxx" --seconds 60');

  console.log(`▶ Topic: ${topic}`);
  console.log(`▶ Video duration: ${seconds} seconds`);

  // 找 ffmpeg
  const FFMPEG_PATH = findFFmpegPath();

  // Step 1: storyboard
  runNodeStep("Step 1: 生成分镜脚本...", [
    "scripts/01_storyboard.js",
    "--topic",
    topic,
  ]);

  // Step 2: images
  runNodeStep("Step 2: 生成图像...", ["scripts/02_image_generation.js"]);

  // Step 3: audio
  runNodeStep("Step 3: 生成语音...", ["scripts/03_audio_generation.js"]);

  // ⚠️ 你现在的资源文件命名，实际是 audio/1.mp3 & images/1.png（你之前 dir 过）
  const audioPath = path.join(process.cwd(), "audio", "1.mp3");
  const imagePath = path.join(process.cwd(), "images", "1.png");

  if (!fs.existsSync(audioPath)) die("❌ 音频文件未找到：" + audioPath);
  if (!fs.existsSync(imagePath)) die("❌ 图片文件未找到：" + imagePath);

  // 输出路径
  const outDir = path.join(process.cwd(), "output");
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outVideo = path.join(outDir, "final.mp4");

  // Step 4: ffmpeg
  const ffArgs = [
    "-y",
    "-i",
    audioPath,
    "-i",
    imagePath,
    "-c:v",
    "libx264",
    "-c:a",
    "aac",
    "-pix_fmt",
    "yuv420p",
    "-shortest",
    outVideo,
  ];
  runFFmpegStep(FFMPEG_PATH, ffArgs);

  if (!fs.existsSync(outVideo)) die("❌ 视频文件未生成，终止执行");

  console.log("\n🎬 最终视频生成成功:", outVideo);
}

main().catch((err) => {
  console.error("\n❌ Unhandled Error:", err?.message || err);
  process.exit(1);
});