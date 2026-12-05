// 法政大学 Web シラバス「全科目一覧」の表(TSV) → 앱 강의 데이터(Course 타입, src/types/course.ts)
//
// 왜 TSV 인가 (DATA-MANUAL §13-2):
//   - syllabus.hosei.ac.jp 의 robots.txt 가 `Crawl-delay: 86400`(하루 1요청) → 크롤러를 만들지 않는다.
//   - 공개 「シラバスPDF」(info.hosei-kyoiku.jp)에는 曜日・時限이 없다 → 시간표 칸을 못 채운다.
//   - 그래서 준희가 브라우저로 본 「全科目一覧」 표(曜日・時限 포함)를 탭 구분 텍스트로 저장한 것을 변환한다.
//
// 실행 (scripts 에서):
//   node convert-hosei-syllabus.mjs --year 2026 --dept <deptId> --tsv ~/Downloads/hosei/keiei-2026.tsv [--tsv 다른파일] \
//     [--index output/hosei-keiei-2026-index.json] --out output
//   --index = シラバスPDF 목차(binran/extract-hosei-pdf-index.mjs 출력). 목록 화면이 「...」로 자른 科目名·教員名을 채운다
// 출력:
//   output/courses-hosei-<dept>-<year>-10.json  (春)
//   output/courses-hosei-<dept>-<year>-20.json  (秋)
//   output/hosei-<dept>-<year>-report.json      (건너뛴 행·경고·통계)
// 그다음: node load-firestore.mjs --file output/courses-hosei-<dept>-<year>-10.json --dept <dept> --school hosei.ac.jp --dry-run
//
// 규칙:
//   - 열은 머리글 이름으로 찾는다(순서가 바뀌어도 됨). 필수: 授業コード·科目名·開講時期·曜日・時限·教員名. 선택: 単位·教室·分類
//   - 머리글 행이 중간에 다시 나오면(페이지·분류마다) 건너뛴다.
//   - 학기: 春→春 / 秋→秋 / 年間·通年→春·秋 둘 다 / 集中・その他(학기 없음)→春·秋 둘 다. 빈칸·해석 불가면 목차(--index)의 학기로, 그래도 못 하면 warnings.
//   - 曜日・時限: 「月2/Mon.2」처럼 쓰여 있다 → 칸마다 1건(주 2회 수업은 2건, 와세다와 같은 규칙).
//     칸이 없고 「集中・その他・無・オンデマンド・未定」 또는 빈칸이면 day/period null = 앱의 「その他」 칸(I-8).
//     日曜는 앱 시간표에 칸이 없다 → 「その他」로(메이지 크롤은 日曜를 스킵했다. 여기선 잃지 않게 null).
//   - id = `授業コード-学期`(칸이 2개 이상이면 `-요일교시` 덧붙임). 授業コード 는 lectureCode 에도 넣는다(분반 구별).
//   - 같은 授業コード·학기·칸이 여러 분류 표에 다시 나오면 1건(먼저 나온 행 유지).
//   - 과목명 끝의 「(2019年度以降入学者)」 같은 입학년도 꼬리표는 뗀다(검색·표시용. id 는 授業コード 라 겹치지 않음).
//   - 캠퍼스: 教室 첫 글자 市→市ケ谷 / 多→多摩 / 小→小金井. 그 밖은 null.
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const tsvs = args.flatMap((a, i) => (args[i - 1] === '--tsv' ? [a] : []));
const year = Number(opt('--year'));
const dept = opt('--dept');
const outDir = opt('--out') || 'output';
const index = opt('--index') ? JSON.parse(fs.readFileSync(opt('--index'), 'utf8')) : {};
if (!tsvs.length || !year || !dept) {
  console.error('usage: --year 2026 --dept <deptId> --tsv <file.tsv> [--tsv ...] [--out output]');
  process.exit(1);
}

const VALID_DAYS = ['月', '火', '水', '木', '金', '土'];
const N = (s) => (s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();

// 머리글 이름 → 열 번호. 이름이 조금 달라도(「曜日・時限」/「曜日時限」) 찾도록 정규식으로.
const COLS = {
  code: /授業コード|コード/,
  name: /^科目名$|科目名(?!.*サブ)/,
  sem: /開講時期|学期/,
  slot: /曜日/,
  teacher: /教員/,
  credits: /単位/,
  room: /教室/,
  category: /分類|区分|カテゴリ/,
};
function headerMap(cells) {
  const m = {};
  for (const [k, re] of Object.entries(COLS)) {
    const i = cells.findIndex((c) => re.test(N(c)));
    if (i >= 0) m[k] = i;
  }
  return m;
}
const TRUNC = /(\.\.\.|…)$/;
// 「国際コミュニケーション論I(2019年度以降入学者)」→「国際コミュニケーション論I」. 잘려서 「(2019年度以降入...」로 끝나도 뗀다
const stripCohort = (s) => s.replace(/\s*[(（]\s*\d{4}\s*年度\s*(以降|以前)\s*入学者\s*[)）]/g, '')
  .replace(/\s*[(（][^()（）]*(\.\.\.|…)$/, '').trim();
const isHeader = (cells) => cells.some((c) => /授業コード/.test(N(c))) && cells.some((c) => /科目名/.test(N(c)));

function semesters(raw) {
  const t = N(raw);
  if (/年間|通年/.test(t)) return ['春', '秋'];
  // 「春学期・秋学期」(国際文化 SA 등 = 두 학기 모두 개강) → 둘 다. 앞 글자만 보면 春만 남는다
  if (/春|Spring/i.test(t) && /秋|Fall/i.test(t)) return ['春', '秋'];
  if (/^春|Spring/i.test(t)) return ['春'];
  if (/^秋|Fall/i.test(t)) return ['秋'];
  // 「オータムセッション」(목록에선 「オータムセッ...」로 잘림) = 秋 / 「サマーセッション」 = 春(와세다와 같이 夏→春)
  if (/^オータム|Autumn/i.test(t)) return ['秋'];
  if (/^サマー|Summer/i.test(t)) return ['春'];
  // 「集中・その他」(학기 없음 — 해외 연수 등) → 어느 학기에서 찾아도 나오게 春·秋 둘 다(칸은 「その他」)
  if (/^集中|その他|intensive/i.test(t)) return ['春', '秋'];
  return null;
}
// 「月2/Mon.2」「月2/Mon.2, 木2/Thu.2」「集中・その他/intensive」「無/other」 등
function slots(raw) {
  const t = N(raw);
  const found = [...t.matchAll(/([月火水木金土日])\s*([1-7])/g)].map((m) => ({ day: m[1], period: Number(m[2]) }));
  const ok = found.filter((s) => VALID_DAYS.includes(s.day));
  const sunday = found.some((s) => s.day === '日');
  if (ok.length) return { ok, sunday };
  // 「https://hosei-ke...」= 曜日・時限 대신 링크가 걸린 온라인(오ンデマンド) 수업(国際文化 C0400 情報システム概論 등, 教室도 링크) → 「その他」
  // 「--」처럼 글자·숫자가 하나도 없는 칸(文 A2889 海外英語演習)도 칸 없음 = 「その他」
  if (!t || !/[\p{L}\p{N}]/u.test(t) || /^https?:/i.test(t) || /集中|その他|無|オンデマンド|未定|other|intensive/i.test(t) || sunday) return { ok: [], unscheduled: true, sunday };
  return { ok: [], bad: t };
}
function campus(room) {
  const t = N(room);
  if (t.startsWith('市')) return '市ケ谷';
  if (t.startsWith('多')) return '多摩';
  if (t.startsWith('小')) return '小金井';
  return null;
}

const report = { source: tsvs.map((f) => path.basename(f)), year, dept, rows: 0, filled: { name: 0, teacher: 0, term: 0 }, skipped: [], unscheduled: [], warnings: [] };
const byKey = new Map();
const now = Date.now();

for (const f of tsvs) {
  const lines = fs.readFileSync(f, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  let map = null;
  lines.forEach((line, li) => {
    if (!line.trim()) return;
    const cells = line.split('\t');
    if (isHeader(cells)) { map = headerMap(cells); return; }
    if (!map) return; // 머리글 전의 설명 줄
    const need = ['code', 'name', 'sem', 'slot', 'teacher'].filter((k) => map[k] === undefined);
    if (need.length) throw new Error(`${f}: 머리글에 필요한 열이 없다 → ${need.join(',')}`);
    const get = (k) => (map[k] === undefined ? '' : N(cells[map[k]]));
    report.rows++;
    const code = get('code'), semRaw = get('sem');
    const idx = index[code];
    let name = get('name'), teacher = get('teacher');
    if (idx && (TRUNC.test(name) || !name)) { name = idx.name; report.filled.name++; }
    if (idx && (TRUNC.test(teacher) || !teacher)) { teacher = idx.teacher; report.filled.teacher++; }
    name = stripCohort(name);
    const where = { file: path.basename(f), line: li + 1, code, name };
    if (!code || !name) { report.warnings.push({ ...where, why: '授業コード·科目名 빈칸' }); return; }
    // 「_」 같은 코드 = 여러 수업을 묶은 안내 행(예: 「情報学入門I/II…・情報…」) → 수업이 아니다
    if (!/^[A-Z0-9]{3,}$/.test(code)) { report.skipped.push({ ...where, why: `授業コード 아님(${code})` }); return; }
    if (/休講/.test(name + teacher + get('category'))) { report.skipped.push({ ...where, why: '休講' }); return; }
    // 開講時期가 빈칸·해석 불가면 シラバスPDF 목차의 학기로 채운다(예: 人間環境 C3462 빈칸 → 목차 「春学期授業」)
    let sems = semesters(semRaw);
    if (!sems && idx?.term) { sems = semesters(idx.term); if (sems) report.filled.term++; }
    if (!sems) { report.warnings.push({ ...where, why: `학기 해석 불가: ${semRaw}` }); return; }
    const sl = slots(get('slot'));
    if (sl.bad) { report.warnings.push({ ...where, why: `曜日・時限 해석 불가: ${sl.bad}` }); return; }
    if (TRUNC.test(teacher)) report.warnings.push({ ...where, why: `교수명이 잘려 있음: ${teacher}` });
    if (TRUNC.test(name)) report.warnings.push({ ...where, why: `과목명이 잘려 있음: ${name}` });
    const creditsRaw = get('credits');
    const credits = /^[0-9]+$/.test(creditsRaw) ? Number(creditsRaw) : null;
    if (creditsRaw && credits === null) report.warnings.push({ ...where, why: `単位 해석 불가: ${creditsRaw}` });
    const list = sl.ok.length ? [...new Map(sl.ok.map((s) => [`${s.day}${s.period}`, s])).values()] : [{ day: null, period: null }];
    if (!sl.ok.length) report.unscheduled.push({ ...where, why: sl.sunday ? '日曜(앱 칸 없음)' : (get('slot') || '빈칸') });
    for (const sem of sems) {
      for (const s of list) {
        const key = [code, sem, s.day, s.period].join('|');
        if (byKey.has(key)) continue; // 다른 분류 표에 다시 나온 같은 수업
        const slotPart = list.length > 1 ? `-${s.day}${s.period}` : '';
        byKey.set(key, {
          id: `${code}-${sem}${slotPart}`.replace(/[^\w가-힣ぁ-んァ-ヶー一-龯-]+/g, '-'),
          name, teacher: teacher.replace(/\s*[,、]\s*/g, '、'), day: s.day, period: s.period, semester: sem, year,
          campus: campus(get('room')), courseNumber: null, lectureCode: code, credits, sourceUrl: null,
          addedBy: 'official', verified: true, createdAt: now,
        });
      }
    }
  });
  if (!map) throw new Error(`${f}: 授業コード·科目名 머리글 행을 못 찾았다(탭 구분이 맞는지 확인)`);
}

const courses = [...byKey.values()];
fs.mkdirSync(outDir, { recursive: true });
for (const [sem, code] of [['春', '10'], ['秋', '20']]) {
  const list = courses.filter((c) => c.semester === sem);
  const f = path.join(outDir, `courses-hosei-${dept}-${year}-${code}.json`);
  fs.writeFileSync(f, JSON.stringify(list, null, 1));
  console.log(`${sem}: ${list.length}건 (その他 ${list.filter((c) => c.day === null).length}) → ${f}`);
}
const cnt = (arr, fn) => arr.reduce((m, x) => ((m[fn(x)] = (m[fn(x)] || 0) + 1), m), {});
report.stats = {
  rows: report.rows,
  courses: courses.length,
  bySemester: cnt(courses, (c) => c.semester),
  byCampus: cnt(courses, (c) => c.campus ?? 'null'),
  unscheduled: courses.filter((c) => c.day === null).length,
  filledFromIndex: report.filled,
  skipped: report.skipped.length,
  warnings: report.warnings.length,
};
fs.writeFileSync(path.join(outDir, `hosei-${dept}-${year}-report.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.stats, null, 1));
if (report.warnings.length) console.log('⚠️ warnings 앞 10건:', JSON.stringify(report.warnings.slice(0, 10), null, 1));
