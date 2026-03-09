const { execSync } = require("child_process");

function run(step, command) {
  console.log("\n===============================");
  console.log("▶ " + step);
  console.log("===============================");
  execSync(command, { stdio: "inherit" });
}

try {
  run("Step 1 - Storyboard", "node scripts/01_storyboard.js");
  run("Step 2 - Images", "node scripts/02_images.js");
  run("Step 3 - Voice", "node scripts/03_voice.js");
  run("Step 4 - Video", "node scripts/04_video.js");
  console.log("\n✅ ALL DONE");
} catch (e) {
  console.error("\n❌ FAILED:", e.message);
  process.exit(1);
}