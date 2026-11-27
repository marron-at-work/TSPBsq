import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const core = fileURLToPath(new URL("../.bosque-core/", import.meta.url));
const revision = "2acee1c1a74937605f72f00f2e0704bd52eb4e51";
const workflow = join(core, "bin/src/cmd/workflows.js");
const gitDirectory = join(core, ".git");
const args = process.argv.slice(2);
const run = (command, args) => execFileSync(command, args, { stdio: "inherit" });

if (args.length === 1 && args[0] === "--setup") {
  if (!existsSync(core)) {
    run("git", ["clone", "--no-checkout", "https://github.com/BosqueLanguage/BosqueCore.git", core]);
  }
  if (!existsSync(gitDirectory)) {
    console.error(`${core} exists but is not a Bosque Git checkout.`);
    process.exitCode = 1;
  } else {
    run("git", ["-C", core, "checkout", "--detach", revision]);
    run("npm", ["--prefix", core, "ci"]);
    run("npm", ["--prefix", core, "run", "build"]);
  }
} else if (args.length === 0) {
  console.error("Usage: npm run bosque:check -- file.bsq [more.bsq ...]");
  process.exitCode = 1;
} else if (!existsSync(gitDirectory) || !existsSync(workflow) ||
  execFileSync("git", ["-C", core, "rev-parse", "HEAD"], { encoding: "utf8" }).trim() !== revision) {
  console.error("Run npm run bosque:setup to build the pinned Bosque compiler first.");
  process.exitCode = 1;
} else {
  const { checkAssembly } = await import(pathToFileURL(workflow));
  const { Status } = await import(pathToFileURL(join(core, "bin/src/cmd/status_output.js")));
  Status.enable();
  if (!checkAssembly(args)) process.exitCode = 1;
}
