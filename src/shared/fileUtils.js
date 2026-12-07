import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readFile, readTextFile, writeFile, writeTextFile } from '@tauri-apps/plugin-fs';

export async function pickOpenFile({ title = 'Open File', filters = [] } = {}) {
  const selected = await open({
    title,
    multiple: false,
    filters,
  });
  return typeof selected === 'string' ? selected : null;
}

export async function pickSaveFile({ title = 'Save File', defaultPath, filters = [] } = {}) {
  const selected = await save({
    title,
    defaultPath,
    filters,
  });
  return typeof selected === 'string' ? selected : null;
}

export async function readTextDocument(filePath) {
  return readTextFile(filePath);
}

export async function writeTextDocument(filePath, content) {
  await writeTextFile(filePath, content);
}

export async function readBinaryDocument(filePath) {
  return readFile(filePath);
}

export async function writeBinaryDocument(filePath, bytes) {
  await writeFile(filePath, bytes);
}

export async function revealInExplorer(filePath) {
  if (!filePath) return;
  await invoke('show_in_explorer', { path: filePath });
}

export function getFileName(filePath) {
  if (!filePath) return 'Untitled';
  const normalized = String(filePath).replace(/\\/g, '/');
  return normalized.split('/').pop() || 'Untitled';
}
