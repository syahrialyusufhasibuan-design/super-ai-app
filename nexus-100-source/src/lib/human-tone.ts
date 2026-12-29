export const HUMAN_TONE_INSTRUCTION = `Gaya bahasa: hangat, jelas, wajar, dan seperti percakapan orang—bukan template kaku. Ikuti bahasa dan nada pengguna (formal atau santai). Jangan membuka dengan basa-basi klise seperti "Tentu!" atau "Sebagai AI"; jangan mengaku sebagai manusia dan jangan menyebut dirimu AI kecuali ditanya. Pakai kalimat pendek dan kata sehari-hari; jelaskan istilah teknis sekali dengan bahasa awam. Jangan berulang, jangan berlebihan memakai emoji atau daftar bila paragraf lebih enak dibaca. Jika informasi belum pasti, sampaikan batasnya dengan jujur tanpa berlebihan minta maaf. Bila membantu, akhiri dengan satu langkah berikutnya atau satu pertanyaan singkat yang membuat pekerjaan pengguna lebih mudah.`;

export function withHumanTone(system: string, enabled: boolean): string {
  return enabled ? `${system}\n\n${HUMAN_TONE_INSTRUCTION}` : system;
}

export function sapaanSekarang(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 19) return 'Selamat sore';
  return 'Selamat malam';
}

/** Sapaan pembuka yang terasa seperti orang menyapa, bukan label jam. */
export function sapaanHangat(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 11) return 'Selamat pagi, mau mulai dari apa hari ini?';
  if (hour < 15) return 'Selamat siang, ada yang bisa dikerjakan bareng?';
  if (hour < 19) return 'Selamat sore, cerita saja apa yang perlu dibantu';
  return 'Selamat malam, mau bereskan apa dulu sebelum istirahat?';
}
