import type { WsFile } from './workfs';

export interface IndexedFile {
  path: string;
  language: string;
  lines: number;
  imports: string[];
  exports: string[];
  symbols: CodeSymbol[];
}

export interface CodeSymbol {
  name: string;
  kind: 'function' | 'class' | 'const' | 'method' | 'type';
  line: number;
}

export interface SearchHit {
  path: string;
  line: number;
  symbol?: string;
  excerpt: string;
  score: number;
}

export interface WorkspaceIndex {
  files: IndexedFile[];
  dependencies: { from: string; to: string; external: boolean }[];
  generatedAt: number;
}

const workspaceContents = new WeakMap<WorkspaceIndex, Map<string, string[]>>();

function normalizePath(path: string): string {
  return path.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').replace(/^\/+/, '');
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values));
}

function globRegex(pattern: string): RegExp {
  let source = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          source += '(?:.*/)?';
          i += 2;
        } else {
          source += '.*';
          i += 1;
        }
      } else {
        source += '[^/]*';
      }
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
    }
  }
  return new RegExp(source);
}

export function parseIgnoreRules(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

export function isIgnored(path: string, rules: string): boolean {
  const cleanPath = normalizePath(path);
  let ignored = false;
  for (const rawRule of parseIgnoreRules(rules)) {
    let rule = rawRule.replace(/\\/g, '/');
    const negated = rule.startsWith('!');
    if (negated) rule = rule.slice(1);
    const anchored = rule.startsWith('/');
    const directory = rule.endsWith('/');
    rule = rule.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!rule) continue;
    const expression = globRegex(rule);
    const source = expression.source;
    const matcher = anchored || rule.includes('/')
      ? new RegExp(`^${source}${directory ? '/' : '(?:$|/)'}`)
      : new RegExp(`(?:^|/)${source}${directory ? '/' : '(?:$|/)'}`);
    if (matcher.test(cleanPath)) ignored = !negated;
  }
  return ignored;
}

function languageOf(path: string): string {
  const extension = path.includes('.') ? path.split('.').pop()!.toLowerCase() : '';
  if (extension === 'js' || extension === 'mjs' || extension === 'cjs') return 'javascript';
  if (extension === 'jsx') return 'jsx';
  if (extension === 'ts' || extension === 'mts' || extension === 'cts') return 'typescript';
  if (extension === 'tsx') return 'tsx';
  if (extension === 'htm' || extension === 'html') return 'html';
  if (extension === 'css') return 'css';
  if (extension === 'json') return 'json';
  if (extension === 'svg') return 'svg';
  return 'text';
}

function blankCharacter(char: string): string {
  return char === '\n' || char === '\r' ? char : ' ';
}

function maskJavaScript(source: string, hideStrings: boolean): string {
  const output = source.split('');
  let state: 'code' | 'single' | 'double' | 'template' | 'line-comment' | 'block-comment' = 'code';
  const blank = (index: number) => {
    output[index] = blankCharacter(output[index]);
  };
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (state === 'line-comment') {
      blank(i);
      if (char === '\n') state = 'code';
      continue;
    }
    if (state === 'block-comment') {
      blank(i);
      if (char === '*' && next === '/') {
        blank(i + 1);
        i += 1;
        state = 'code';
      }
      continue;
    }
    if (state !== 'code') {
      if (hideStrings) blank(i);
      if (char === '\\') {
        if (hideStrings && next !== undefined) blank(i + 1);
        i += 1;
      } else if (
        (state === 'single' && char === "'") ||
        (state === 'double' && char === '"') ||
        (state === 'template' && char === '`')
      ) {
        state = 'code';
      }
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      state = char === "'" ? 'single' : char === '"' ? 'double' : 'template';
      if (hideStrings) blank(i);
    } else if (char === '/' && next === '/') {
      blank(i);
      blank(i + 1);
      i += 1;
      state = 'line-comment';
    } else if (char === '/' && next === '*') {
      blank(i);
      blank(i + 1);
      i += 1;
      state = 'block-comment';
    }
  }
  return output.join('');
}

function maskCssComments(source: string): string {
  const output = source.split('');
  let quote = '';
  let comment = false;
  const blank = (index: number) => {
    output[index] = blankCharacter(output[index]);
  };
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (comment) {
      blank(i);
      if (char === '*' && source[i + 1] === '/') {
        blank(i + 1);
        i += 1;
        comment = false;
      }
    } else if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '/' && source[i + 1] === '*') {
      blank(i);
      blank(i + 1);
      i += 1;
      comment = true;
    }
  }
  return output.join('');
}

function maskHtmlComments(source: string): string {
  return source.replace(/<!--[\s\S]*?-->/g, (comment) => comment.split('').map(blankCharacter).join(''));
}

function lineLocator(source: string): (index: number) => number {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return (index: number) => {
    let low = 0;
    let high = starts.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= index) low = middle + 1;
      else high = middle - 1;
    }
    return high + 1;
  };
}

function sourceLine(source: string, index: number): string {
  const start = source.lastIndexOf('\n', index - 1) + 1;
  const end = source.indexOf('\n', index);
  return source.slice(start, end === -1 ? source.length : end);
}

function splitCssSelectors(selector: string): string[] {
  const result: string[] = [];
  let current = '';
  let depth = 0;
  let quote = '';
  for (let i = 0; i < selector.length; i += 1) {
    const char = selector[i];
    if (quote) {
      current += char;
      if (char === '\\') current += selector[++i] || '';
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if (char === '(' || char === '[') {
      depth += 1;
      current += char;
    } else if (char === ')' || char === ']') {
      depth = Math.max(0, depth - 1);
      current += char;
    } else if (char === ',' && depth === 0) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result.filter(Boolean);
}

function javascriptSymbols(source: string): CodeSymbol[] {
  const code = maskJavaScript(source, true);
  const lineAt = lineLocator(code);
  const symbols: CodeSymbol[] = [];
  const add = (name: string, kind: CodeSymbol['kind'], index: number) => {
    symbols.push({ name, kind, line: lineAt(index) });
  };
  let match: RegExpExecArray | null;
  const declarations = /\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g;
  while ((match = declarations.exec(code))) add(match[1], 'function', match.index);
  const classes = /\bclass\s+([A-Za-z_$][\w$]*)/g;
  while ((match = classes.exec(code))) add(match[1], 'class', match.index);
  const variables = /\b(?:const|let)\s+([A-Za-z_$][\w$]*)/g;
  while ((match = variables.exec(code))) add(match[1], 'const', match.index);
  const types = /\b(?:type|interface)\s+([A-Za-z_$][\w$]*)/g;
  while ((match = types.exec(code))) add(match[1], 'type', match.index);
  const methods = /(?:^|[{};,])\s*(?:async\s+)?(?:static\s+)?([A-Za-z_$][\w$]*)\s*\([^(){}\n]*\)\s*(?::[^{}\n]+)?\s*\{/gm;
  while ((match = methods.exec(code))) {
    if (!/^(?:if|for|while|switch|catch|with|function)$/.test(match[1])) add(match[1], 'method', match.index + match[0].indexOf(match[1]));
  }
  return symbols
    .filter((symbol, index, all) => all.findIndex((item) => item.name === symbol.name && item.kind === symbol.kind && item.line === symbol.line) === index)
    .sort((a, b) => a.line - b.line || compareText(a.name, b.name) || compareText(a.kind, b.kind));
}

function javascriptImports(source: string): string[] {
  const visible = maskJavaScript(source, false);
  const code = maskJavaScript(source, true);
  const found: { index: number; value: string }[] = [];
  const patterns = [
    /\bimport\s+[^;]{0,500}?\bfrom\s*(['"])([^'"\r\n]+)\1/g,
    /\bimport\s*(['"])([^'"\r\n]+)\1/g,
    /\brequire\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
    /\bimport\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(visible))) {
      if (code[match.index] !== ' ') found.push({ index: match.index, value: match[2].trim() });
    }
  }
  return unique(found.sort((a, b) => a.index - b.index).map((item) => item.value));
}

function javascriptExports(source: string): string[] {
  const code = maskJavaScript(source, true);
  const exports: string[] = [];
  let match: RegExpExecArray | null;
  const named = /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function|class)\s*\*?\s*([A-Za-z_$][\w$]*)/g;
  while ((match = named.exec(code))) exports.push(match[1]);
  const variables = /\bexport\s+(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g;
  while ((match = variables.exec(code))) exports.push(match[1]);
  const types = /\bexport\s+(?:type|interface)\s+([A-Za-z_$][\w$]*)/g;
  while ((match = types.exec(code))) exports.push(match[1]);
  const lists = /\bexport\s*\{([^}]+)\}/g;
  while ((match = lists.exec(code))) {
    for (const item of match[1].split(',')) {
      const parts = item.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
      const name = (parts[1] || parts[0] || '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) exports.push(name);
    }
  }
  const defaultExpression = /\bexport\s+default\s+([A-Za-z_$][\w$]*)\s*;?/g;
  while ((match = defaultExpression.exec(code))) {
    if (!/^(?:function|class)$/.test(match[1])) exports.push(match[1]);
  }
  if (/\bexport\s+default\s+(?:async\s+)?(?:function|class)\s*[({]/.test(code)) exports.push('default');
  return unique(exports);
}

function htmlTags(source: string): { tag: string; index: number }[] {
  const visible = maskHtmlComments(source);
  const tags: { tag: string; index: number }[] = [];
  const pattern = /<\s*[A-Za-z][^>]*>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(visible))) tags.push({ tag: match[0], index: match.index });
  return tags;
}

function htmlAttribute(tag: string, name: string): { value: string; index: number } | null {
  const pattern = new RegExp(`(?:^|\\s)(?:xlink:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\u0060]+))`, 'i');
  const match = pattern.exec(tag);
  if (!match) return null;
  const value = (match[1] ?? match[2] ?? match[3] ?? '').trim();
  return { value, index: match.index + match[0].indexOf(value, match[0].indexOf('=') + 1) };
}

function htmlSymbols(source: string): CodeSymbol[] {
  const lineAt = lineLocator(source);
  const symbols: CodeSymbol[] = [];
  for (const item of htmlTags(source)) {
    const id = htmlAttribute(item.tag, 'id');
    if (id?.value) symbols.push({ name: id.value, kind: 'const', line: lineAt(item.index + id.index) });
  }
  return symbols.filter((symbol, index, all) => all.findIndex((item) => item.name === symbol.name && item.line === symbol.line) === index);
}

function htmlImports(source: string): string[] {
  const imports: string[] = [];
  for (const item of htmlTags(source)) {
    for (const attribute of ['href', 'src']) {
      const value = htmlAttribute(item.tag, attribute)?.value;
      if (value && !/^(?:#|data:|blob:|mailto:|tel:|javascript:)/i.test(value)) imports.push(value);
    }
  }
  return unique(imports);
}

function cssSymbols(source: string): CodeSymbol[] {
  const visible = maskCssComments(source);
  const lineAt = lineLocator(visible);
  const symbols: CodeSymbol[] = [];
  const blocks = /([^{}]+)\{/g;
  let match: RegExpExecArray | null;
  while ((match = blocks.exec(visible))) {
    const leading = match[1].length - match[1].trimStart().length;
    const selectorText = match[1].trim();
    if (!selectorText || selectorText.startsWith('@') || selectorText.includes(';')) continue;
    for (const selector of splitCssSelectors(selectorText)) {
      if (/^[-\w]+\s*:/.test(selector) && !selector.startsWith(':')) continue;
      const kind: CodeSymbol['kind'] = selector.startsWith('.') ? 'class' : selector.startsWith('#') ? 'const' : 'type';
      symbols.push({ name: selector, kind, line: lineAt(match.index + leading) });
    }
  }
  return symbols.filter((symbol, index, all) => all.findIndex((item) => item.name === symbol.name && item.line === symbol.line) === index);
}

function cssImports(source: string): string[] {
  const visible = maskCssComments(source);
  const imports: string[] = [];
  let match: RegExpExecArray | null;
  const quoted = /@import\s+(?:url\(\s*)?(['"])([^'"\r\n]+)\1/g;
  while ((match = quoted.exec(visible))) imports.push(match[2].trim());
  const unquoted = /@import\s+url\(\s*([^)\s]+)\s*\)/g;
  while ((match = unquoted.exec(visible))) imports.push(match[1].trim());
  return unique(imports);
}

function jsonSymbols(source: string): { symbols: CodeSymbol[]; exports: string[] } {
  try {
    const parsed: unknown = JSON.parse(source);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { symbols: [], exports: [] };
    const lineAt = lineLocator(source);
    const used = new Set<number>();
    const symbols = Object.keys(parsed).map((name) => {
      const pattern = new RegExp(`"${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*:`, 'g');
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(source))) {
        if (!used.has(match.index)) {
          used.add(match.index);
          return { name, kind: 'const' as const, line: lineAt(match.index) };
        }
      }
      return { name, kind: 'const' as const, line: 1 };
    });
    return { symbols, exports: Object.keys(parsed) };
  } catch {
    return { symbols: [], exports: [] };
  }
}

function externalDependency(specifier: string): boolean {
  const value = specifier.trim();
  if (value.startsWith('//')) return true;
  return !/^(?:\.{1,2}(?:\/|$)|[/\\])/.test(value);
}

function excerpt(line: string): string {
  const clean = line.replace(/\s+/g, ' ').trim();
  return clean.length > 180 ? `${clean.slice(0, 179)}…` : clean;
}

export function buildWorkspaceIndex(files: WsFile[], ignore = ''): WorkspaceIndex {
  const byPath = new Map<string, WsFile>();
  for (const file of files) {
    const path = normalizePath(file.path);
    if (path && !isIgnored(path, ignore)) byPath.set(path, { path, content: file.content });
  }
  const indexedFiles: IndexedFile[] = [];
  const dependencies: WorkspaceIndex['dependencies'] = [];
  const contents = new Map<string, string[]>();
  for (const file of Array.from(byPath.values()).sort((a, b) => compareText(a.path, b.path))) {
    const language = languageOf(file.path);
    const lines = file.content.split(/\r\n?|\n/);
    let imports: string[] = [];
    let exports: string[] = [];
    let symbols: CodeSymbol[] = [];
    if (language === 'javascript' || language === 'jsx' || language === 'typescript' || language === 'tsx') {
      imports = javascriptImports(file.content);
      exports = javascriptExports(file.content);
      symbols = javascriptSymbols(file.content);
    } else if (language === 'html' || language === 'svg') {
      imports = htmlImports(file.content);
      symbols = htmlSymbols(file.content);
    } else if (language === 'css') {
      imports = cssImports(file.content);
      symbols = cssSymbols(file.content);
    } else if (language === 'json') {
      const json = jsonSymbols(file.content);
      symbols = json.symbols;
      exports = json.exports;
    }
    indexedFiles.push({ path: file.path, language, lines: lines.length, imports, exports, symbols });
    contents.set(file.path, lines);
    for (const to of imports) dependencies.push({ from: file.path, to, external: externalDependency(to) });
  }
  dependencies.sort((a, b) => compareText(a.from, b.from) || compareText(a.to, b.to) || Number(a.external) - Number(b.external));
  const index: WorkspaceIndex = { files: indexedFiles, dependencies, generatedAt: Date.now() };
  workspaceContents.set(index, contents);
  return index;
}

export function searchWorkspace(index: WorkspaceIndex, query: string, limit = 20): SearchHit[] {
  const tokens = Array.from(new Set(query.toLowerCase().trim().split(/\s+/).filter(Boolean)));
  const maximum = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 20;
  if (!tokens.length || maximum === 0) return [];
  const matches = (value: string) => {
    const lower = value.toLowerCase();
    return tokens.every((token) => lower.includes(token));
  };
  const contents = workspaceContents.get(index);
  const hits = new Map<string, SearchHit>();
  const add = (hit: SearchHit) => {
    const key = `${hit.path}\u0000${hit.line}`;
    const previous = hits.get(key);
    if (!previous || hit.score > previous.score) hits.set(key, hit);
  };
  for (const file of index.files) {
    const lines = contents?.get(file.path) || [];
    if (matches(file.path)) {
      add({ path: file.path, line: 1, excerpt: excerpt(lines[0] || file.path), score: 200 + (file.path.toLowerCase() === query.toLowerCase().trim() ? 25 : 0) });
    }
    for (const symbol of file.symbols) {
      const searchable = `${symbol.name} ${symbol.kind}`;
      if (!matches(searchable)) continue;
      const line = lines[symbol.line - 1] || `${symbol.kind} ${symbol.name}`;
      add({
        path: file.path,
        line: symbol.line,
        symbol: symbol.name,
        excerpt: excerpt(line),
        score: 300 + (symbol.name.toLowerCase() === query.toLowerCase().trim() ? 25 : 0),
      });
    }
    lines.forEach((line, index) => {
      if (!matches(line)) return;
      add({ path: file.path, line: index + 1, excerpt: excerpt(line), score: 100 + (line.toLowerCase().includes(query.toLowerCase().trim()) ? 15 : 0) });
    });
  }
  return Array.from(hits.values())
    .sort((a, b) => b.score - a.score || compareText(a.path, b.path) || a.line - b.line || compareText(a.symbol || '', b.symbol || ''))
    .slice(0, maximum);
}

export function symbolsFor(index: WorkspaceIndex, path?: string, query?: string): { path: string; name: string; kind: CodeSymbol['kind']; line: number }[] {
  const wantedPath = path === undefined ? undefined : normalizePath(path);
  const tokens = (query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const result: { path: string; name: string; kind: CodeSymbol['kind']; line: number }[] = [];
  for (const file of index.files) {
    if (wantedPath !== undefined && normalizePath(file.path) !== wantedPath) continue;
    for (const symbol of file.symbols) {
      const searchable = `${symbol.name} ${symbol.kind} ${file.path}`.toLowerCase();
      if (tokens.every((token) => searchable.includes(token))) result.push({ path: file.path, name: symbol.name, kind: symbol.kind, line: symbol.line });
    }
  }
  return result.sort((a, b) => compareText(a.path, b.path) || a.line - b.line || compareText(a.name, b.name));
}

export function repoMap(index: WorkspaceIndex): string {
  const lines = [`Peta ruang kerja: ${index.files.length} berkas, ${index.dependencies.length} dependensi.`];
  const available = 78;
  for (const file of index.files.slice(0, available)) {
    const names = file.symbols.slice(0, 8).map((symbol) => `${symbol.name}:${symbol.kind}`).join(', ');
    const suffix = file.symbols.length > 8 ? `, +${file.symbols.length - 8}` : '';
    let row = `- ${file.path} · ${file.language} · ${file.lines} baris`;
    if (names) row += ` · ${names}${suffix}`;
    lines.push(row.length > 220 ? `${row.slice(0, 219)}…` : row);
  }
  if (index.files.length > available) lines.push(`… ${index.files.length - available} berkas lainnya tidak ditampilkan.`);
  return lines.slice(0, 80).join('\n');
}
