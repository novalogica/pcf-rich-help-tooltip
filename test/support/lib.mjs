// Loads the control's sources in Node. They import each other without
// extensions and use JSX, so RichHelpTooltip/ (minus generated/) is transpiled
// to CommonJS under node_modules/.cache, where react, dompurify and Fluent still
// resolve. The folder is named after a hash of the sources: test files running
// in parallel share it, an unchanged tree is not transpiled again, and older
// folders are removed.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const source = path.join(root, "RichHelpTooltip");
const cache = path.join(root, "node_modules", ".cache", "rht-test");

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : walk(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [full] : [];
});
const sources = walk(source)
    .map((file) => [path.relative(source, file).split(path.sep).join("/"), fs.readFileSync(file, "utf8")])
    .sort(([a], [b]) => a.localeCompare(b));
const hash = createHash("sha1").update(ts.version).update(JSON.stringify(sources)).digest("hex").slice(0, 12);
const target = path.join(cache, hash);

if (!fs.existsSync(target)) {
    // Written aside and renamed in one step, so a parallel run never reads half a folder.
    const temp = `${target}.tmp-${process.pid}`;
    fs.mkdirSync(temp, { recursive: true });
    fs.writeFileSync(path.join(temp, "package.json"), '{ "type": "commonjs" }');
    for (const [file, text] of sources) {
        const { outputText } = ts.transpileModule(text, {
            fileName: file,
            compilerOptions: {
                module: ts.ModuleKind.CommonJS,
                target: ts.ScriptTarget.ES2020,
                jsx: ts.JsxEmit.React,
                esModuleInterop: true,
            },
        });
        const out = path.join(temp, file.replace(/\.tsx?$/, ".js"));
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, outputText);
    }
    try {
        fs.renameSync(temp, target);
    } catch {
        fs.rmSync(temp, { recursive: true, force: true }); // another run got there first
    }
}

for (const entry of fs.readdirSync(cache)) {
    if (entry !== hash && !entry.startsWith(`${hash}.`)) {
        try {
            fs.rmSync(path.join(cache, entry), { recursive: true, force: true });
        } catch {
            // In use by a parallel run of older sources; the next run removes it.
        }
    }
}

/** A lib module by name, e.g. `lib("currency")`. */
export const lib = (name) => require(path.join(target, "lib", `${name}.js`));

/** Any module by its path under RichHelpTooltip/, e.g. `src("components/number-field")`. */
export const src = (name) => require(path.join(target, `${name}.js`));
