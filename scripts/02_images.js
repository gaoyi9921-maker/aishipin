const fs = require("fs");
const path = require("path");
require("dotenv").config();
const OpenAI = require("openai");

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

function safeName(n) {
  return String(n).padStart(2, "0");
}

(async () => {
  try {
    // 读取 storyboard.json 文件
    const storyboard = JSON.parse(fs.readFileSync("storyboard.json", "utf-8"));
    const scenes = storyboard.scenes || [];
    if (!scenes.length) {
      console.log("❌ storyboard.json 里没有 scenes");
      process.exit(1);
    }

    // 确保 images 文件夹存在
    if (!fs.existsSync("images")) fs.mkdirSync("images");

    for (const s of scenes) {
      const id = s.id ?? 0;
      const file = path.join("images", `scene_${safeName(id)}.png`);

      // 如果图片已存在，跳过生成
      if (fs.existsSync(file)) {
        console.log(`⏭️ 已存在，跳过: ${file}`);
        continue;
      }

      // 生成图片的提示词：读取 storyboard.json 中的 image_prompt
      const prompt = `
16:9 slide-style illustration, minimal clean design, soft gradients, modern tech aesthetic, high contrast lighting, no text, no watermark, no logo.
Scene concept: ${s.image_prompt}
Visual consistency: same style across all scenes, clean shapes, subtle depth, cinematic but minimal.
`;

      console.log(`🎨 生成图片：scene_${safeName(id)} ...`);

      // 调用 OpenAI 生成图片
      const img = await openai.images.generate({
        model: "gpt-image-1",
        prompt,
        size: "1536x1024" // 16:9 高清
      });

      const b64 = img.data[0].b64_json;
      fs.writeFileSync(file, Buffer.from(b64, "base64"));
      console.log(`✅ 已保存：${file}`);
    }

    console.log("🎉 全部图片生成完成，查看 images/ 文件夹");
  } catch (err) {
    console.error("❌ 生成图片失败：");
    console.error(err?.message || err);
    if (err?.response) console.error(err.response.data);
  }
})();