import { TARGETS, detectKind, type ForgeKind, type TargetDef } from './file-forge';

export type FileTypeStudioId =
  | 'wordstudio'
  | 'excelstudio'
  | 'pptstudio'
  | 'accessstudio'
  | 'jpgstudio'
  | 'audiostudio'
  | 'textstudio'
  | 'archivestudio';

export interface FileTypeStudioDef {
  id: FileTypeStudioId;
  label: string;
  hint: string;
  accept: string;
  kinds: ForgeKind[];
  targets: TargetDef[];
  special?: 'access';
}

const targets = (...kinds: ForgeKind[]): TargetDef[] => {
  const seen = new Set<string>();
  return kinds.flatMap((kind) => TARGETS[kind]).filter((target) => {
    if (seen.has(target.id)) return false;
    seen.add(target.id);
    return true;
  });
};

export const ACCESS_EXT = new Set(['accdb', 'mdb', 'accde', 'mde', 'csv', 'tsv', 'txt', 'xlsx', 'xls', 'ods', 'json']);

export const FILE_TYPE_STUDIOS: FileTypeStudioDef[] = [
  {
    id: 'wordstudio',
    label: 'Word Studio',
    hint: 'DOCX/ODT/RTF → teks, Markdown, PDF, Word',
    accept: '.docx,.doc,.odt,.rtf',
    kinds: ['word', 'rtf'],
    targets: targets('word', 'rtf'),
  },
  {
    id: 'excelstudio',
    label: 'Excel Studio',
    hint: 'XLSX/ODS/CSV → bersihkan, CSV/JSON/XLSX/PDF',
    accept: '.xlsx,.xls,.ods,.csv,.tsv,.json',
    kinds: ['sheet', 'csv', 'json'],
    targets: targets('sheet', 'csv', 'json'),
  },
  {
    id: 'pptstudio',
    label: 'PPT Studio',
    hint: 'PPTX/ODP → teks, Markdown, bangun ulang PPTX',
    accept: '.pptx,.ppt,.odp',
    kinds: ['slides'],
    targets: targets('slides'),
  },
  {
    id: 'accessstudio',
    label: 'Access Studio',
    hint: 'ACCDB/MDB + tabel → SQL Access, CSV, XLSX',
    accept: '.accdb,.mdb,.csv,.tsv,.xlsx,.xls,.ods,.json,.txt',
    kinds: [],
    targets: [],
    special: 'access',
  },
  {
    id: 'jpgstudio',
    label: 'JPG Studio',
    hint: 'JPG/PNG/WebP → kompres, resize, konversi, PDF',
    accept: 'image/*',
    kinds: ['image'],
    targets: targets('image'),
  },
  {
    id: 'audiostudio',
    label: 'Audio Studio',
    hint: 'MP3/WAV/M4A → WAV, potong, kompres',
    accept: 'audio/*,.mp3,.m4a,.ogg,.opus,.aac,.webm',
    kinds: ['audio'],
    targets: targets('audio'),
  },
  {
    id: 'textstudio',
    label: 'Text Studio',
    hint: 'TXT/MD/HTML/JSON/CSV/SRT/VTT → konversi teks',
    accept: '.txt,.md,.markdown,.html,.htm,.csv,.tsv,.json,.srt,.vtt,.log',
    kinds: ['markdown', 'html', 'text', 'csv', 'json', 'srt', 'vtt'],
    targets: targets('markdown', 'html', 'text', 'csv', 'json', 'srt', 'vtt'),
  },
  {
    id: 'archivestudio',
    label: 'Archive Studio',
    hint: 'ZIP/TAR/GZIP → bongkar isi, kompres',
    accept: '.zip,.tar,.gz,.tgz',
    kinds: ['archive'],
    targets: targets('archive'),
  },
];

export function fileTypeStudio(id: FileTypeStudioId): FileTypeStudioDef {
  return FILE_TYPE_STUDIOS.find((studio) => studio.id === id) ?? FILE_TYPE_STUDIOS[0];
}

export function studioExtension(name: string): string {
  return (name.split('.').pop() || '').toLowerCase();
}

/** Apakah berkas ini milik studio jenis tertentu (dipakai untuk menyaring daftar Lampiran). */
export function matchesFileTypeStudio(def: FileTypeStudioDef, file: File): boolean {
  const ext = studioExtension(file.name);
  if (def.special === 'access') return ACCESS_EXT.has(ext);
  return def.kinds.includes(detectKind(file));
}
