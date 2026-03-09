require("dotenv").config();

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const STORYBOARD_JSON = path.join(ROOT, "storyboard.json"); // 读取 storyboard.json
const IMAGES_DIR = path.join(ROOT, "images"); // 图片目录
const AUDIO_DIR = path.join(ROOT, "audio"); // 音频目录
const VIDEOS_DIR = path.join(ROOT, "videos"); // 视频目录
const OUTPUT_DIR = path.join(ROOT, "output"); // 输出目录
const FINAL_MP4 = path.join(OUTPUT_DIR, "final.mp4"); // 最终视频

// 如果 ffmpeg 不在 PATH，可把下面改成 ffmpeg.exe 的绝对路径：
const FFMPEG = "ffmpeg"; // ffmpeg 路径

// 视频分辨率 16:9
const WIDTH = 1536;
const HEIGHT = 864;
const FPS = 30;

// 轻微动效（可选）
const USE_ZOOMPAN = true;

// 确保目录存在
function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

// 检查文件是否存在
function existsOrThrow(p, label) {
  if (!fs.existsSync(p)) {
    throw new Error(`找不到 ${label}: ${p}`);
  }
}

// 执行命令行
function runSpawn(cmd, args, tag) {
  return new Promise((resolve, reject) => {
    console.log(`\n▶ ${tag}`);
    console.log(`   ${cmd} ${args.map(a => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`);

    const p = spawn(cmd, args, { windowsHide: true });

    p.stdout.on("data", (d) => process.stdout.write(d.toString()));
    p.stderr.on("data", (d) => process.stderr.write(d.toString()));

    p.on("error", (err) => reject(err));
    p.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${tag} 退出码=${code}`));
    });
  });
}

// 生成每个场景视频的命令参数
function buildSceneVideoArgs({ imagePath, audioPath, outPath, seconds }) {
  const baseVF = `scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`;

  const zoomVF = `zoompan=z='min(zoom+0.0008,1.08)':d=${seconds * FPS}:s=${WIDTH}x${HEIGHT}:fps=${FPS},format=yuv420p`;

  const vf = USE_ZOOMPAN ? zoomVF : baseVF;

  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "info",

    "-loop",
    "1",
    "-i",
    imagePath,
    "-i",
    audioPath,

    "-t",
    String(seconds), // 使用从 JSON 中读取的 seconds

    "-r",
    String(FPS),
    "-vf",
    vf,
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",

    "-c:a",
    "aac",
    "-b:a",
    "192k",

    outPath,
  ];
}

// 生成视频合成命令参数
function buildConcatArgs(listFilePath, outPath) {
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "info",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFilePath,
    "-c",
    "copy",
    outPath,
  ];
}

// 处理并合成每个场景的视频
async function main() {
  ensureDir(VIDEOS_DIR);
  ensureDir(OUTPUT_DIR);

  existsOrThrow(STORYBOARD_JSON, "storyboard.json");

  const raw = fs.readFileSync(STORYBOARD_JSON, "utf-8");
  const data = JSON.parse(raw);
  const scenes = data.scenes || data;

  if (!Array.isArray(scenes) || scenes.length === 0) {
    throw new Error("storyboard.json 里没有 scenes 数组或为空");
  }

  const mp4Paths = [];
  for (const scene of scenes) {
    const id = scene.id;
    const seconds = Number(scene.duration_sec || 5); // 获取每个场景的时长

    const imgName = path.basename(scene.image || `${id}.png`);
    const audName = `${id}.mp3`;

    const imagePath = path.join(IMAGES_DIR, imgName);
    const audioPath = path.join(AUDIO_DIR, audName);
    const outPath = path.join(VIDEOS_DIR, `${id}.mp4`);

    console.log(`\n🧩 生成视频: ${id}`);
    console.log(`   image: ${imagePath}`);
    console.log(`   audio: ${audioPath}`);
    console.log(`   secs : ${seconds}`);

    existsOrThrow(imagePath, `图片(${id})`);
    existsOrThrow(audioPath, `音频(${id})`);

    const args = buildSceneVideoArgs({ imagePath, audioPath, outPath, seconds });

    try {
      await runSpawn(FFMPEG, args, `ffmpeg scene ${id}`);
      console.log(`✅ 完成: ${outPath}`);
      mp4Paths.push(outPath);
    } catch (e) {
      console.error(`❌ 失败: ${id}`);
      console.error(e.message || e);
    }
  }

  if (mp4Paths.length === 0) {
    throw new Error("所有 scene 都失败了，请查看上面的错误日志");
  }

  // 生成 concat 列表文件
  const listFile = path.join(OUTPUT_DIR, "concat_list.txt");
  const listContent = mp4Paths
    .map((p) => `file '${p.replace(/\\/g, "/")}'`)
    .join("\n");
  fs.writeFileSync(listFile, listContent, "utf-8");
  console.log(`\n🧾 已写入 concat 列表: ${listFile}`);

  // 合并所有场景视频
  console.log(`\n🎬 合并为最终视频: ${FINAL_MP4}`);
  try {
    await runSpawn(FFMPEG, buildConcatArgs(listFile, FINAL_MP4), "ffmpeg concat final");
    console.log(`✅ 全部完成: ${FINAL_MP4}`);
  } catch (e) {
    console.error("❌ 合并失败");
    console.error(e.message || e);
    console.error("如果合并失败，我可以给你一个“重编码合并版”脚本");
  }
}

main().catch((e) => {
  console.error("\n❌ 脚本异常退出：");
  console.error(e.stack || e);
  process.exit(1);
});