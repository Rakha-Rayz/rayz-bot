const { spawn } = require("child_process");

function runCommand(bin, args, maxLogLength = 24000, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
        const proc = spawn(bin, args);
        let stdout = "";
        let stderr = "";
        let settled = false;

        const timer =
            timeoutMs > 0
                ? setTimeout(() => {
                      if (settled) return;
                      settled = true;
                      proc.kill("SIGKILL");
                      const err = new Error(
                          `${bin} timeout setelah ${Math.round(timeoutMs / 1000)} detik`,
                      );
                      err.code = "ETIMEDOUT";
                      reject(err);
                  }, timeoutMs)
                : null;

        const finish = (fn, value) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            fn(value);
        };

        proc.stdout.on("data", (chunk) => {
            stdout += chunk.toString();
            if (stdout.length > maxLogLength) {
                stdout = stdout.slice(-maxLogLength);
            }
        });

        proc.stderr.on("data", (chunk) => {
            stderr += chunk.toString();
            if (stderr.length > maxLogLength) {
                stderr = stderr.slice(-maxLogLength);
            }
        });

        proc.on("error", (err) => finish(reject, err));

        proc.on("close", (code) => {
            if (code === 0) {
                finish(resolve, { stdout, stderr });
            } else {
                const err = new Error(
                    `${bin} exit code ${code}\n${stderr || "Tidak ada detail error."}`,
                );
                err.code = code;
                err.stderr = stderr;
                finish(reject, err);
            }
        });
    });
}

function runFfmpeg(args, maxLogLength = 12000, timeoutMs = 60000) {
    return runCommand("ffmpeg", args, maxLogLength, timeoutMs);
}

async function probeVideo(inputPath) {
    try {
        const { stdout } = await runCommand(
            "ffprobe",
            [
                "-v",
                "error",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                inputPath,
            ],
            24000,
            15000,
        );

        const info = JSON.parse(stdout || "{}");
        const streams = Array.isArray(info.streams) ? info.streams : [];
        const videoStream = streams.find((s) => s.codec_type === "video");
        const audioStream = streams.find((s) => s.codec_type === "audio");

        const duration = Number(
            videoStream?.duration ||
                audioStream?.duration ||
                info.format?.duration ||
                0,
        );

        return {
            probed: true,
            width: Number(videoStream?.width || 0),
            height: Number(videoStream?.height || 0),
            duration: Number.isFinite(duration) ? duration : 0,
            hasAudio: Boolean(audioStream),
        };
    } catch (err) {
        if (err.code === "ENOENT") {
            return {
                probed: false,
                width: 0,
                height: 0,
                duration: 0,
                hasAudio: true,
            };
        }
        throw err;
    }
}

module.exports = {
    runCommand,
    runFfmpeg,
    probeVideo,
};
