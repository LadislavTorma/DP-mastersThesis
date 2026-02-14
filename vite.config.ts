import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { viteCommonjs } from "@originjs/vite-plugin-commonjs";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";

function zipNoRangePlugin(): Plugin {
  const zipCache = new Map<string, Promise<JSZip>>();

  const loadZip = (zipAbsPath: string) => {
    let cached = zipCache.get(zipAbsPath);
    if (!cached) {
      cached = (async () => {
        const buf = await fs.promises.readFile(zipAbsPath);
        const zip = new JSZip();
        return await zip.loadAsync(buf);
      })();
      zipCache.set(zipAbsPath, cached);
    }
    return cached;
  };

  return {
    name: "zip-no-range-plugin",
    configureServer(devServer) {
      // Workaround for occasional Chromium/Windows failures when downloading large ZIPs
      // from Vite's public/ folder using Range requests (206 Partial Content + net::ERR_FAILED).
      // We serve these ZIPs ourselves without Range support (always 200 OK).
      devServer.middlewares.use((req, res, next) => {
        const url = req.url ?? "";

        // Fallback endpoints: list ZIP entries + serve a single ZIP entry.
        // This avoids downloading the full ZIP into the browser at all.
        if (url.startsWith("/__zip_index__/")) {
          const zipRel = decodeURIComponent(url.slice("/__zip_index__/".length)).split("?")[0];
          const zipAbs = path.join(devServer.config.publicDir, zipRel);

          void (async () => {
            try {
              const zip = await loadZip(zipAbs);
              const names = Object.keys(zip.files).filter((name) => {
                const f = zip.files[name];
                if (!f || f.dir) return false;
                if (name.startsWith("__MACOSX") || name.startsWith(".")) return false;
                return true;
              });

              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.setHeader("Cache-Control", "no-store");
              res.setHeader("Access-Control-Allow-Origin", "*");
              res.end(JSON.stringify(names));
            } catch (e) {
              devServer.config.logger.error(`[zip index] ${String(e)}`);
              res.statusCode = 500;
              res.end("Failed to build zip index");
            }
          })();
          return;
        }

        if (url.startsWith("/__zip_file__/")) {
          const u = new URL(url, "http://localhost");
          const zipRel = decodeURIComponent(u.pathname.slice("/__zip_file__/".length));
          const entryName = u.searchParams.get("name") ?? "";
          const zipAbs = path.join(devServer.config.publicDir, zipRel);

          void (async () => {
            try {
              const zip = await loadZip(zipAbs);
              const entry = zip.file(entryName);
              if (!entry) {
                res.statusCode = 404;
                res.end("Entry not found");
                return;
              }

              const buf = await entry.async("nodebuffer");
              res.statusCode = 200;
              res.setHeader("Content-Type", "application/octet-stream");
              res.setHeader("Content-Length", String(buf.byteLength));
              res.setHeader("Cache-Control", "no-store");
              res.setHeader("Access-Control-Allow-Origin", "*");
              res.setHeader("X-Zip-Entry", entryName);
              res.end(buf);
            } catch (e) {
              devServer.config.logger.error(`[zip file] ${String(e)}`);
              res.statusCode = 500;
              res.end("Failed to read zip entry");
            }
          })();
          return;
        }

        if (!url.startsWith("/education/segmentation/") || !url.endsWith(".zip")) {
          next();
          return;
        }

        const publicDir = devServer.config.publicDir;
        const relativeUrl = url.startsWith("/") ? url.slice(1) : url;
        const filePath = path.join(publicDir, relativeUrl);

        try {
          const stat = fs.statSync(filePath);
          if (!stat.isFile()) {
            next();
            return;
          }

          // Allow CORS for ZIPs to avoid opaque/network errors in some COEP/host-mismatch scenarios.
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
          res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type, Origin, Accept");
          res.setHeader("Timing-Allow-Origin", "*");

          if (req.method === "OPTIONS") {
            res.statusCode = 204;
            res.end();
            return;
          }

          const rangeHeader = req.headers.range;

          // Serve as a plain binary download; some setups behave better than application/zip.
          res.setHeader("Content-Type", "application/octet-stream");
          res.setHeader("Content-Disposition", `inline; filename="${path.basename(filePath)}"`);
          res.setHeader("Cache-Control", "no-store");
          // Opt-out for this response to avoid any isolation/policy interactions.
          res.setHeader("Cross-Origin-Opener-Policy", "unsafe-none");
          res.setHeader("Cross-Origin-Embedder-Policy", "unsafe-none");
          res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
          res.setHeader("Connection", "close");
          res.setHeader("X-Zip-Middleware", "1");
          res.setHeader("X-Zip-File-Size", String(stat.size));
          res.setHeader("X-Zip-Range-Req", typeof rangeHeader === "string" ? rangeHeader : "");

          let start = 0;
          let end = stat.size - 1;
          let statusCode = 200;

          // Proper Range support (Chrome sometimes sends Range for large files).
          if (typeof rangeHeader === "string") {
            const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
            if (match) {
              const startStr = match[1];
              const endStr = match[2];
              if (startStr) start = Number(startStr);
              if (endStr) end = Number(endStr);
              if (!endStr) end = stat.size - 1;
              if (!startStr && endStr) {
                // suffix range: last N bytes
                const lastN = Number(endStr);
                start = Math.max(0, stat.size - lastN);
                end = stat.size - 1;
              }

              if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < stat.size) {
                statusCode = 206;
                res.setHeader("Accept-Ranges", "bytes");
                res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
              } else {
                res.statusCode = 416;
                res.setHeader("Content-Range", `bytes */${stat.size}`);
                res.end();
                return;
              }
            }
          }

          const contentLength = end - start + 1;
          res.statusCode = statusCode;
          res.setHeader("Content-Length", String(contentLength));
          res.setHeader("X-Zip-Status", String(statusCode));
          res.setHeader("X-Zip-Range-Res", statusCode === 206 ? `bytes ${start}-${end}/${stat.size}` : "");

          // Avoid streaming issues on some Windows setups by sending full-file responses via readFile.
          // Range responses still stream.
          if (statusCode === 200 && req.method !== "HEAD") {
            fs.readFile(filePath, (err, data) => {
              if (err) {
                devServer.config.logger.error(`[zip middleware] readFile failed: ${String(err)}`);
                try {
                  res.statusCode = 500;
                  res.end("Failed to read ZIP file");
                } catch {
                  // ignore
                }
                return;
              }

              // Ensure exact Content-Length matches bytes sent.
              res.setHeader("Content-Length", String(data.byteLength));
              res.end(data);
            });
            return;
          }

          if (req.method === "HEAD") {
            res.end();
            return;
          }

          const stream = fs.createReadStream(filePath, { start, end });
          stream.on("error", (err) => {
            devServer.config.logger.error(`[zip middleware] ${String(err)}`);
            try {
              res.statusCode = 500;
              res.end("Failed to read ZIP file");
            } catch {
              // ignore
            }
          });
          stream.pipe(res);
        } catch {
          next();
        }
      });
    },
  };
}

export default defineConfig({
  base: "/",
  plugins: [zipNoRangePlugin(), react(), viteCommonjs()],
  optimizeDeps: {
    exclude: ["@cornerstonejs/dicom-image-loader"],
    include: ["dicom-parser"],
  },
  worker: {
    format: "es",
    rollupOptions: {
      external: ["@icr/polyseg-wasm"],
    },
  },
  server: {
    port: 8080,
    strictPort: true,
    // Force IPv4 to avoid occasional Chromium/Windows issues with large downloads over IPv6 (::1)
    host: "127.0.0.1",
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  },
});
