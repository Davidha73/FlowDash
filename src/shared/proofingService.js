import { invoke } from '@tauri-apps/api/core';

/**
 * Shared proofing & custom dictionary service backed by Tauri's Harper engine.
 */
export async function checkGrammar(text) {
  if (!text || !String(text).trim()) return [];
  return invoke('check_grammar', { text: String(text) });
}

export async function checkWordSpelling(word) {
  if (!word || !String(word).trim()) return null;
  return invoke('check_word_spelling', { word: String(word) });
}

export async function addWordToDictionary(word) {
  if (!word || !String(word).trim()) return;
  await invoke('add_word_to_dictionary', { word: String(word) });
}

export async function getCustomDictionary() {
  return invoke('get_custom_dictionary');
}

export async function removeWordFromDictionary(word) {
  return invoke('remove_word_from_dictionary', { word: String(word) });
}

export async function clearCustomDictionary() {
  await invoke('clear_custom_dictionary');
}
