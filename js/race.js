// Sıralama ekranındaki yarış yorumu. Saf fonksiyon: ekrana dokunmaz, düz metin döndürür.
const puan = n => `${Number(n).toLocaleString('tr-TR')} puan`;

/** Son soruya kadar üst üste kaç doğru (qi: 0'dan başlayan soru numarası). */
export function streak(answers, qi) {
  let n = 0;
  while (qi - n >= 0 && answers[qi - n]?.ok) n++;
  return n;
}

/**
 * now / before: standings() listeleri ({ p, total, rank }), before ilk soruda null.
 * En dikkat çekici tek olayı seçer: [başlık, açıklama].
 */
export function comment(now, before, qi) {
  const [a, b] = now;
  if (!a) return null;
  if (!a.total) return ['Henüz puan yok', 'Yarış asıl şimdi başlıyor'];
  if (!now.some(s => s.p.answers[qi]?.ok)) return ['Bu soru herkesi terletti', 'Doğru bilen çıkmadı, sıralama aynı'];
  if (!b) return [`${a.p.name} tek başına yarışıyor`, puan(a.total)];

  const gap = a.total - b.total;
  const old = new Map((before || []).map(s => [s.p, s]));
  const oldA = old.get(a.p), oldB = old.get(b.p);

  if (!gap) {
    const n = now.filter(s => s.total === a.total).length;
    return ['Zirvede eşitlik!', n > 2 ? `${n} kişi aynı puanda` : `${a.p.name} ve ${b.p.name} aynı puanda`];
  }
  const led = before?.[0]?.total && before[0].total > (before[1]?.total ?? 0) ? before[0] : null;
  if (led && led.p !== a.p) return ['Liderlik değişti!', `${a.p.name} öne geçti, ${led.p.name} geride kaldı`];
  if (gap <= 100) return ['Kıran kırana bir yarış!', `${a.p.name} ile ${b.p.name} arasında yalnızca ${puan(gap)} var`];

  const run = streak(a.p.answers, qi);
  if (run >= 3 && run % 2) return [`${a.p.name} durdurulamıyor!`, `Üst üste ${run} doğru`];
  if (oldA && oldB) {
    const oldGap = oldA.total - oldB.total;
    if (gap >= 600 && gap > oldGap) return ['Lider arayı açtı!', `${a.p.name}, en yakın rakibinden ${puan(gap)} önde`];
    if (oldGap - gap >= 200) return ['Fark kapanıyor!', `${b.p.name} lidere ${puan(oldGap - gap)} yaklaştı`];
  }
  if (before) {
    const up = now.map(s => ({ s, d: (old.get(s.p)?.rank ?? s.rank) - s.rank })).sort((x, y) => y.d - x.d)[0];
    if (up.d >= 3) return ['Büyük atak!', `${up.s.p.name} tam ${up.d} sıra yükseldi`];
  }
  if (now.every(s => s.p.answers[qi]?.ok)) return ['Herkes bildi!', 'Farkı hız belirliyor'];
  return [`${a.p.name} önde`, `${b.p.name} ${puan(gap)} geriden takip ediyor`];
}
