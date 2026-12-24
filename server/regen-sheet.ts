// Izgaraya uymayan bir ikon sayfasını aynı konularla yeniden üretir; ondan türemiş
// seviyeler yeni sayfadan yeniden çıkarılır (ad, paket ve sıra korunur).
// Kullanım: node server/regen-sheet.ts <sayfa-kimliği> [--kalite]
import { regenerateSheet } from './api.ts';

const [id, flag] = process.argv.slice(2);
if (!id) {
  console.error('Kullanım: node server/regen-sheet.ts <sayfa-kimliği> [--kalite]');
  process.exit(1);
}
const { levels, failed } = await regenerateSheet(id, flag === '--kalite');
for (const level of levels.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
  console.log(`${level.order} ${level.name} (${level.difficulty}, ${level.sheet})`);
  console.log(level.rows.join('\n'));
}
console.log(`${levels.length} seviye yenilendi${failed.length ? `, olmadı: ${failed.join(', ')}` : ''}.`);
