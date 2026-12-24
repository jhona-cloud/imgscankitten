import { useMemo, useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import { downloadTextFile, generateWordlist, type WordlistBuilderOptions } from '../lib/generators';

interface WordlistBuilderViewProps {
  onSendToSearch: (candidates: string[]) => void;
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

export function WordlistBuilderView({ onSendToSearch }: WordlistBuilderViewProps) {
  const [options, setOptions] = useState<WordlistBuilderOptions>({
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

  const result = useMemo(() => generateWordlist(options), [options]);
  const preview = useMemo(() => result.candidates.slice(0, 60), [result.candidates]);

  const toggleCase = (key: keyof WordlistBuilderOptions['cases']) => {
    setOptions((prev) => ({
      ...prev,
      cases: { ...prev.cases, [key]: !prev.cases[key] },
    }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Builder Rules */}
      <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Mutation Rules</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Combine base words, affixes, case variants, and numeric tails into a deduplicated wordlist.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="wl-base" className="block text-xs font-medium text-slate-600 mb-1.5">
              Base Words (one per line)
            </label>
            <textarea
              id="wl-base"
              rows={5}
              value={options.baseWordsText}
              onChange={(e) => setOptions((prev) => ({ ...prev, baseWordsText: e.target.value }))}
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
                value={options.prefixesText}
                onChange={(e) => setOptions((prev) => ({ ...prev, prefixesText: e.target.value }))}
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
                value={options.suffixesText}
                onChange={(e) => setOptions((prev) => ({ ...prev, suffixesText: e.target.value }))}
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
                value={options.separator}
                onChange={(e) => setOptions((prev) => ({ ...prev, separator: e.target.value }))}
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
                      checked={options.cases[key]}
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
                checked={options.useNumericRange}
                onChange={(e) => setOptions((prev) => ({ ...prev, useNumericRange: e.target.checked }))}
                className="rounded border-slate-300 accent-[#C2410C]"
              />
              <span>Append numeric range suffix</span>
            </label>

            {options.useNumericRange ? (
              <div className="grid grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Start</label>
                  <input
                    type="number"
                    min={0}
                    max={99999}
                    value={options.rangeStart}
                    onChange={(e) =>
                      setOptions((prev) => ({ ...prev, rangeStart: Math.max(0, Number(e.target.value) || 0) }))
                    }
                    className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 focus:border-[#C2410C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">End</label>
                  <input
                    type="number"
                    min={options.rangeStart}
                    max={options.rangeStart + 2000}
                    value={options.rangeEnd}
                    onChange={(e) =>
                      setOptions((prev) => ({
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
                    checked={options.zeroPad}
                    onChange={(e) => setOptions((prev) => ({ ...prev, zeroPad: e.target.checked }))}
                    className="rounded border-slate-300 accent-[#C2410C]"
                  />
                  <span>Zero-pad</span>
                </label>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Output Preview */}
      <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">Generated Candidates</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {result.candidates.length.toLocaleString()} unique passphrases
              {result.truncated ? ` (capped at 100,000 of ${result.estimatedTotal.toLocaleString()})` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={result.candidates.length === 0}
              onClick={() => downloadTextFile('bitimage-wordlist.txt', result.candidates.join('\n'))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export .txt
            </button>
            <button
              type="button"
              disabled={result.candidates.length === 0}
              onClick={() => onSendToSearch(result.candidates)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C2410C] rounded-lg hover:bg-[#9A3412] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Send to Search
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {preview.length === 0 ? (
          <div className="border-t border-slate-200 pt-10 pb-8 text-center text-sm text-slate-500">
            Add at least one base word to preview generated candidates.
          </div>
        ) : (
          <div className="border border-slate-200 rounded-lg bg-slate-50/70 p-4 max-h-[420px] overflow-y-auto">
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-xs text-slate-800">
              {preview.map((item, idx) => (
                <li key={`${item}-${idx}`} className="truncate flex items-center gap-2">
                  <span className="text-slate-400 text-[11px] tabular-nums w-5 text-right shrink-0">
                    {idx + 1}
                  </span>
                  <span className="truncate">{item}</span>
                </li>
              ))}
            </ul>
            {result.candidates.length > preview.length ? (
              <p className="text-xs text-slate-500 mt-4 pt-3 border-t border-slate-200 tabular-nums">
                Showing first {preview.length} of {result.candidates.length.toLocaleString()} candidates. Export or
                send to search to use the full list.
              </p>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
