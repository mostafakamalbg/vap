import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const sourceDirectory = resolve('modules/fosol-surokkha');
const publicDirectory = resolve('public/fosol-surokkha');

mkdirSync(publicDirectory, { recursive: true });
rmSync(publicDirectory, { recursive: true, force: true });
mkdirSync(publicDirectory, { recursive: true });
cpSync(sourceDirectory, publicDirectory, { recursive: true, force: true });
rmSync(resolve(publicDirectory, 'README.md'), { force: true });

