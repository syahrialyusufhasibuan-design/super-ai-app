'use client';
import { memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, Download, Eye, ExternalLink } from 'lucide-react';
import { download } from '@/lib/store';

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const previewable = /^(html?|svg)$/i.test(lang);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const preview = () => {
    const blob = new Blob([code], { type: previewable && /svg/i.test(lang) ? 'image/svg+xml' : 'text/html' });
    window.open(URL.createObjectURL(blob), '_blank', 'noopener');
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/10 bg-black/50">
      <div className="flex items-center justify-between gap-2 border-b border-white/5 bg-white/5 px-3 py-1.5">
        <span className="text-[11px] uppercase tracking-wider text-zinc-400">{lang || 'kode'}</span>
        <div className="flex items-center gap-1">
          {previewable && (
            <button onClick={preview} className="rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10" title="Pratinjau di tab baru">
              <span className="flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> Pratinjau
              </span>
            </button>
          )}
          <button
            onClick={() => download(`snippet.${lang || 'txt'}`, code)}
            className="rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
            title="Unduh berkas"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button onClick={copy} className="rounded-lg px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10" title="Salin kode">
            <span className="flex items-center gap-1">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Tersalin' : 'Salin'}
            </span>
          </button>
        </div>
      </div>
      <pre className="!m-0 max-h-[26rem] overflow-auto bg-transparent px-3 py-2.5">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children, ...rest }) => {
            const match = /language-([\w-]+)/.exec(String(className || ''));
            const value = String(children ?? '').replace(/\n$/, '');
            const inline = !match && !value.includes('\n') && !String(children ?? '').includes('\n\n');
            if (inline && !value.includes('\n')) return <code className={className}>{children}</code>;
            return <CodeBlock code={value} lang={match?.[1] ?? ''} />;
          },
          a: (props) => (
            <a {...props} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1">
              {props.children}
              <ExternalLink className="h-3 w-3 opacity-60" />
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
});

export default Markdown;
