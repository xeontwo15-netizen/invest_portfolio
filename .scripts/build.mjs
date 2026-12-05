/**
 * Скрипт сборки для локальной проверки.
 *
 * `output: 'standalone'` копирует node_modules симлинками, а диск S: (SMB)
 * такие ссылки запрещает — EPERM. Поэтому на время сборки конфиг берётся без
 * standalone, а исходный файл восстанавливается после (даже при ошибке).
 * Docker-сборка на Linux использует оригинал: там симлинки работают.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const config = 'next.config.mjs';
const backup = 'next.config.mjs.standalone.bak';
const node = process.execPath;

fs.copyFileSync(config, backup);

const plain = `/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    serverComponentsExternalPackages: ['@prisma/client', 'prisma'],
  },
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
`;

let exitCode = 1;
try {
  fs.writeFileSync(config, plain, 'utf8');
  execFileSync(node, ['node_modules/next/dist/bin/next', 'build'], { stdio: 'inherit' });
  exitCode = 0;
} catch (error) {
  exitCode = 1;
  console.error('BUILD FAILED');
} finally {
  fs.copyFileSync(backup, config);
  fs.rmSync(backup, { force: true });
  console.log('restored: output=standalone');
}

process.exit(exitCode);
