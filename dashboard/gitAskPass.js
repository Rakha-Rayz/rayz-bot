#!/usr/bin/env node
const prompt = (process.argv[2] || "").toLowerCase();

if (prompt.includes("username")) {
    process.stdout.write(process.env.RAYZ_GIT_USER || "");
} else if (prompt.includes("password") || prompt.includes("token")) {
    process.stdout.write(process.env.RAYZ_GIT_TOKEN || "");
}
