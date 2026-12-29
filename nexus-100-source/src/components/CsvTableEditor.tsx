'use client';

import { useState } from 'react';
import { Columns3, Plus, Rows3, Trash2 } from 'lucide-react';
import { matrixToCsv, parseCsv } from '@/lib/file-forge';
import { useStudioUndo } from '@/lib/studio-undo';

export default function CsvTableEditor({ content, onChange, delimiter = ',' }: { content: string; onChange: (content: string) => void; delimiter?: string }) {
  const [matrix, setMatrix] = useState<string[][]>(() => {
    const parsed = parseCsv(content, delimiter, true);
    return parsed.length ? parsed : [['']];
  });
  const { pushUndo } = useStudioUndo();

  const commit = (next: string[][]) => {
    setMatrix(next);
    onChange(matrixToCsv(next, delimiter));
  };
  const setCell = (row: number, column: number, value: string) => {
    const next = matrix.map((line) => [...line]);
    next[row][column] = value;
    commit(next);
  };
  const addRow = () => commit([...matrix, Array.from({ length: Math.max(1, matrix[0]?.length ?? 1) }, () => '')]);
  const addColumn = () => commit(matrix.map((line, index) => [...line, index === 0 ? `Kolom ${line.length + 1}` : '']));
  const removeRow = (row: number) => {
    if (matrix.length <= 1) return;
    const previous = matrix;
    commit(matrix.filter((_, index) => index !== row));
    pushUndo('Baris tabel dihapus', () => {
      setMatrix(previous);
      onChange(matrixToCsv(previous, delimiter));
    });
  };
  const removeColumn = (column: number) => {
    if ((matrix[0]?.length ?? 0) <= 1) return;
    const previous = matrix;
    commit(matrix.map((line) => line.filter((_, index) => index !== column)));
    pushUndo('Kolom tabel dihapus', () => {
      setMatrix(previous);
      onChange(matrixToCsv(previous, delimiter));
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-3 py-2">
        <button onClick={addRow} className="btn btn-ghost !py-1 text-[11px]"><Rows3 className="h-3.5 w-3.5" /> Baris</button>
        <button onClick={addColumn} className="btn btn-ghost !py-1 text-[11px]"><Columns3 className="h-3.5 w-3.5" /> Kolom</button>
        <span className="ml-auto text-[10px] text-zinc-600">{matrix.length} baris · {matrix[0]?.length ?? 0} kolom</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-xs">
          <tbody>
            {matrix.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, columnIndex) => (
                  <td key={columnIndex} className={`group relative border p-0 ${rowIndex === 0 ? 'bg-cyan-500/10' : 'bg-black/20'} ${columnIndex === 0 ? 'sticky left-0 z-10' : ''}`}>
                    <input
                      value={cell}
                      onChange={(event) => setCell(rowIndex, columnIndex, event.target.value)}
                      className={`w-full min-w-[150px] bg-transparent px-2 py-2 text-zinc-200 outline-none ${rowIndex === 0 ? 'font-semibold text-cyan-100' : ''}`}
                      aria-label={`Baris ${rowIndex + 1} kolom ${columnIndex + 1}`}
                    />
                    <button onClick={() => removeColumn(columnIndex)} className="absolute -right-2 -top-2 rounded bg-rose-500 p-0.5 text-white opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100" title={`Hapus kolom ${columnIndex + 1}`}><Trash2 className="h-2.5 w-2.5" /></button>
                  </td>
                ))}
                <td className="w-8 border bg-black/20 p-0 text-center">
                  <button onClick={() => removeRow(rowIndex)} className="rounded p-1 text-zinc-600 hover:bg-rose-500/15 hover:text-rose-300" title={`Hapus baris ${rowIndex + 1}`}><Trash2 className="h-3 w-3" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <button onClick={addRow} className="mt-3 flex items-center gap-1 rounded-lg border border-dashed border-white/15 px-3 py-2 text-[11px] text-zinc-500 hover:border-cyan-400/40 hover:text-cyan-200"><Plus className="h-3.5 w-3.5" /> Tambah baris</button>
      </div>
    </div>
  );
}
