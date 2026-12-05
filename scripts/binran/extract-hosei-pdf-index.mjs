// 法政「シラバスPDF」(info.hosei-kyoiku.jp, robots 허용) 앞쪽 목차 → { 授業コード: { name, teacher } } JSON
//
// 왜: Web シラバス 목록 화면은 긴 科目名·教員名을 「...」로 자른다(서버가 자름). 목차에는 전체 이름이 있다.
//     scripts/convert-hosei-syllabus.mjs --index <이 출력> 으로 잘린 칸을 채운다. 曜日・時限은 PDF에 없으니 여전히 TSV가 본체.
//
// 실행 (scripts/binran 에서):
//   node extract-hosei-pdf-index.mjs <学部.pdf> > ../output/hosei-keiei-2026-index.json
//
// 목차 한 항목: 「<분류>【 A4016 】 経済学入門［韓 載香、大木 良子］ 春学期授業 /Spring . . . 16」
//   여러 줄로 접히는 항목이 있어 목차 쪽 전체를 한 문자열로 이은 뒤 【 코드 】 단위로 자른다.
import fs from 'fs';
const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');

const file = process.argv[2];
if (!file) { console.error('usage: node extract-hosei-pdf-index.mjs <pdf>'); process.exit(1); }
const doc = await getDocument({
  data: new Uint8Array(fs.readFileSync(file)), useSystemFonts: true,
  cMapUrl: './node_modules/pdfjs-dist/cmaps/', cMapPacked: true,
}).promise;

const CODE_RE = /【\s*([A-Z0-9]{3,8})\s*】/;
let text = '';
let seen = false;
for (let p = 1; p <= doc.numPages; p++) {
  const tc = await (await doc.getPage(p)).getTextContent();
  const rows = new Map();
  for (const it of tc.items) {
    const s = (it.str ?? '').replace(/[\u0000-\u001F]/g, ' ');
    if (!s.trim()) continue;
    const y = Math.round(it.transform[5] / 3) * 3;
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push([it.transform[4], s]);
  }
  const lines = [...rows.keys()].sort((a, b) => b - a)
    .map((y) => rows.get(y).sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(' '));
  const hasCode = lines.some((l) => CODE_RE.test(l));
  if (!hasCode && seen) break; // 목차 끝 = 본문 시작
  if (hasCode) { seen = true; text += ' ' + lines.join(' '); }
}

const N = (s) => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
const out = {};
const parts = text.split(/【\s*([A-Z0-9]{3,8})\s*】/); // [앞, code, 본문, code, 본문 …]
for (let i = 1; i < parts.length; i += 2) {
  const code = parts[i];
  const body = parts[i + 1] ?? '';
  const m = body.match(/^(.*?)［([^］]*)］([^.．]*)/s);
  if (!m) continue;
  // 본문 끝에 다음 항목의 분류명이 붙어 있지만 ［…］ 뒤 「春学期授業 /Spring . . .」의 점선 앞까지만 쓰므로 영향 없음
  // term = 開講時期(「春学期授業 /Spring」「集中・その他 /intensive ・ other courses」). 목록 화면에서 開講時期가 빈칸인 행을 채운다
  out[code] = { name: N(m[1]), teacher: N(m[2]).replace(/\s*[,、]\s*/g, '、'), term: N(m[3]) };
}
console.error(`목차 항목 ${Object.keys(out).length}건`);
console.log(JSON.stringify(out, null, 1));
