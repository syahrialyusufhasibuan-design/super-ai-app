export interface AdSet {
  name: string;
  audiences: string[];
  placements: string[];
  budget: string;
}

export interface AdCreative {
  primaryText: string;
  headline: string;
  description?: string;
  cta: string;
}

export interface Campaign {
  summary: string;
  objective: string;
  adSets: AdSet[];
  creative: AdCreative[];
  kpi: string[];
  caveat: string;
}

type Section = 'objective' | 'summary' | 'audiens' | 'penempatan' | 'budget' | 'primary' | 'headline' | 'description' | 'cta' | 'kpi' | 'caveat';

const toList = (value: string) =>
  value
    .split(/\n|[,•]/)
    .map((x) => x.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);
const joinLine = (a: string, b: string) => (a ? `${a}\n${b}` : b);
const newAdSet = (name: string): AdSet => ({ name, audiences: [], placements: [], budget: '' });
const newCreative = (primaryText = ''): AdCreative => ({ primaryText, headline: '', cta: '' });

/** Semua nama judul bagian (Indonesia dan Inggris) dipetakan ke satu nama baku. */
const SECTION_ALIASES: Record<string, Section> = {
  tujuan: 'objective', objective: 'objective',
  kampanye: 'summary', campaign: 'summary', summary: 'summary',
  audiens: 'audiens', audience: 'audiens', audiences: 'audiens', target: 'audiens', demografi: 'audiens',
  penempatan: 'penempatan', placement: 'penempatan', placements: 'penempatan',
  budget: 'budget', anggaran: 'budget',
  'teks utama': 'primary', 'teks iklan': 'primary', 'primary text': 'primary', caption: 'primary',
  headline: 'headline', judul: 'headline',
  deskripsi: 'description', description: 'description',
  cta: 'cta', 'call to action': 'cta',
  kpi: 'kpi', metrik: 'kpi', 'ukuran keberhasilan': 'kpi',
  caveat: 'caveat', keterbatasan: 'caveat', catatan: 'caveat',
};
const ALIASES_BY_LENGTH = Object.keys(SECTION_ALIASES).sort((a, b) => b.length - a.length);

/** Kenali baris judul: "Audiens:", "Audiens" saja, atau "Audiens tanpa titik dua". */
function readHeading(line: string): { section: Section; value: string } | null {
  const lower = line.toLowerCase();
  const exact = SECTION_ALIASES[lower];
  if (exact) return { section: exact, value: '' };
  const colon = /^([^:]+?)\s*:\s*(.*)$/.exec(line);
  if (colon) {
    const section = SECTION_ALIASES[colon[1].trim().toLowerCase()];
    if (section) return { section, value: colon[2].trim() };
  }
  const alias = ALIASES_BY_LENGTH.find((k) => lower.startsWith(`${k} `));
  if (alias) return { section: SECTION_ALIASES[alias], value: line.slice(alias.length).trim() };
  return null;
}

/** Uraikan hasil markdown kampanye Meta Ads menjadi struktur kampanye. */
export function parseCampaign(text: string): Campaign {
  const campaign: Campaign = { summary: '', objective: '', adSets: [], creative: [], kpi: [], caveat: '' };
  let current: Section | null = null;
  let creative: AdCreative | null = null;

  const lastAdSet = () => {
    if (!campaign.adSets.length) campaign.adSets.push(newAdSet('Ad Set utama'));
    return campaign.adSets[campaign.adSets.length - 1];
  };
  const currentCreative = () => {
    if (!creative) {
      creative = newCreative();
      campaign.creative.push(creative);
    }
    return creative;
  };

  // Satu jalur untuk nilai inline, baris berikutnya, dan daftar berpoin.
  const fill = (section: Section, value: string) => {
    switch (section) {
      case 'objective':
        campaign.objective = joinLine(campaign.objective, value);
        break;
      case 'summary':
        campaign.summary = joinLine(campaign.summary, value);
        break;
      case 'caveat':
        campaign.caveat = joinLine(campaign.caveat, value);
        break;
      case 'primary':
        currentCreative().primaryText = joinLine(currentCreative().primaryText, value);
        break;
      case 'headline':
        currentCreative().headline = joinLine(currentCreative().headline, value);
        break;
      case 'description':
        currentCreative().description = joinLine(currentCreative().description ?? '', value);
        break;
      case 'cta':
        currentCreative().cta = joinLine(currentCreative().cta, value);
        break;
      case 'budget': {
        const ad = lastAdSet();
        ad.budget = joinLine(ad.budget, value);
        break;
      }
      case 'audiens':
        lastAdSet().audiences.push(...toList(value));
        break;
      case 'penempatan':
        lastAdSet().placements.push(...toList(value));
        break;
      case 'kpi':
        campaign.kpi.push(...toList(value));
        break;
    }
  };

  for (const line of text.split('\n')) {
    const t = line.trim().replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/^\*+\s*/, '').replace(/\*+$/, '').trim();
    if (!t || t.startsWith('```')) continue;

    if (/^ad\s*set\b/i.test(t)) {
      campaign.adSets.push(newAdSet(t.replace(/[:\-–—]+$/, '').trim()));
      current = null;
      continue;
    }

    const heading = readHeading(t);
    if (heading) {
      current = heading.section;
      // Setiap judul "Teks Utama" membuka kreatif baru; isinya diisi dari nilai inline atau baris berikutnya.
      if (heading.section === 'primary') creative = null;
      if (heading.value) fill(heading.section, heading.value);
      continue;
    }

    if (current) fill(current, t);
  }

  if (!campaign.adSets.length) {
    campaign.adSets.push({ ...newAdSet('Ad Set utama'), placements: ['feed', 'stories', 'reels'] });
  }
  if (!campaign.creative.length) campaign.creative.push(newCreative(text.slice(0, 800)));
  return campaign;
}
