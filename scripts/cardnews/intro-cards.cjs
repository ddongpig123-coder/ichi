const { chromium } = require('/opt/node-tools/node_modules/playwright');
const fs = require('fs');
// 사용법: 이 파일이 있는 폴더에 mascot-bear.png · c2/c3/c6/c8/c11.jpg(AI 생성 장면) · portal.png · r_review.png · tt_home.png · board_frame.png 를 두고 node intro-cards.cjs
// 이미지 원본은 공개 저장소에 올리지 않는다(.gitignore)
const u = f => 'data:image/' + (f.endsWith('png') ? 'png' : 'jpeg') + ';base64,' + fs.readFileSync(f).toString('base64');
const bear = u('mascot-bear.png');
const css = `*{margin:0;padding:0;box-sizing:border-box}
body{width:1080px;height:1350px;background:#F5F1E8;font-family:"Noto Sans JP",sans-serif;color:#1C3328;overflow:hidden;position:relative}
.serif{font-family:"Noto Serif JP",serif}
.kr{font-family:"Noto Sans KR",sans-serif}
.brand{position:absolute;top:52px;left:64px;font-size:30px;font-weight:700;letter-spacing:.18em;color:#1C3328;display:flex;align-items:center;gap:14px}
.brand i{display:inline-block;width:12px;height:12px;border-radius:50%;background:#2E6B4E}
.pg{position:absolute;top:56px;right:64px;font-size:26px;font-weight:500;letter-spacing:.12em;color:#7C8A80}
.bear{position:absolute;right:46px;bottom:40px;height:96px}
.photo{position:absolute;left:64px;right:64px;top:128px;height:560px;border-radius:28px;background-size:cover;background-position:center}
.phone{position:absolute;width:300px;border-radius:38px;border:9px solid #fff;overflow:hidden;box-shadow:0 22px 50px rgba(28,51,40,.28);background:#fff}
.phone img{width:100%;display:block}
.num{font-size:28px;font-weight:700;letter-spacing:.2em;color:#2E6B4E}
.h{font-size:72px;font-weight:900;line-height:1.28;letter-spacing:.02em;margin-top:14px}
.b{font-size:31px;line-height:1.75;color:#3E5247;margin-top:24px;font-weight:400}
.k{font-size:27px;color:#7C8A80;margin-top:22px;font-weight:500}
.txt{position:absolute;left:64px;right:64px;top:740px}
.line{width:64px;height:4px;background:#C9A45C;margin-top:30px}`;
const slides = {
 s1: `<div style="position:absolute;inset:0;background:url(${u('c2.jpg')}) center 40%/cover"></div>
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(15,28,22,.15) 0%,rgba(15,28,22,.05) 35%,rgba(15,28,22,.82) 72%,rgba(15,28,22,.92) 100%)"></div>
<div class=brand style="color:#fff"><i style="background:#C9E6B8"></i>大学の森</div>
<div style="position:absolute;left:64px;right:64px;bottom:120px;color:#fff">
 <div class=kr style="display:inline-block;background:#C9A45C;color:#1C1A12;font-size:30px;font-weight:700;padding:10px 24px;border-radius:40px">일본에도 드디어 에x리타임이 생겼다?!</div>
 <div class="serif" style="font-size:88px;font-weight:900;line-height:1.3;margin-top:30px;letter-spacing:.02em">手入力なしで、<br>友達の時間割を<br>チェック。</div>
 <div style="font-size:32px;margin-top:28px;opacity:.9;font-weight:500">大学生のための 時間割 × 掲示板アプリ</div>
 <div style="font-size:26px;margin-top:40px;opacity:.75;letter-spacing:.2em">SWIPE →</div>
</div>`,
 s2: `<div class=brand><i></i>大学の森</div><div class=pg>01 / 04</div>
<div style="position:absolute;left:64px;right:64px;top:128px;height:560px;border-radius:28px;background:linear-gradient(135deg,#E3EDE4,#F0E6D2)"></div>
<div class=phone style="left:150px;top:170px;width:280px;transform:rotate(-4deg)"><img src="${u('portal.png')}"></div>
<div style="position:absolute;left:470px;top:380px;width:120px;text-align:center;font-weight:900;color:#2E6B4E"><div style="font-size:58px">→</div><div style="font-size:30px;letter-spacing:.1em">AI</div></div>
<div class=phone style="left:630px;top:160px;width:290px;transform:rotate(3deg)"><img src="${u('r_review.png')}"></div>
<div class=txt><div class=num>POINT 01</div><div class="h serif">スクショを入れるだけ。</div>
<div class=b>大学ポータルの時間割をスクショするだけで、AIがすぐに読み取って入力。1コマずつ手入力する必要は、もうありません。</div>
<div class="k kr">스크린샷만 넣으면 AI가 바로 읽고 입력해줘요</div></div><img class=bear src="${bear}">`,
 s3: `<div class=brand><i></i>大学の森</div><div class=pg>02 / 04</div>
<div class=photo style="background-image:url(${u('c6.jpg')});background-position:50% 27%"></div>
<div class=phone style="right:84px;top:560px;width:270px"><img src="${u('tt_home.png')}"></div>
<div class=txt style="right:390px"><div class=num>POINT 02</div><div class="h serif">友達の空きコマ、<br>ひと目で。</div>
<div class=b>友達と時間割を重ねれば、同じ空きコマがすぐわかる。ヒマな時は、気軽に呼び出そう。</div>
<div class="k kr">친구의 공강을 확인하고, 심심할 때 불러내요</div></div><img class=bear src="${bear}">`,
 s4: `<div class=brand><i></i>大学の森</div><div class=pg>03 / 04</div>
<div class=photo style="background-image:url(${u('c8.jpg')});background-position:50% 30%"></div>
<div class=phone style="right:84px;top:560px;width:270px"><img src="${u('board_frame.png')}"></div>
<div class=txt style="right:390px"><div class=num>POINT 03</div><div class="h serif">匿名だから、<br>なんでも聞ける。</div>
<div class=b>同じ大学の掲示板に、匿名で質問。授業のこと、サークルのこと、なんでも。</div>
<div class="k kr">익명으로 게시판에 편하게 질문해요</div></div><img class=bear src="${bear}">`,
 s5: `<div class=brand><i></i>大学の森</div><div class=pg>04 / 04</div>
<div class=photo style="background-image:url(${u('c11.jpg')});background-position:center 40%"></div>
<div style="position:absolute;right:100px;top:330px;display:flex;flex-direction:column;align-items:flex-end;gap:16px">
 <div style="background:#fff;color:#1C3328;font-size:30px;font-weight:700;padding:18px 28px;border-radius:30px 30px 8px 30px;box-shadow:0 10px 26px rgba(0,0,0,.25)">さっきの投稿、私も同じ授業！</div>
 <div style="background:#2E6B4E;color:#fff;font-size:30px;font-weight:700;padding:18px 28px;border-radius:30px 30px 30px 8px;box-shadow:0 10px 26px rgba(0,0,0,.25);align-self:flex-start;margin-left:60px">え、今度一緒に行こ！</div></div>
<div class=txt><div class=num>POINT 04</div><div class="h serif">メッセージから、<br>新しい友達。</div>
<div class=b>気になる投稿には、メッセージで。知らない人とも、ここから仲良くなれる。</div>
<div class="k kr">쪽지로 모르는 사람과 친해지고, 친구를 만들어요</div></div><img class=bear src="${bear}">`,
 s6: `<div style="position:absolute;inset:0;background:url(${u('c3.jpg')}) center/cover"></div>
<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(15,28,22,.55) 0%,rgba(15,28,22,.35) 45%,rgba(15,28,22,.85) 100%)"></div>
<div style="position:absolute;left:0;right:0;top:250px;text-align:center;color:#fff">
 <div class=serif style="font-size:68px;font-weight:900;line-height:1.45;letter-spacing:.04em">人生の夏休みを、<br>もっと豊かに。</div>
 <div class="kr" style="font-size:30px;margin-top:26px;opacity:.85;font-weight:500">인생의 여름방학, 대학 생활을 더 풍족하게</div>
</div>
<div style="position:absolute;left:0;right:0;bottom:170px;text-align:center;color:#fff">
 <div class=serif style="font-size:132px;font-weight:900;letter-spacing:.08em">大学の森</div>
 <div style="font-size:34px;font-weight:700;margin-top:24px;letter-spacing:.06em">App Store・Google Play で検索</div>
 <div style="font-size:24px;margin-top:22px;opacity:.6">※画像はイメージです</div>
</div><img class=bear src="${bear}">`,
};
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
  const fonts = '<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;900&family=Noto+Serif+JP:wght@700;900&family=Noto+Sans+KR:wght@500;700&display=swap" rel="stylesheet">';
  for (const [n, h] of Object.entries(slides)) {
    await p.setContent(`<!doctype html><meta charset=utf-8>${fonts}<style>${css}</style>${h}`, { waitUntil: 'load' });
    await Promise.race([p.evaluate(() => document.fonts.ready), new Promise(r => setTimeout(r, 4000))]);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `card_${n}.png` });
  }
  await b.close(); console.log('ok');
})();
