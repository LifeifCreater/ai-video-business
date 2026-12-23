'use strict';

// Each card, dialog and analytics event refers to the same approved work.
const works=[
 {title:'FRAMEPACT 制作技術紹介',video:'https://framepact.jp/videos/framepact-showreel.mp4',portfolioId:'showreel',reference:'FRAMEPACT ショーリール',description:'生成AIと映像編集を組み合わせた制作事例をまとめたショーリール。さまざまな映像表現から、ご希望のイメージをご相談いただけます。'},
 {title:'高級スキンケアブランド PR動画',youtube:'dlV_P4kCxRY',portfolioId:'brand-pr',reference:'高級スキンケアブランド PR動画',detailUrl:'/corporate-pr-video.html',detailLabel:'ブランドPR動画の制作を知る',publicNote:'高級スキンケアブランドを想定したポートフォリオ作品です。',description:'高級スキンケアブランドを想定したポートフォリオ作品。企画から映像生成、編集、音響、仕上げまで一貫して制作。'},
 {title:'災害時研修動画',youtube:'dTmCFYJe3EQ',portfolioId:'training',reference:'災害時研修動画',detailUrl:'/training-video.html',detailLabel:'研修動画の制作を知る',description:'地震発生から避難所運営、地域での支え合いまでを、AI映像と編集で構成した研修コンテンツ。'},
 {title:'実在人物を映画の世界へ。MV制作実績①',youtube:'s6zJ-bgTsDo',portfolioId:'mv-1',reference:'MV制作実績①（女騎士）',detailUrl:'/mv-portfolio.html#mv-1',publicNote:'掲載映像は公開用に編集したポートフォリオ版です。顔にはモザイクを施し、音源も差し替えています。掲載時間は公開版の尺です。',description:'女騎士が重い扉を押し開き、剣を掲げて仲間と進む物語。企画から動画生成・編集まで、全編を一人で一貫制作しました。人物の見え方や扉の動きなど、細部まで調整しています。公開版は1分7秒。'},
 {title:'実在人物を映画の世界へ。MV制作実績②',youtube:'L0W4Vx75RtE',portfolioId:'mv-2',reference:'MV制作実績②（金龍）',detailUrl:'/mv-portfolio.html#mv-2',publicNote:'掲載映像は公開用に編集したポートフォリオ版です。顔にはモザイクを施し、音源も差し替えています。掲載時間は公開版の尺です。',description:'日本神話を思わせる架空の世界を旅する人物と、光る道の先から現れる金龍を描いたMV。企画から動画生成・編集まで、全編を一人で一貫制作し、人物の統一感と光の演出まで調整しました。公開版は1分11秒。'},
 {title:'ご友人サプライズ動画制作',youtube:'n_Ttvon0-AU',portfolioId:'mv-3',reference:'制作実績③（サプライズ映像）',detailUrl:'/mv-portfolio.html#mv-3',publicNote:'掲載時間は公開版の尺です。ご友人の誕生日に向けて制作したサプライズ映像の実績です。',description:'ご友人の誕生日をニュース番組風に紹介する導入から、お祝いのMVへつなぐサプライズ映像。企画・映像生成・編集・音響・仕上げまで担当しました。公開版は58秒。'}
];

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const film = $('#film-dialog');
const pricing = $('#info-dialog');
const menu = $('#chapter-index');
const masthead = $('.masthead');
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const hero = $('#opening');
const video = $('#ambient-film');
const toggle = $('#ambient-toggle');
const controls = $('.ambient-controls');
const memo = $('.memo');
const reference = $('#reference');

function updateHeader() {
  masthead.classList.toggle('scrolled', window.scrollY > 20);
}
updateHeader();
window.addEventListener('scroll', updateHeader, {passive:true});

// No background MP4 on the initial request. Small screens, reduced motion and
// data-saver users get the poster until playback is explicitly requested.
let wanted = !motion.matches && !navigator.connection?.saveData && window.matchMedia('(min-width: 900px)').matches;
let inView = false;
let failed = false;
function playbackUI(playing) {
  const label = playing ? '背景映像を一時停止' : '背景映像を再生';
  toggle.setAttribute('aria-label',label);
  $('#ambient-label').textContent = label;
  toggle.classList.toggle('playing',playing);
}
function shouldPlay() {
  return wanted && !failed && !document.hidden && inView && !$('dialog[open]');
}
function syncPlayback() {
  if (!shouldPlay()) { video.pause(); return; }
  if (!video.paused) return;
  video.muted = true;
  video.play().catch(error => {
    if (error.name !== 'AbortError') { wanted = false; playbackUI(false); }
  });
}
function usePoster() {
  failed = true;
  video.classList.remove('ready');
  controls.hidden = true;
}
controls.hidden = false;
video.addEventListener('error',usePoster);
video.querySelector('source').addEventListener('error',usePoster);
video.addEventListener('playing',() => {
  if (!shouldPlay()) { video.pause(); return; }
  video.classList.add('ready');
  playbackUI(true);
});
video.addEventListener('pause',() => playbackUI(false));
video.addEventListener('timeupdate',() => {
  if (Number.isFinite(video.duration) && video.duration > 0) {
    $('progress').value = video.currentTime / video.duration;
  }
});
toggle.addEventListener('click',() => {
  wanted = video.paused;
  inView = true;
  syncPlayback();
});
motion.addEventListener('change',() => {
  if (motion.matches) { wanted = false; syncPlayback(); }
});
document.addEventListener('visibilitychange',syncPlayback);
document.addEventListener('framepact:inquiry-visibility',syncPlayback);
let observeHero;
try {
  observeHero = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    syncPlayback();
  });
} catch {
  // Browsers without an observer keep the poster and a manual play control.
  wanted = false;
}
if (observeHero) {
  const start = () => setTimeout(() => observeHero.observe(hero),1600);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load',start,{once:true});
}

function openDialog(dialog) {
  if (dialog.open) return;
  video.pause();
  dialog.showModal();
  dialog.scrollTop = 0;
  if (dialog === pricing) document.dispatchEvent(new Event('framepact:pricing-view'));
}
$$('dialog:not(#fp-inquiry)').forEach(dialog => {
  dialog.querySelector('.dialog-close').addEventListener('click',() => dialog.close());
  dialog.addEventListener('click',event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  dialog.addEventListener('close',() => {
    if (dialog.open) return;
    if (dialog === film) $('#film-content').replaceChildren();
    syncPlayback();
  });
});
function attachTrigger(selector,dialog) {
  const button = $(selector);
  button.hidden = false;
  button.addEventListener('click',() => openDialog(dialog));
}
attachTrigger('#open-index',menu);
attachTrigger('[data-info="pricing"]',pricing);
menu.querySelectorAll('a').forEach(link => link.addEventListener('click',() => menu.close()));
window.addEventListener('hashchange',() => {
  $$('dialog[open]:not(#fp-inquiry)').forEach(dialog => dialog.close());
  revealLinkedWork();
});

// All six examples are in the HTML. Filtering is progressive enhancement.
const cards = $$('.mv-feature');
const filters = $$('[data-filter]');
function filterWorks(category) {
  let count = 0;
  cards.forEach(card => {
    card.hidden = category !== 'all' && card.dataset.category !== category;
    if (!card.hidden) count++;
  });
  filters.forEach(button => button.setAttribute('aria-pressed',String(button.dataset.filter === category)));
  $('#filter-result').textContent = count + '作品を表示しています';
  $('.gallery-note').hidden = !['all','mv','celebration'].includes(category);
}
function revealLinkedWork() {
  const work = cards.find(card => '#' + card.id === location.hash);
  if (work?.hidden) { filterWorks('all'); work.scrollIntoView(); }
}
$('.filters').hidden = false;
filters.forEach(button => button.addEventListener('click',() => filterWorks(button.dataset.filter)));
$$('.mv-preview img').forEach(image => {
  function fallback() {
    image.hidden = true;
    image.parentElement.classList.add('missing');
  }
  image.addEventListener('error',fallback);
  if (image.complete && !image.naturalWidth) fallback();
});

function record(placement,work,action) {
  document.dispatchEvent(new CustomEvent('framepact:portfolio-action',{
    detail:{portfolio_id:work.portfolioId,action,placement}
  }));
}
let activeWork;
function showWork(index) {
  const work = works[index];
  if (!work) return;
  activeWork = index;
  $('#film-title').textContent = work.title;
  $('#film-description').textContent = work.description;
  $('#film-public-note').textContent = work.publicNote || '';
  $('#film-public-note').hidden = !work.publicNote;
  $('#film-reference').value = '参考作品：' + work.reference;
  $('#film-dialog .feedback').textContent = '';
  const details = $('#film-details');
  details.hidden = !work.detailUrl;
  details.textContent = work.detailLabel || 'この作品の制作過程を見る';
  if (work.detailUrl) details.href = work.detailUrl;
  else details.removeAttribute('href');
  const consult = $('#film-consult');
  consult.dataset.portfolioId = work.portfolioId;
  consult.dataset.ctaLocation = 'homepage_dialog';
  consult.setAttribute('aria-label',work.reference + 'を参考に無料相談する' +
    (consult.hasAttribute('aria-haspopup') ? '（サイト内）' : '（Googleフォーム・別タブ）'));
  const media = document.createElement(work.youtube ? 'iframe' : 'video');
  if (work.youtube) {
    media.src = 'https://www.youtube-nocookie.com/embed/' + work.youtube + '?autoplay=1&rel=0';
    media.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    media.allowFullscreen = true;
    media.title = work.title;
    media.referrerPolicy = 'strict-origin-when-cross-origin';
    $('#film-direct').href = 'https://youtu.be/' + work.youtube;
  } else {
    media.src = work.video;
    media.controls = true;
    media.autoplay = true;
    media.playsInline = true;
    media.poster = '/images/works/framepact-showreel-thumbnail.jpg';
    $('#film-direct').href = work.video;
  }
  $('#film-content').replaceChildren(media);
  openDialog(film);
  record('homepage_dialog',work,'video_open');
}
$$('[data-work]').forEach(button => {
  button.hidden = false;
  button.addEventListener('click',() => showWork(Number(button.dataset.work)));
});
$('#film-direct').addEventListener('click',() => record('homepage_dialog',works[activeWork],'video_external'));

async function copyText(field,status,afterCopy) {
  const text = field.value;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    if (field.value === text && field.getClientRects().length) {
      field.focus();
      field.select();
      status.textContent = '選択した文を手動でコピーしてください。';
    }
    return;
  }
  if (field.value === text) status.textContent = document.querySelector('#fp-inquiry #fp-request')
    ? 'コピーしました。' : 'コピーしました。フォームのご相談内容に貼り付けてください。';
  if (afterCopy) afterCopy();
}
$('#copy-reference').addEventListener('click',() => {
  const work = works[activeWork];
  copyText($('#film-reference'),$('#film-dialog .feedback'),() => record('homepage_dialog',work,'copy_brief'));
});

// This optional brief lives in the page only. Nothing is submitted, stored or appended to URLs.
function makeBrief(purpose,duration,work) {
  const lines = ['動画制作の見積もりを相談したいです。','用途：' + purpose,'希望の長さ：' + duration];
  if (work) lines.push('参考作品：' + work.reference);
  return lines.join('\n');
}
function updateBrief() {
  $('#brief').value = makeBrief($('#purpose').value,$('#length').value,works[reference.value]);
  $('.memo .feedback').textContent = '';
}
memo.hidden = false;
memo.addEventListener('change',updateBrief);
window.addEventListener('pageshow',updateBrief);
$('#to-memo').addEventListener('click',() => {
  reference.value = String(activeWork);
  updateBrief();
  film.close();
  requestAnimationFrame(() => {
    const purpose = $('#purpose');
    purpose.focus({preventScroll:true});
    // On small screens the contact introduction sits above the brief. Show its
    // instructions and keep the first field clear of the sticky navigation.
    if (matchMedia('(max-width: 840px), (max-height: 650px)').matches) {
      memo.scrollIntoView({block:'start'});
    }
    const rect = purpose.getBoundingClientRect();
    if (rect.top < masthead.getBoundingClientRect().bottom || rect.bottom > innerHeight) {
      purpose.scrollIntoView({block:'center'});
    }
  });
});
$('#copy-brief').addEventListener('click',() => copyText($('#brief'),$('.memo .feedback')));
updateBrief();
