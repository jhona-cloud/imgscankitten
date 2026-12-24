import type { AddressStandard } from './types';

export interface WordlistBuilderOptions {
  baseWordsText: string;
  prefixesText: string;
  suffixesText: string;
  separator: string;
  cases: {
    original: boolean;
    lower: boolean;
    title: boolean;
    upper: boolean;
    leet: boolean;
  };
  useNumericRange: boolean;
  rangeStart: number;
  rangeEnd: number;
  zeroPad: boolean;
  maxResults?: number;
}

export interface MultiwordGeneratorOptions {
  wordsText: string;
  minWords: 2 | 3;
  maxWords: 2 | 3;
  separator: string;
  allowWordReuse: boolean;
  normalizeNFKD?: boolean;
  maxResults: number;
}

const LEET_MAP: Record<string, string> = {
  a: '4',
  e: '3',
  i: '1',
  o: '0',
  s: '5',
  t: '7',
};

function toTitleCase(input: string): string {
  return input
    .split(/(\s|-|_)/)
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1).toLowerCase() : part))
    .join('');
}

function toLeetBasic(input: string): string {
  return input
    .split('')
    .map((ch) => LEET_MAP[ch.toLowerCase()] ?? ch)
    .join('');
}

function parseLines(raw: string, keepEmpty = false): string[] {
  const lines = raw.split(/\r?\n/).map((l) => l.replace(/\r$/, ''));
  const filtered = lines.filter((l) => l.length > 0);
  if (keepEmpty && filtered.length === 0) return [''];
  return filtered;
}

export function applyCaseMutations(
  words: string[],
  cases: WordlistBuilderOptions['cases'],
): string[] {
  const out = new Set<string>();
  for (const w of words) {
    if (cases.original) out.add(w);
    if (cases.lower) out.add(w.toLowerCase());
    if (cases.title) out.add(toTitleCase(w));
    if (cases.upper) out.add(w.toUpperCase());
    if (cases.leet) out.add(toLeetBasic(w));
  }
  return Array.from(out);
}

/**
 * Controlled multiword candidate generator supporting 2-word and 3-word combinations,
 * exact spacing (separator and source token whitespace preserved verbatim),
 * strict deduplication, and accurate candidate-limit truncation reporting.
 */
export function generateMultiwordCombinations(options: MultiwordGeneratorOptions): {
  candidates: string[];
  uniqueWordCount: number;
  estimatedTotal: number;
  truncated: boolean;
} {
  // Preserve intentional leading, trailing, and internal whitespace; strip only CR from CRLF.
  const rawWords = options.wordsText
    .split(/\r?\n/)
    .map((w) => w.replace(/\r$/, ''))
    .filter((w) => w.length > 0);

  const uniqueWords: string[] = [];
  const seenWords = new Set<string>();
  for (const raw of rawWords) {
    const normalized = options.normalizeNFKD === false ? raw : raw.normalize('NFKD');
    if (!seenWords.has(normalized)) {
      seenWords.add(normalized);
      uniqueWords.push(normalized);
    }
  }

  const n = uniqueWords.length;
  if (n === 0) {
    return { candidates: [], uniqueWordCount: 0, estimatedTotal: 0, truncated: false };
  }

  const minW = Math.min(options.minWords, options.maxWords);
  const maxW = Math.max(options.minWords, options.maxWords);
  const limit = Math.max(1, Math.min(200000, Math.floor(options.maxResults)));
  const sep = options.separator;

  let estimatedTotal = 0;
  for (let len = minW; len <= maxW; len++) {
    if (options.allowWordReuse) {
      estimatedTotal += n ** len;
    } else if (n >= len) {
      let perms = 1;
      for (let k = 0; k < len; k++) perms *= n - k;
      estimatedTotal += perms;
    }
  }

  const results = new Set<string>();
  let truncated = false;

  const tryAdd = (candidate: string): boolean => {
    if (results.has(candidate)) return true;
    if (results.size >= limit) {
      truncated = true;
      return false;
    }
    results.add(candidate);
    return true;
  };

  if (minW <= 2 && maxW >= 2) {
    outer2: for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (!options.allowWordReuse && i === j) continue;
        if (!tryAdd(`${uniqueWords[i]}${sep}${uniqueWords[j]}`)) {
          break outer2;
        }
      }
    }
  }

  if (!truncated && minW <= 3 && maxW >= 3) {
    outer3: for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (!options.allowWordReuse && i === j) continue;
        for (let k = 0; k < n; k++) {
          if (!options.allowWordReuse && (k === i || k === j)) continue;
          if (!tryAdd(`${uniqueWords[i]}${sep}${uniqueWords[j]}${sep}${uniqueWords[k]}`)) {
            break outer3;
          }
        }
      }
    }
  }

  return {
    candidates: Array.from(results),
    uniqueWordCount: n,
    estimatedTotal,
    truncated,
  };
}

export function generateWordlist(options: WordlistBuilderOptions): {
  candidates: string[];
  truncated: boolean;
  estimatedTotal: number;
} {
  const maxResults = Math.max(1, Math.min(200000, Math.floor(options.maxResults ?? 100000)));
  const bases = parseLines(options.baseWordsText);
  if (bases.length === 0) {
    return { candidates: [], truncated: false, estimatedTotal: 0 };
  }

  const rawPrefixes = parseLines(options.prefixesText);
  const prefixes = rawPrefixes.length > 0 ? ['', ...rawPrefixes] : [''];

  const rawSuffixes = parseLines(options.suffixesText);
  const suffixes = rawSuffixes.length > 0 ? ['', ...rawSuffixes] : [''];

  const numbers: string[] = [''];
  if (options.useNumericRange) {
    const start = Math.max(0, Math.min(99999, Math.floor(options.rangeStart)));
    const end = Math.max(start, Math.min(start + 2000, Math.floor(options.rangeEnd)));
    const width = String(end).length;
    for (let n = start; n <= end; n++) {
      numbers.push(options.zeroPad ? String(n).padStart(width, '0') : String(n));
    }
  }

  const mutatedBases = applyCaseMutations(bases, options.cases);
  const estimatedTotal = mutatedBases.length * prefixes.length * suffixes.length * numbers.length;

  const set = new Set<string>();
  const sep = options.separator;
  let truncated = false;

  outer: for (const base of mutatedBases) {
    for (const pre of prefixes) {
      for (const suf of suffixes) {
        for (const num of numbers) {
          const left = pre ? `${pre}${sep}${base}` : base;
          const withSuf = suf ? `${left}${sep}${suf}` : left;
          const candidate = (num ? `${withSuf}${num}` : withSuf).normalize('NFKD');
          if (set.has(candidate)) continue;
          if (set.size >= maxResults) {
            truncated = true;
            break outer;
          }
          set.add(candidate);
        }
      }
    }
  }

  return {
    candidates: Array.from(set),
    truncated,
    estimatedTotal,
  };
}

export function buildPythonRunnerScript(params: {
  mnemonic: string;
  targets: string[];
  standards: AddressStandard[];
  account: number;
  change: number;
  startIndex?: number;
  addressCount: number;
}): string {
  const safeMnemonic = params.mnemonic
    .normalize('NFKD')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
  const targetsList = params.targets.map((t) => `    "${t.trim()}"`).join(',\n');
  const standardsList = params.standards.map((s) => `"${s}"`).join(', ');
  const startIndex = Math.max(0, Math.floor(params.startIndex ?? 0));

  return `#!/usr/bin/env python3
"""
Bitimage / BIP-39 Passphrase Dictionary Tester
Generated by Bitimage Workbench for local multi-core execution.
Private keys and WIF values are intentionally never printed or logged.

Requirements:
    pip install bip-utils

Usage:
    python3 bip39_search.py wordlist.txt
    python3 bip39_search.py wordlist.txt --workers 8 --start-index 0 --count 5
"""

import argparse
import sys
import time
import unicodedata
from concurrent.futures import ProcessPoolExecutor, as_completed
from bip_utils import (
    Bip39SeedGenerator,
    Bip44, Bip44Coins, Bip44Changes,
    Bip49, Bip49Coins,
    Bip84, Bip84Coins,
)

MNEMONIC = unicodedata.normalize("NFKD", "${safeMnemonic}")
TARGET_ADDRESSES = {
${targetsList}
}
STANDARDS = [${standardsList}]
ACCOUNT = ${params.account}
CHANGE = ${params.change}
DEFAULT_START_INDEX = ${startIndex}
DEFAULT_ADDRESS_COUNT = ${params.addressCount}


def check_chunk(
    candidates: list[str],
    start_index: int,
    address_count: int,
) -> dict | None:
    targets_lower = {t.lower() for t in TARGET_ADDRESSES}
    change_enum = Bip44Changes.CHAIN_EXT if CHANGE == 0 else Bip44Changes.CHAIN_INT

    for raw_passphrase in candidates:
        passphrase = unicodedata.normalize("NFKD", raw_passphrase)
        seed_bytes = Bip39SeedGenerator(MNEMONIC).Generate(passphrase)

        for std in STANDARDS:
            if std == "bip84":
                ctx = Bip84.FromSeed(seed_bytes, Bip84Coins.BITCOIN)
                purpose = 84
            elif std == "bip49":
                ctx = Bip49.FromSeed(seed_bytes, Bip49Coins.BITCOIN)
                purpose = 49
            else:
                ctx = Bip44.FromSeed(seed_bytes, Bip44Coins.BITCOIN)
                purpose = 44

            acct = ctx.Purpose().Coin().Account(ACCOUNT).Change(change_enum)
            for offset in range(address_count):
                idx = start_index + offset
                node = acct.AddressIndex(idx)
                addr = node.PublicKey().ToAddress()
                if addr.lower() in targets_lower:
                    return {
                        "passphrase": raw_passphrase,
                        "standard": std,
                        "path": f"m/{purpose}'/0'/{ACCOUNT}'/{CHANGE}/{idx}",
                        "address": addr,
                    }
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Test BIP-39 passphrases against target Bitcoin addresses.")
    parser.add_argument("wordlist", help="Path to UTF-8 text wordlist (one passphrase per line)")
    parser.add_argument("--workers", type=int, default=4, help="Parallel worker processes")
    parser.add_argument("--chunk-size", type=int, default=250, help="Candidates per batch")
    parser.add_argument("--start-index", type=int, default=DEFAULT_START_INDEX, help="Starting address index")
    parser.add_argument("--count", type=int, default=DEFAULT_ADDRESS_COUNT, help="Number of addresses per passphrase")
    args = parser.parse_args()

    with open(args.wordlist, "r", encoding="utf-8", errors="ignore") as f:
        words = [line.rstrip("\\r\\n") for line in f]

    total = len(words)
    if total == 0:
        print("Wordlist is empty.")
        sys.exit(1)

    chunks = [words[i : i + args.chunk_size] for i in range(0, total, args.chunk_size)]
    print(f"Testing {total:,} passphrases across {args.workers} workers (indexes {args.start_index}..{args.start_index + args.count - 1})...")
    t0 = time.time()
    checked = 0

    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        futures = {
            pool.submit(check_chunk, chunk, args.start_index, args.count): len(chunk)
            for chunk in chunks
        }
        for future in as_completed(futures):
            checked += futures[future]
            result = future.result()
            elapsed = max(time.time() - t0, 1e-6)
            rate = checked / elapsed
            print(f"\\rChecked {checked:,}/{total:,} ({rate:,.1f} keys/s)", end="", flush=True)

            if result:
                print("\\n\\nMATCH FOUND")
                print(f"Passphrase : {result['passphrase']!r}")
                print(f"Standard   : {result['standard'].upper()}")
                print(f"Path       : {result['path']}")
                print(f"Address    : {result['address']}")
                print("Note       : Private keys and WIF values are never printed by this script.")
                pool.shutdown(wait=False, cancel_futures=True)
                return

    print(f"\\nFinished {total:,} candidates in {time.time() - t0:.2f}s. No match found.")


if __name__ == "__main__":
    main()
`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
