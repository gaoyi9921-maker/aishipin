const { execSync, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

// 打印 Node.js 的环境变量，确认是否能正确读取到系统 PATH 变量
console.log("▶ Node.js 环境变量 PATH:");
console.log(process.env.PATH);

// 使用 spawnSync 执行 ffmpeg 命令并打印输出
try {
  console.log("▶ Running FFmpeg version check using spawnSync...");
  const result = spawnSync("ffmpeg", ["-version"]);
  if (result.error) {
    console.error("❌ FFmpeg execution error:", result.error);
  } else {
    console.log("FFmpeg Output (spawnSync):\n", result.stdout.toString());
  }
} catch (error) {
  console.error("❌ Error executing FFmpeg with spawnSync:", error.message);
}

// 验证 Node.js 是否能够执行 FFmpeg 命令
console.log("\n▶ Test running FFmpeg directly from the full path:");
try {
  const ffmpegPath = "C:/Program Files/ffmpeg-master-latest-win64-gpl-shared/bin/ffmpeg.exe"; // 你 FFmpeg 的路径
  const result = spawnSync(ffmpegPath, ["-version"]);
  if (result.error) {
    console.error("❌ Error executing FFmpeg at the full path:", result.error);
  } else {
    console.log("FFmpeg Output at Full Path:\n", result.stdout.toString());
  }
} catch (error) {
  console.error("❌ Error executing FFmpeg at the full path:", error.message);
}