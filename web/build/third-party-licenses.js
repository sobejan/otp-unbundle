// Emits THIRD_PARTY_LICENSES.txt next to the bundle: the license text of every npm package
// whose code ends up in it, plus the fonts the page ships. The build fails if a bundled package
// has no license text, so a new dependency can't ship without its notice.
import fs from "node:fs";
import path from "node:path";

export const LICENSES_FILE = "THIRD_PARTY_LICENSES.txt";

const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|markdown|txt))?$/i;

// Packages that are MIT licensed but publish no license file: their copyright line, from source.
const MIT_WITHOUT_FILE = {
  "@astryxdesign/core": "Copyright (c) Meta Platforms, Inc. and affiliates.",
  "@astryxdesign/theme-neutral": "Copyright (c) Meta Platforms, Inc. and affiliates.",
  "@stylexjs/stylex": "Copyright (c) Meta Platforms, Inc. and affiliates.",
  "qrcode-generator": "Copyright (c) 2009 Kazuhiko Arase",
  isarray: "Copyright (c) 2013 Julian Gruber <julian@juliangruber.com>",
};

// Packages whose prebuilt dist file already contains other packages' code.
const EMBEDDED = {
  jszip: ["pako", "lie", "immediate", "setimmediate"],
};

const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/** node_modules/<pkg> directory for a module id, or null for app code. */
function packageDir(id) {
  const clean = id.replace(/^\0/, "").split("?")[0];
  const match = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)/.exec(clean);
  return match ? match[1] : null;
}

function licenseText(dir, name) {
  const file = fs.readdirSync(dir).find((f) => LICENSE_FILE.test(f));
  if (file) return fs.readFileSync(path.join(dir, file), "utf8").trim();
  if (MIT_WITHOUT_FILE[name]) return `MIT License\n\n${MIT_WITHOUT_FILE[name]}\n\n${MIT_TEXT}`;
  throw new Error(`${name} is bundled but has no license text; add it to MIT_WITHOUT_FILE or vendor its license`);
}

function section(title, body) {
  return `${"=".repeat(78)}\n${title}\n${"=".repeat(78)}\n\n${body}\n`;
}

/** Vite plugin. fonts: [{ name, license }], license being the path of the font's license file. */
export function thirdPartyLicenses({ fonts }) {
  return {
    name: "otp-unbundle-third-party-licenses",
    apply: "build",
    generateBundle(_options, bundle) {
      const dirs = new Set();
      for (const chunk of Object.values(bundle)) {
        for (const id of chunk.moduleIds || []) {
          const dir = packageDir(id);
          if (dir) dirs.add(dir);
        }
      }
      for (const dir of [...dirs]) {
        for (const name of EMBEDDED[path.basename(dir)] || []) dirs.add(path.join(path.dirname(dir), name));
      }
      const packages = [...dirs]
        .map((dir) => ({ dir, pkg: JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) }))
        .sort((a, b) => a.pkg.name.localeCompare(b.pkg.name));
      const header =
        "otp-unbundle web app: third-party software\n\n" +
        "The bundled script and stylesheet contain code from the packages below, and the page\n" +
        "uses the fonts listed after them. Each is distributed under its own license, reproduced here.\n\n" +
        packages.map(({ pkg }) => `  ${pkg.name} ${pkg.version} (${pkg.license})`).join("\n") +
        "\n" +
        fonts.map((f) => `  ${f.name}\n`).join("");
      const body = packages.map(({ dir, pkg }) =>
        section(`${pkg.name} ${pkg.version} (${pkg.license})`, licenseText(dir, pkg.name))
      );
      for (const f of fonts) body.push(section(f.name, fs.readFileSync(f.license, "utf8").trim()));
      this.emitFile({ type: "asset", fileName: LICENSES_FILE, source: [header, ...body].join("\n") });
    },
  };
}
