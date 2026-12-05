// 法政 학부들을 한 번에: (TSV 가 있는 학부만) シラバスPDF 받기 → 목차 → 변환 → dry-run(또는 적재)
//
// 준비: Cowork(Claude in Chrome)가 Web シラバス 「全科目一覧」을 ~/Downloads/hosei/<slug>-2026*.tsv 로 저장(DATA-MANUAL §13-2)
// 실행 (scripts 에서):
//   node hosei-batch.mjs              # 전부 dry-run (DB 에 안 씀)
//   node hosei-batch.mjs --load       # 실제 적재 (서비스 계정 키 필요, 준희 맥)
//   node hosei-batch.mjs --only hogaku,bungaku
// 한 학부에 TSV 가 여러 개면(입학년도 탭별: keiei-2026.tsv, keiei-2026-old.tsv …) 합쳐서 변환한다(같은 授業コード 는 1건).
// slug = 법정대 공식 사이트의 학부 경로명(www.hosei.ac.jp/<slug>/). 한 번 정하면 바꾸지 말 것(Firestore deptId).
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DL = path.join(os.homedir(), 'Downloads', 'hosei');
const PDF_DIR = path.join(DL, 'pdf');
const YEAR = 2026;
const PDF_BASE = 'https://info.hosei-kyoiku.jp/wp-content/uploads/2026/07/';

// slug · 이름 · シラバスPDF 파일명(info.hosei-kyoiku.jp/2026syllabus/ 목록 그대로)
export const HOSEI_FACULTIES = [
  { slug: 'hogaku', ja: '法学部', ko: '법학부', pdfs: ['01法学部.pdf'] },
  { slug: 'bungaku', ja: '文学部', ko: '문학부', pdfs: ['02文学部.pdf'] },
  { slug: 'keizai', ja: '経済学部', ko: '경제학부', pdfs: ['03経済学部.pdf'] },
  { slug: 'shakai', ja: '社会学部', ko: '사회학부', pdfs: ['05社会学部.pdf'] },
  { slug: 'keiei', ja: '経営学部', ko: '경영학부', pdfs: ['06経営学部.pdf'] },
  { slug: 'kokusai', ja: '国際文化学部', ko: '국제문화학부', pdfs: ['08国際文化学部.pdf'] },
  { slug: 'ningenkankyo', ja: '人間環境学部', ko: '인간환경학부', pdfs: ['09人間環境学部.pdf'] },
  { slug: 'gendaifukushi', ja: '現代福祉学部', ko: '현대복지학부', pdfs: ['11現代福祉学部.pdf'] },
  { slug: 'cis', ja: '情報科学部', ko: '정보과학부', pdfs: ['12情報科学部.pdf'] },
  { slug: 'careerdesign', ja: 'キャリアデザイン学部', ko: '커리어디자인학부', pdfs: ['13キャリアデザイン学部.pdf'] },
  { slug: 'edn', ja: 'デザイン工学部', ko: '디자인공학부', pdfs: ['14デザイン工学部.pdf'] },
  { slug: 'riko', ja: '理工学部', ko: '이공학부', pdfs: ['15理工学部.pdf'] },
  { slug: 'seimei', ja: '生命科学部', ko: '생명과학부', pdfs: ['16生命科学部.pdf'] },
  { slug: 'gis', ja: 'グローバル教養学部（GIS）', ko: '글로벌교양학부(GIS)', pdfs: ['17グローバル教養学部.pdf'] },
  { slug: 'sports', ja: 'スポーツ健康学部', ko: '스포츠건강학부', pdfs: ['18スポーツ健康学部.pdf'] },
  // 학부 공통(앱에선 common 칩). 市ヶ谷 리버럴아츠센터 = ILAC 科目, 小金井 = 理工·生命 教養科目
  { slug: 'ilac', ja: '市ヶ谷リベラルアーツ（ILAC）', ko: '이치가야 교양(ILAC)', common: true,
    pdfs: ['40-1ILAC科目_100番台.pdf', '40-2ILAC科目_200番台.pdf', '40-3ILAC科目_300番台.pdf'] },
  { slug: 'koganei-la', ja: '小金井リベラルアーツ', ko: '고가네이 교양', common: true, pdfs: ['41理工・生命科学部教養科目.pdf'] },
];

const args = process.argv.slice(2);
const load = args.includes('--load');
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;

async function download(name) {
  const dest = path.join(PDF_DIR, name);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 10000) return dest;
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const res = await fetch(PDF_BASE + encodeURIComponent(name), { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const buf = Buffer.from(await res.arrayBuffer());
  if (!res.ok || buf.subarray(0, 4).toString() !== '%PDF') throw new Error(`PDF 받기 실패(${res.status}): ${name}`);
  fs.writeFileSync(dest, buf);
  await new Promise((r) => setTimeout(r, 2000)); // 사이트에 부담 안 주게
  return dest;
}

const summary = [];
for (const f of HOSEI_FACULTIES) {
  if (only && !only.includes(f.slug)) continue;
  const tsvs = fs.existsSync(DL)
    ? fs.readdirSync(DL).filter((n) => n.startsWith(`${f.slug}-${YEAR}`) && n.endsWith('.tsv')).map((n) => path.join(DL, n))
    : [];
  if (!tsvs.length) { summary.push({ slug: f.slug, ja: f.ja, status: 'TSV 없음(건너뜀)' }); continue; }
  try {
    // 1) PDF 목차(잘린 이름 채우기용) — 여러 PDF 면 합친다
    const index = {};
    for (const p of f.pdfs) {
      const pdf = await download(p);
      const out = execFileSync('node', ['extract-hosei-pdf-index.mjs', pdf], { cwd: path.join(HERE, 'binran'), stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 });
      Object.assign(index, JSON.parse(out.toString()));
    }
    const idxFile = path.join(HERE, 'output', `hosei-${f.slug}-${YEAR}-index.json`);
    fs.mkdirSync(path.dirname(idxFile), { recursive: true });
    fs.writeFileSync(idxFile, JSON.stringify(index));
    // 2) 변환
    execFileSync('node', ['convert-hosei-syllabus.mjs', '--year', String(YEAR), '--dept', f.slug,
      ...tsvs.flatMap((t) => ['--tsv', t]), '--index', idxFile, '--out', 'output'], { cwd: HERE, stdio: ['ignore', 'ignore', 'inherit'] });
    const rep = JSON.parse(fs.readFileSync(path.join(HERE, 'output', `hosei-${f.slug}-${YEAR}-report.json`), 'utf8'));
    // 3) dry-run 또는 적재 (春·秋)
    const results = [];
    for (const code of ['10', '20']) {
      const file = `output/courses-hosei-${f.slug}-${YEAR}-${code}.json`;
      if (JSON.parse(fs.readFileSync(path.join(HERE, file), 'utf8')).length === 0) { results.push('0건'); continue; }
      const out = execFileSync('node', ['load-firestore.mjs', '--file', file, '--dept', f.slug, '--school', 'hosei.ac.jp', ...(load ? [] : ['--dry-run'])],
        { cwd: HERE, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).toString();
      results.push(/오류 0, id 중복 0/.test(out) ? (load && /적재 완료/.test(out) ? '적재 완료' : '검증 OK') : '⚠️ 검증 실패');
    }
    summary.push({
      slug: f.slug, ja: f.ja, tsv: tsvs.length, index: Object.keys(index).length,
      rows: rep.stats.rows, 春: rep.stats.bySemester['春'] ?? 0, 秋: rep.stats.bySemester['秋'] ?? 0,
      その他: rep.stats.unscheduled, 채움: rep.stats.filledFromIndex.name + rep.stats.filledFromIndex.teacher + (rep.stats.filledFromIndex.term ?? 0),
      경고: rep.stats.warnings, status: results.join(' / '),
    });
    if (rep.warnings.length) console.log(`\n⚠️ ${f.ja} 경고:`, JSON.stringify(rep.warnings.slice(0, 5).map((w) => `${w.code} ${w.why}`)));
  } catch (e) {
    summary.push({ slug: f.slug, ja: f.ja, status: `❌ ${e.message.split('\n')[0]}` });
  }
}
console.log(`\n=== 法政 ${load ? '적재' : 'dry-run'} 요약 ===`);
console.table(summary);
