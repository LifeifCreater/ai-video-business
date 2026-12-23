/* The default HTML links work with no script, no storage and no new backend. */
(() => {
  'use strict';
  const api = '/api/inquiries';
  const fallback = 'https://docs.google.com/forms/d/e/1FAIpQLSeS-G-8U9p5-zMiFGaH3Y0TZjswVbvKOLl1Rg1_uK2GKw0blg/viewform';
  const links = [...document.links].filter(a => a.href === fallback);
  if (!links.length || !window.HTMLDialogElement?.prototype.showModal ||
      document.getElementById('fp-inquiry')) return;
  const works = {
    'brand-pr':'スキンケアブランドの世界観', training:'災害時の行動を伝える研修映像',
    showreel:'FRAMEPACT ショーリール', 'mv-1':'女騎士が開く、重い扉。',
    'mv-2':'光の道と、金色の龍。', 'mv-3':'誕生日が、ニュースになる。'
  };
  const defaults = {
    '/corporate-pr-video.html':'企業PR','/training-video.html':'研修・教育',
    '/event-video.html':'展示会・イベント','/recruit-video.html':'採用',
    '/exhibition-video.html':'展示会・イベント','/mv-portfolio.html':'MV・お祝い'
  };
  const options = (labels) => labels.map(label=>'<option>'+label+'</option>').join('');
  function bind(open, embedded) {
    for (const link of links) {
      link.addEventListener('click',open);
      link.setAttribute('aria-haspopup','dialog');
      const label = link.getAttribute('aria-label');
      if (label) link.setAttribute('aria-label',label.replace('Googleフォーム・別タブ','サイト内'));
      if (link.textContent.trim()==='お問い合わせ（Googleフォーム）') link.textContent='無料で相談する';
    }
    for (const p of document.querySelectorAll('.consultation-help,.contact-note,#contact .fine')) {
      for (const node of p.childNodes) if (node.nodeType===3) {
        node.data=node.data.replace('Googleフォームが別タブで開きます。',embedded
          ? 'このページで入力できます。相談文の例もご用意しています。'
          : 'このページからご相談いただけます。');
      }
    }
  }
  // Reuse the approved Google intake. No form values are read or put in URLs.
  function suggestion(link) {
    const work = works[link.dataset.portfolioId];
    if (work) return '「'+work+'」のような雰囲気で映像を作りたいです。費用と制作期間を教えてください。';
    if (link.closest('#contact') && document.querySelector('.memo #brief') &&
        document.querySelector('#reference, #purpose, #length')) {
      const selected = [...document.querySelectorAll('.memo select')].some(s=>s.selectedIndex>0);
      if (selected) return document.querySelector('.memo #brief').value;
    }
    const page = location.pathname.replace(/\.html$/,'');
    const examples = {
      '/training-video':'今ある研修資料を動画にしたいです。素材の準備と費用について相談できますか？',
      '/event-video':'展示会で流す商品紹介映像を検討中です。音声なしで伝わる構成を相談したいです。',
      '/corporate-pr-video':'会社紹介の映像を企画から相談したいです。撮影なしでも作れますか？',
      '/recruit-video':'採用ページで仕事の魅力を伝えたいです。どんな映像が合いますか？',
      '/ai-video-price':'30秒の商品紹介動画を検討しています。概算費用と、見積もりに必要な情報を教えてください。',
      '/no-material-ai-video':'まだ写真や動画がない段階です。企画からお願いできますか？',
      '/mv-portfolio':'曲に合わせた映像を作りたいです。構成と費用を相談できますか？'
    };
    return examples[page] || '映像を作りたいのですが、内容や予算はまだ未定です。企画と費用の目安を相談できますか？';
  }
  function embed() {
    const dialog = document.createElement('dialog');
    dialog.id = 'fp-inquiry';
    dialog.className = 'fp-embedded';
    dialog.lang = 'ja';
    dialog.setAttribute('aria-labelledby','fp-title');
    dialog.innerHTML = `
      <div class="fp-top">
        <h2 id="fp-title">映像制作の無料相談</h2>
        <a class="fp-direct" href="${fallback}" target="_blank" rel="noopener noreferrer">別タブで開く<span aria-hidden="true"> ↗</span></a>
        <button class="fp-x" type="button" aria-label="相談フォームを閉じる" autofocus>×</button>
      </div>
      <details class="fp-hint">
        <summary>相談文の例を見る・コピーする</summary>
        <div class="fp-sample">
          <p class="fp-example"></p>
          <button class="fp-copy" type="button">例文をコピー</button>
        </div>
        <p class="fp-feedback" role="status"></p>
      </details>
      <div class="fp-viewport"></div>`;
    const hint = dialog.querySelector('details');
    const sample = dialog.querySelector('.fp-example');
    const feedback = dialog.querySelector('.fp-feedback');
    const viewport = dialog.querySelector('.fp-viewport');
    const notify = () => document.dispatchEvent(new Event('framepact:inquiry-visibility'));
    dialog.querySelector('.fp-x').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',notify);
    dialog.querySelector('.fp-copy').addEventListener('click',async()=>{
      const value = sample.textContent;
      try {
        await navigator.clipboard.writeText(value);
        if (sample.textContent===value) feedback.textContent='コピーしました。ご相談内容の欄に貼り付けて、自由に書き換えてください。';
      } catch {
        if (!dialog.open || sample.textContent!==value) return;
        feedback.textContent='上の例文を選択してコピーしてください。';
        const range = document.createRange();
        range.selectNodeContents(sample);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    });
    function open(e) {
      const link = e.currentTarget;
      if (link.href!==fallback || e.defaultPrevented || e.button!==0 || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
      sample.textContent = suggestion(link);
      feedback.textContent = '';
      hint.open = false;
      link.closest('dialog[open]')?.close();
      dialog.showModal();
      // Only the visitor's first explicit click contacts Google Forms.
      // Reopening the same form must not clear a partly written response.
      if (!viewport.firstElementChild) {
        const frame = document.createElement('iframe');
        frame.title = 'FRAMEPACT 制作のご相談（Googleフォーム）';
        frame.referrerPolicy = 'no-referrer';
        frame.src = fallback+'?embedded=true';
        viewport.append(frame);
      }
      e.preventDefault();
      e.stopPropagation();
      notify();
      document.dispatchEvent(new CustomEvent('framepact:google-form-open',{
        detail:{portfolioId:link.dataset.portfolioId,placement:link.dataset.ctaLocation}
      }));
    }
    document.body.append(dialog);
    bind(open,true);
  }
  async function start() {
    const res = await fetch(api,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(4000)});
    if (!res.ok || (await res.json())?.enabled !== true) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'fp-inquiry';
    dialog.lang = 'ja';
    dialog.setAttribute('aria-labelledby','fp-title');
    // Static template only. Never interpolate input, locations or server output into HTML.
    dialog.innerHTML = `
      <div class="fp-top">
        <div><span lang="en">FRAMEPACT</span><h2 id="fp-title">映像制作の無料相談</h2></div>
        <button type="button" class="fp-x" aria-label="閉じる" autofocus>×</button>
      </div>
      <form method="dialog" id="fp-request">
        <fieldset>
          <p class="fp-intro">何をつくりたいですか？<br>企画やご予算が決まる前でもご相談いただけます。</p>
          <label>参考にしたい作品<select name="work"><option value="">指定なし</option>${options(Object.values(works))}</select></label>
          <label>ご相談内容 <em>必須</em><textarea name="message" rows="3" required maxlength="3000" placeholder="例：春の展示会で流す、30秒の商品紹介をつくりたいです。"></textarea></label>
          <div class="fp-grid">
            <label>お名前・会社名<input name="name" autocomplete="name" maxlength="100" placeholder="任意"></label>
            <label>返信先メール <em>必須</em><input type="email" name="email" required autocomplete="email" maxlength="254" placeholder="name@example.jp"></label>
          </div>
          <details>
            <summary>用途・長さ・ご予算を追加する <span>任意</span></summary>
            <div class="fp-grid">
              <label>用途<select name="purpose"><option value="">未定</option>${options(['商品・サービス紹介','企業PR','採用','研修・教育','広告・SNS','展示会・イベント','MV・お祝い','その他'])}</select></label>
              <label>希望の長さ<select name="duration"><option value="">未定</option>${options(['30秒以内','60秒以内','60秒を超える映像'])}</select></label>
            </div>
            <label>ご予算<select name="budget"><option value="">未定・相談したい</option>${options(['15万円未満','15万〜30万円未満','30万〜50万円未満','50万円以上'])}</select></label>
          </details>
          <div aria-hidden="true" class="fp-trap"><label>この欄は空欄にしてください<input name="website" tabindex="-1" autocomplete="off"></label></div>
          <label class="fp-privacy"><input type="checkbox" name="consent" required>
            <span><a href="/privacy.html" target="_blank" rel="noopener">プライバシーポリシー</a>に同意する</span>
          </label>
          <button type="submit" class="fp-send">無料で相談する</button>
        </fieldset>
        <p class="fp-status" role="status" tabindex="-1"></p>
        <p class="fp-alt">送れない場合は <a target="_blank" rel="noopener noreferrer" href="${fallback}">Googleフォームを開く（別タブ）</a></p>
      </form>
      <div class="fp-success" hidden tabindex="-1" role="status">
        <h3>ご相談を受け付けました。</h3>
        <p>内容を確認し、ご入力のメールアドレスへご連絡します。</p>
        <button class="fp-send" type="button">閉じる</button>
      </div>`;
    const form = dialog.querySelector('form');
    const field = name => form.elements.namedItem(name);
    const status = form.querySelector('.fp-status');
    const success = dialog.querySelector('.fp-success');
    const submit = form.querySelector('[type=submit]');
    const fields = form.querySelector('fieldset');
    let pending = false, started = false, previous = '', id, context = {};
    function track(stage) {
      document.dispatchEvent(new CustomEvent('framepact:inquiry',{detail:{stage,...context}}));
    }
    function setChoice(name,value) {
      const select = field(name);
      if ([...select.options].some(opt=>opt.value===value)) select.value = value;
    }
    function open(e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const link = e.currentTarget;
      if (link.href !== fallback) return;
      if (!started && !pending && success.hidden) {
        context = {portfolioId:link.dataset.portfolioId,placement:link.dataset.ctaLocation};
        setChoice('work',works[context.portfolioId] || '');
        setChoice('purpose',defaults[location.pathname] || '');
        if (link.closest('#contact') && document.querySelector('.memo #reference')) {
          const ref = document.getElementById('reference').selectedOptions[0];
          setChoice('work',ref.value ? ref.text : '');
          for (const [key,selector] of [['purpose','#purpose'],['duration','#length']]) {
            const value = document.querySelector(selector).value;
            setChoice(key,value === '未定' ? '' : value);
          }
          form.querySelector('details').open = !!(field('purpose').value || field('duration').value);
        }
      }
      link.closest('dialog[open]')?.close();
      dialog.showModal();
      dialog.scrollTop = 0;
      document.dispatchEvent(new Event('framepact:inquiry-visibility'));
      e.preventDefault();
      e.stopPropagation();
      track('inquiry_open');
    }
    dialog.addEventListener('cancel',e=>{ if (pending) e.preventDefault(); });
    dialog.querySelectorAll('button[type=button]').forEach(b=>b.addEventListener('click',()=>{if (!pending) dialog.close();}));
    dialog.addEventListener('close',()=>{
      document.dispatchEvent(new Event('framepact:inquiry-visibility'));
      if (!success.hidden) {
        success.hidden = true;
        form.hidden = false;
        form.querySelector('details').open = false;
      }
    });
    form.addEventListener('input',()=>{
      field('message').setCustomValidity('');
      field('email').setCustomValidity('');
      if (!started) { started=true; track('inquiry_start'); }
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if (pending) return;
      if (!field('message').value.trim()) field('message').setCustomValidity('ご相談内容をご記入ください。');
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(field('email').value.trim())) {
        field('email').setCustomValidity('返信先のメールアドレスをご確認ください。');
      }
      if (!form.reportValidity()) return;
      const record = {consent:field('consent').checked};
      for (const k of ['name','email','message','purpose','duration','budget','work','website']) record[k]=field(k).value.trim();
      const fingerprint = JSON.stringify(record);
      if (previous !== fingerprint) { id=crypto.randomUUID(); previous=fingerprint; }
      pending = fields.disabled = true;
      dialog.querySelector('.fp-x').disabled = true;
      submit.textContent='送信中…';
      status.textContent='受付を確認しています。このページを閉じずにお待ちください。';
      form.querySelector('.fp-alt').hidden = true;
      try {
        const response = await fetch(api,{
          method:'POST',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'strict-origin',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...record}),
          signal:AbortSignal.timeout(25000)
        });
        if (!response.ok) throw new Error(String(response.status));
        const ack=await response.json();
        if (ack?.ok !== true || ack.id !== id) throw new Error();
        form.reset();
        previous=''; id=null; started=false;
        status.textContent='';
        form.hidden=true;
        success.hidden=false;
        if (dialog.open) { dialog.scrollTop=0; success.focus(); }
        track('inquiry_saved');
      } catch (err) {
        status.textContent=err.message === '429' ? '送信が集中しています。入力内容は残っています。1分ほど待ってからもう一度お試しください。'
          : err.message === '400' ? '受付できませんでした。入力内容やメールアドレスをご確認ください。'
          : '受付を確認できませんでした。入力内容は残っています。この画面で内容を変えずにもう一度お試しください。';
        if (dialog.open) status.focus();
        track('inquiry_error');
      } finally {
        pending=fields.disabled=false;
        dialog.querySelector('.fp-x').disabled = false;
        submit.textContent='無料で相談する';
        form.querySelector('.fp-alt').hidden=false;
      }
    });
    document.body.append(dialog);
    bind(open,false);
    const note=document.querySelector('.memo > p');
    if (note) note.textContent='選んだ内容は下の「フォームを開く」から引き継げます。ここでは送信されません。';
  }
  // The static site has no data-inbox flag and never probes the draft API.
  if (!document.currentScript?.hasAttribute('data-inbox')) embed();
  else if (window.crypto?.randomUUID && window.AbortSignal?.timeout) start().catch(()=>{});
})();
