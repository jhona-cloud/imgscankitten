import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Download, Play, RotateCcw } from 'lucide-react';
import {
  downloadTextFile,
  generateMultiwordCombinations,
  generateThematicThreeWordCombinations,
  generateWordlist,
  THEMATIC_JOIN_STYLES,
  THEMATIC_VOCABULARY,
  type MultiwordGeneratorOptions,
  type ThematicJoinStyle,
  type ThematicThreeWordOptions,
  type WordlistBuilderOptions,
} from '../lib/generators';

interface WordlistBuilderViewProps {
  onSendToSearch: (
    candidates: string[],
    options?: { exactMode?: boolean; autoStart?: boolean },
  ) => void;
}

const DEFAULT_BASE_WORDS = `kitten
kitty
cat
cats
bitimage
bitcoin
satoshi`;

const DEFAULT_SUFFIXES = `!
2019
2020
123`;

const DEFAULT_THEMATIC_WORDS = THEMATIC_VOCABULARY.join('\n');

const ALL_THEMATIC_STYLES: ThematicJoinStyle[] = THEMATIC_JOIN_STYLES.map((s) => s.id);

export function WordlistBuilderView({ onSendToSearch }: WordlistBuilderViewProps) {
  const [mode, setMode] = useState<'thematic' | 'multiword' | 'affix'>('thematic');

  const [thematicOptions, setThematicOptions] = useState<ThematicThreeWordOptions>({
    wordsText: DEFAULT_THEMATIC_WORDS,
    styles: [...ALL_THEMATIC_STYLES],
    includeReversed: true,
    allowWordReuse: false,
    normalizeNFKD: true,
    maxResults: 50000,
  });

  const [affixOptions, setAffixOptions] = useState<WordlistBuilderOptions>({
    baseWordsText: DEFAULT_BASE_WORDS,
    prefixesText: '',
    suffixesText: DEFAULT_SUFFIXES,
    separator: '',
    cases: {
      original: true,
      lower: true,
      title: true,
      upper: false,
      leet: false,
    },
    useNumericRange: false,
    rangeStart: 0,
    rangeEnd: 99,
    zeroPad: true,
    maxResults: 100000,
  });

  const [multiOptions, setMultiOptions] = useState<MultiwordGeneratorOptions>({
    wordsText: DEFAULT_BASE_WORDS,
    minWords: 2,
    maxWords: 3,
    separator: ' ',
    allowWordReuse: false,
    normalizeNFKD: true,
    maxResults: 10000,
  });

  const thematicResult = useMemo(
    () => generateThematicThreeWordCombinations(thematicOptions),
    [thematicOptions],
  );
  const affixResult = useMemo(() => generateWordlist(affixOptions), [affixOptions]);
  const multiResult = useMemo(() => generateMultiwordCombinations(multiOptions), [multiOptions]);
  const activeResult =
    mode === 'thematic' ? thematicResult : mode === 'multiword' ? multiResult : affixResult;
  const preview = useMemo(() => activeResult.candidates.slice(0, 60), [activeResult.candidates]);

  const toggleCase = (key: keyof WordlistBuilderOptions['cases']) => {
    setAffixOptions((prev) => ({
      ...prev,
      cases: { ...prev.cases, [key]: !prev.cases[key] },
    }));
  };

  const toggleThematicStyle = (styleId: ThematicJoinStyle) => {
    setThematicOptions((prev) => ({
      ...prev,
      styles: prev.styles.includes(styleId)
        ? prev.styles.filter((s) => s !== styleId)
        : [...prev.styles, styleId],
    }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Builder Rules */}
      <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              {mode === 'thematic'
                ? 'Three-Word Thematic Passphrase Generator'
                : mode === 'multiword'
                  ? 'Multiword Combinations'
                  : 'Mutation Rules'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'thematic'
                ? 'Ordered 3-word combinations from the curated 35-word puzzle vocabulary with exact spacing, NFKD normalization, and strict deduplication.'
                : mode === 'multiword'
                  ? 'Generate deduplicated 2-word and 3-word phrases with exact spacing and a strict cap.'
                  : 'Combine base words, affixes, case variants, and numeric tails into a deduplicated wordlist.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'thematic'}
              onClick={() => setMode('thematic')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'thematic'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Three-Word Thematic
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'multiword'}
              onClick={() => setMode('multiword')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'multiword'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Multiword Combos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'affix'}
              onClick={() => setMode('affix')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'affix'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Affix Rules
            </button>
          </div>
        </div>

        {mode === 'thematic' ? (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label htmlFor="th-words" className="text-xs font-medium text-slate-600">
                  Curated vocabulary (one per line · {thematicResult.uniqueWordCount} unique)
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setThematicOptions((prev) => ({ ...prev, wordsText: DEFAULT_THEMATIC_WORDS }))
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset 35 curated words
                </button>
              </div>
              <textarea
                id="th-words"
                rows={7}
                value={thematicOptions.wordsText}
                onChange={(e) =>
                  setThematicOptions((prev) => ({ ...prev, wordsText: e.target.value }))
                }
                spellCheck={false}
                className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Leading, trailing, and internal spaces are preserved verbatim. NFKD normalization is applied.
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">
                  Joining styles ({thematicOptions.styles.length} of 6 selected)
                </span>
                <div className="flex items-center gap-3 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setThematicOptions((prev) => ({ ...prev, styles: [...ALL_THEMATIC_STYLES] }))
                    }
                    className="font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setThematicOptions((prev) => ({ ...prev, styles: ['space'] }))}
                    className="font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Space only
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {THEMATIC_JOIN_STYLES.map((style) => (
                  <label
                    key={style.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 hover:bg-slate-50 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={thematicOptions.styles.includes(style.id)}
                      onChange={() => toggleThematicStyle(style.id)}
                      className="mt-0.5 rounded border-slate-300 accent-[#C2410C]"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-slate-900">{style.label}</span>
                      <span className="block font-mono text-[11px] text-slate-500 truncate">
                        {style.example}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label htmlFor="th-limit" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Candidate limit (max 500,000)
                </label>
                <input
                  id="th-limit"
                  type="number"
                  min={1}
                  max={500000}
                  value={thematicOptions.maxResults}
                  onChange={(e) =>
                    setThematicOptions((prev) => ({
                      ...prev,
                      maxResults: Math.max(1, Math.min(500000, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setThematicOptions((prev) => ({ ...prev, maxResults: 50000 }))}
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  50k cap
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setThematicOptions((prev) => ({
                      ...prev,
                      maxResults: Math.min(500000, Math.max(prev.maxResults, thematicResult.estimatedTotal || 250000)),
                    }))
                  }
                  className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Fit all
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={thematicOptions.includeReversed}
                  onChange={(e) =>
                    setThematicOptions((prev) => ({ ...prev, includeReversed: e.target.checked }))
                  }
                  className="rounded border-slate-300 accent-[#C2410C]"
                />
                <span>Include reversed word orders (e.g. photo kitten bitcoin)</span>
              </label>
              <label className="inline-flex items-center gap-2 font-medium cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(thematicOptions.allowWordReuse)}
                  onChange={(e) =>
                    setThematicOptions((prev) => ({ ...prev, allowWordReuse: e.target.checked }))
                  }
                  className="rounded border-slate-300 accent-[#C2410C]"
                />
                <span>Allow repeating the same word</span>
              </label>
            </div>
          </div>
        ) : mode === 'multiword' ? (
          <div className="space-y-4">
            <div>
              <label htmlFor="mw-words" className="block text-xs font-medium text-slate-600 mb-1.5">
                Words to combine (one per line · {multiResult.uniqueWordCount} unique)
              </label>
              <textarea
                id="mw-words"
                rows={6}
                value={multiOptions.wordsText}
                onChange={(e) => setMultiOptions((prev) => ({ ...prev, wordsText: e.target.value }))}
                spellCheck={false}
                className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mw-length" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Combination length
                </label>
                <select
                  id="mw-length"
                  value={`${multiOptions.minWords}-${multiOptions.maxWords}`}
                  onChange={(e) => {
                    const [minV, maxV] = e.target.value.split('-').map(Number) as [2 | 3, 2 | 3];
                    setMultiOptions((prev) => ({ ...prev, minWords: minV, maxWords: maxV }));
                  }}
                  className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                >
                  <option value="2-2">2-word combinations only</option>
                  <option value="3-3">3-word combinations only</option>
                  <option value="2-3">2-word and 3-word combinations</option>
                </select>
              </div>

              <div>
                <label htmlFor="mw-limit" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Candidate limit (max 200,000)
                </label>
                <input
                  id="mw-limit"
                  type="number"
                  min={1}
                  max={200000}
                  value={multiOptions.maxResults}
                  onChange={(e) =>
                    setMultiOptions((prev) => ({
                      ...prev,
                      maxResults: Math.max(1, Math.min(200000, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="mw-sep-preset" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Spacing preset
                </label>
                <select
                  id="mw-sep-preset"
                  value={[' ', '  ', '', '-', '_', '.'].includes(multiOptions.separator) ? multiOptions.separator : 'custom'}
                  onChange={(e) => {
                    if (e.target.value !== 'custom') {
                      setMultiOptions((prev) => ({ ...prev, separator: e.target.value }));
                    }
                  }}
                  className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                >
                  <option value=" ">Single space (&quot; &quot;)</option>
                  <option value="  ">Double space (&quot;  &quot;)</option>
                  <option value="">No space (&quot;&quot;)</option>
                  <option value="-">Hyphen (-)</option>
                  <option value="_">Underscore (_)</option>
                  <option value=".">Period (.)</option>
                  <option value="custom">Custom exact spacing</option>
                </select>
              </div>
              <div>
                <label htmlFor="mw-sep-exact" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Exact separator (preserved verbatim)
                </label>
                <input
                  id="mw-sep-exact"
                  type="text"
                  value={multiOptions.separator}
                  onChange={(e) => setMultiOptions((prev) => ({ ...prev, separator: e.target.value }))}
                  placeholder="e.g. single space"
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={multiOptions.allowWordReuse}
                onChange={(e) => setMultiOptions((prev) => ({ ...prev, allowWordReuse: e.target.checked }))}
                className="rounded border-slate-300 accent-[#C2410C]"
              />
              <span>Allow repeating the same word (e.g. kitten kitten)</span>
            </label>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label htmlFor="wl-base" className="block text-xs font-medium text-slate-600 mb-1.5">
                Base Words (one per line)
              </label>
              <textarea
                id="wl-base"
                rows={5}
                value={affixOptions.baseWordsText}
                onChange={(e) => setAffixOptions((prev) => ({ ...prev, baseWordsText: e.target.value }))}
                spellCheck={false}
                className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wl-pre" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Optional Prefixes (one per line)
                </label>
                <textarea
                  id="wl-pre"
                  rows={4}
                  value={affixOptions.prefixesText}
                  onChange={(e) => setAffixOptions((prev) => ({ ...prev, prefixesText: e.target.value }))}
                  placeholder={'the\nmy\ncute'}
                  spellCheck={false}
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="wl-suf" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Optional Suffixes (one per line)
                </label>
                <textarea
                  id="wl-suf"
                  rows={4}
                  value={affixOptions.suffixesText}
                  onChange={(e) => setAffixOptions((prev) => ({ ...prev, suffixesText: e.target.value }))}
                  placeholder={'!\n2019\n123'}
                  spellCheck={false}
                  className="w-full px-3.5 py-2.5 text-sm font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:border-[#C2410C] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label htmlFor="wl-sep" className="block text-xs font-medium text-slate-600 mb-1.5">
                  Join Separator
                </label>
                <select
                  id="wl-sep"
                  value={affixOptions.separator}
                  onChange={(e) => setAffixOptions((prev) => ({ ...prev, separator: e.target.value }))}
                  className="w-full h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                >
                  <option value="">None (concatenate)</option>
                  <option value=" ">Space (&quot; &quot;)</option>
                  <option value="-">Hyphen (-)</option>
                  <option value="_">Underscore (_)</option>
                  <option value=".">Period (.)</option>
                </select>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-600 mb-1.5">Case Variants</span>
                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1.5 text-xs text-slate-700">
                  {(
                    [
                      ['original', 'Original'],
                      ['lower', 'lower'],
                      ['title', 'Title'],
                      ['upper', 'UPPER'],
                      ['leet', 'l33t'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={affixOptions.cases[key]}
                        onChange={() => toggleCase(key)}
                        className="rounded border-slate-300 accent-[#C2410C]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={affixOptions.useNumericRange}
                  onChange={(e) =>
                    setAffixOptions((prev) => ({ ...prev, useNumericRange: e.target.checked }))
                  }
                  className="rounded border-slate-300 accent-[#C2410C]"
                />
                <span>Append numeric range suffix</span>
              </label>

              {affixOptions.useNumericRange ? (
                <div className="grid grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Start</label>
                    <input
                      type="number"
                      min={0}
                      max={99999}
                      value={affixOptions.rangeStart}
                      onChange={(e) =>
                        setAffixOptions((prev) => ({
                          ...prev,
                          rangeStart: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">End</label>
                    <input
                      type="number"
                      min={affixOptions.rangeStart}
                      max={affixOptions.rangeStart + 2000}
                      value={affixOptions.rangeEnd}
                      onChange={(e) =>
                        setAffixOptions((prev) => ({
                          ...prev,
                          rangeEnd: Math.max(prev.rangeStart, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                    />
                  </div>
                  <label className="inline-flex items-center gap-1.5 h-9 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={affixOptions.zeroPad}
                      onChange={(e) => setAffixOptions((prev) => ({ ...prev, zeroPad: e.target.checked }))}
                      className="rounded border-slate-300 accent-[#C2410C]"
                    />
                    <span>Zero-pad</span>
                  </label>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {/* Output Preview */}
      <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Generated Candidates</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {activeResult.candidates.length.toLocaleString()} unique passphrases
              {mode === 'thematic' && thematicResult.duplicatesRemoved > 0
                ? ` · ${thematicResult.duplicatesRemoved.toLocaleString()} duplicates removed`
                : ''}
              {activeResult.truncated
                ? ` (limit reached: ${activeResult.candidates.length.toLocaleString()} of ${activeResult.estimatedTotal.toLocaleString()})`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={activeResult.candidates.length === 0}
              onClick={() =>
                downloadTextFile(
                  mode === 'thematic' ? 'three-word-thematic-wordlist.txt' : 'bitimage-wordlist.txt',
                  activeResult.candidates.join('\n'),
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export .txt
            </button>
            <button
              type="button"
              disabled={activeResult.candidates.length === 0}
              onClick={() =>
                onSendToSearch(activeResult.candidates, {
                  exactMode: mode === 'thematic',
                  autoStart: false,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Send to Search
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {mode === 'thematic' ? (
              <button
                type="button"
                disabled={activeResult.candidates.length === 0}
                onClick={() =>
                  onSendToSearch(activeResult.candidates, {
                    exactMode: true,
                    autoStart: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Run in Scanner
              </button>
            ) : null}
          </div>
        </div>

        {activeResult.truncated ? (
          <div
            role="alert"
            className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">
                Candidate-generation limit reached ({activeResult.candidates.length.toLocaleString()} of{' '}
                {activeResult.estimatedTotal.toLocaleString()} generated)
              </p>
              <p className="text-amber-900/90">
                No candidates were silently dropped. Increase the candidate limit or select fewer joining styles to
                generate the full set.
              </p>
            </div>
          </div>
        ) : null}

        {preview.length === 0 ? (
          <div className="border-t border-slate-200 pt-10 pb-8 text-center text-sm text-slate-500">
            Add at least one word to preview generated candidates.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg bg-slate-50/70 p-4 max-h-[420px] overflow-y-auto">
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-xs text-slate-800">
              {preview.map((item, idx) => (
                <li key={`${item}-${idx}`} className="truncate flex items-center gap-2">
                  <span className="text-slate-400 text-[11px] tabular-nums w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  <span className="truncate whitespace-pre">{item}</span>
                </li>
              ))}
            </ul>
            {activeResult.candidates.length > preview.length ? (
              <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-200 tabular-nums">
                Showing first {preview.length} of {activeResult.candidates.length.toLocaleString()} candidates. Export or
                send to search to use the full list.
              </p>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
