// Builds assets/face/engine.html: the face engine page with the face-api library and model manifests inlined,
// and copies the three model weight files beside it. Run from expo/: `bun scripts/face-engine/build.mjs`.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const pkg = join(root, "node_modules", "@vladmandic", "face-api");
const out = join(root, "assets", "face");
mkdirSync(out, { recursive: true });

const models = { detector: "tiny_face_detector_model", landmarks: "face_landmark_68_model", recognition: "face_recognition_model" };
const manifests = {};
for (const [name, file] of Object.entries(models)) {
  manifests[name] = JSON.parse(readFileSync(join(pkg, "model", `${file}-weights_manifest.json`), "utf8")).map((g) => ({ weights: g.weights }));
  copyFileSync(join(pkg, "model", `${file}.bin`), join(out, `${name}.bin`));
}
const lib = readFileSync(join(pkg, "dist", "face-api.js"), "utf8").replace(/\/\/# sourceMappingURL=.*$/m, "");
if (lib.includes("</script")) throw new Error("library contains a closing script tag");
const html = readFileSync(join(here, "engine.src.html"), "utf8")
  .replace("/*__FACEAPI__*/", () => lib)
  .replace("/*__MANIFESTS__*/{}", () => JSON.stringify(manifests));
writeFileSync(join(out, "engine.html"), html);
console.log("engine.html", (html.length / 1024).toFixed(0), "KB");
