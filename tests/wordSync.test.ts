import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, hasWordTimestamps } from '../src/lib/lrc';
import { countSyllables } from '../src/lib/syllables';
import {
  estimateWords, withWordTimings, wordProgress, lyricsQuality, setWordTime, resetLineEstimate, wordsFor,
} from '../src/lib/wordSync';

test('sílabas: usa grupos de vogais, não letras', () => {
  assert.equal(countSyllables('casa'), 2);
  assert.equal(countSyllables('coração'), 3);
  assert.equal(countSyllables('beautiful'), 3);
  assert.equal(countSyllables('I'), 1);
  assert.equal(countSyllables('Hmm'), 1);
  assert.equal(countSyllables('2024'), 1);
});

test('LRC simples: linhas sem palavras', () => {
  const l = parseLrc('[00:10.00] Olá mundo\n[00:14.50] Segunda linha');
  assert.equal(l.length, 2);
  assert.equal(l[0].time, 10);
  assert.equal(l[0].words, undefined);
  assert.equal(hasWordTimestamps('[00:10.00] Olá mundo'), false);
});

test('LRC enhanced: usa tempos por palavra exatos', () => {
  const src = '[00:10.00] <00:10.00>Olá <00:10.80>mundo <00:12.50>\n[00:14.00] <00:14.00>Fim';
  assert.equal(hasWordTimestamps(src), true);
  const l = parseLrc(src);
  const w = l[0].words!;
  assert.equal(w.length, 2);
  assert.deepEqual(w.map((x) => [x.text, x.start, x.end, x.quality]), [
    ['Olá', 10, 10.8, 'exact'],
    ['mundo', 10.8, 12.5, 'exact'], // a marca final sem texto fecha a última palavra
  ]);
  // a última palavra da 2ª linha não tem fim: fecha no máximo 4 s depois do início (não há linha seguinte)
  assert.equal(l[1].words![0].end, 15);
});

test('LRC enhanced: junta sílabas na mesma palavra e respeita nota longa', () => {
  const l = parseLrc('[00:05.00] <00:05.00>Co<00:05.20>ra<00:05.40>ção <00:08.00>meu');
  const w = l[0].words!;
  assert.equal(l[0].text, 'Coração meu');
  assert.equal(w[0].text, 'Coração');
  assert.equal(w[0].start, 5);
  assert.equal(w[0].end, 8); // nota sustentada: a palavra só acaba quando a seguinte começa
  assert.equal(w[1].text, 'meu');
});

test('LRC enhanced: deslocamento [offset:] aplica-se também às palavras', () => {
  const l = parseLrc('[offset:+500]\n[00:10.00] <00:10.00>A <00:11.00>B');
  assert.equal(l[0].time, 9.5);
  assert.equal(l[0].words![0].start, 9.5);
});

test('estimativa: reparte por sílabas, é marcada como estimada e cabe na janela', () => {
  const w = estimateWords('Eu quero coração', 10, 14);
  assert.equal(w.length, 3);
  assert.ok(w.every((x) => x.quality === 'estimated'));
  assert.ok(w[0].start === 10 && w[2].end <= 14);
  for (let i = 1; i < w.length; i++) assert.ok(w[i].start >= w[i - 1].end - 1e-9);
  // "coração" (3 sílabas) ocupa mais tempo do que "Eu" (1 sílaba), independentemente de nº de letras
  assert.ok(w[2].end - w[2].start > w[0].end - w[0].start * 2);
});

test('estimativa: não usa o nº de letras (palavra longa de 1 sílaba vs curta de 2 sílabas)', () => {
  const [long1, short2] = estimateWords('strengths ela', 0, 2);
  assert.ok(long1.end - long1.start < short2.end - short2.start);
});

test('estimativa: pausa depois da linha não é preenchida durante o instrumental', () => {
  const w = estimateWords('Só isto', 10, 40); // 30 s até à linha seguinte
  assert.ok(w[w.length - 1].end < 13, `terminou em ${w[w.length - 1].end}`);
});

test('estimativa: pontuação cria uma pequena pausa entre palavras', () => {
  const [a, b] = estimateWords('Sim, não', 0, 3);
  const [c, d] = estimateWords('Sim não', 0, 3);
  assert.ok(b.start - a.end > d.start - c.end);
});

test('withWordTimings: mantém exatos e manuais, estima o resto, ignora linhas não sincronizadas', () => {
  const lines = parseLrc('[00:01.00] <00:01.00>A <00:02.00>B\n[00:05.00] Linha simples\n[00:09.00] ');
  const out = withWordTimings(lines, true);
  assert.equal(out[0].words![0].quality, 'exact');
  assert.equal(out[1].words![0].quality, 'estimated');
  assert.equal(out[2].words, undefined); // linha instrumental
  const plain = [{ time: -1, text: 'x' }];
  assert.equal(withWordTimings(plain, false), plain);
  assert.equal(lyricsQuality(out), 'mixed');
});

test('wordsFor: rejeita palavras que não coincidem com o texto', () => {
  const line = { time: 0, text: 'a b c', words: [{ text: 'a', start: 0, end: 1, quality: 'exact' as const }] };
  assert.equal(wordsFor(line), null);
});

test('wordProgress: 0 antes, 1 depois, linear no meio', () => {
  const w = { text: 'x', start: 2, end: 4, quality: 'exact' as const };
  assert.equal(wordProgress(w, 1), 0);
  assert.equal(wordProgress(w, 3), 0.5);
  assert.equal(wordProgress(w, 9), 1);
});

test('setWordTime (VIP): edita início/fim, marca como manual e protege início < fim', () => {
  const base = withWordTimings(parseLrc('[00:10.00] Olá lindo mundo\n[00:20.00] fim'), true);
  const a = setWordTime(base, 0, 1, { end: 15 });
  assert.equal(a[0].words![1].end, 15);
  assert.equal(a[0].words![1].quality, 'manual');
  assert.equal(a[0].words![0].quality, 'estimated'); // as outras não mudam
  const b = setWordTime(base, 0, 1, { end: base[0].words![1].start - 5 });
  assert.ok(b[0].words![1].end > b[0].words![1].start);
  const c = setWordTime(base, 0, 0, { start: 9 });
  assert.equal(c[0].time, 9); // a linha acompanha a primeira palavra
  assert.equal(base[0].words![1].quality, 'estimated'); // sem mutação do original
});

test('resetLineEstimate: descarta correções manuais da linha', () => {
  const base = withWordTimings(parseLrc('[00:10.00] Olá mundo\n[00:20.00] fim'), true);
  const edited = setWordTime(base, 0, 0, { end: 11 });
  const reset = resetLineEstimate(edited, 0);
  assert.ok(reset[0].words!.every((w) => w.quality === 'estimated'));
});
