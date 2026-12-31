// 仅当文件确实不存在时使用初值。解析失败时保留原件，避免损坏的文件被空数据覆盖。
import fs from 'node:fs';
import path from 'node:path';

export function readJSON(file, initial) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' && initial !== undefined) return initial;
    throw new Error(`无法读取 ${file}：${err.message}`, { cause: err });
  }
}

export function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
